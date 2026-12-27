import { GyroSettings } from '../settings/settingsStore';
import {
  DEFAULT_GYRO_FILTER,
  GYRO_BASE_GAIN,
  GyroAxisDelta,
  GyroFilterState,
  MAX_GYRO_DT_SECONDS,
  Quaternion4,
  ScreenAngle,
  clampGyroDeltaSeconds,
  computeQuaternionLocalDeltaDeg,
  deviceOrientationToQuaternion,
  filterGyroDelta,
  mapRotationRateToCameraDelta,
  normalizeScreenOrientationAngle,
} from './GyroMath';

export type GyroStatus =
  | 'active'
  | 'off'
  | 'needs_permission'
  | 'https_required'
  | 'unsupported';

export type GyroSensorSource = 'none' | 'devicemotion' | 'gyroscope_api' | 'deviceorientation';

export interface GyroDiagnostics {
  readonly status: GyroStatus;
  readonly source: GyroSensorSource;
  readonly receivingData: boolean;
}

export const GYRO_STATUS_LABELS: Record<GyroStatus, string> = {
  active: 'Aktif',
  off: 'Kapalı',
  needs_permission: 'İzin Bekliyor',
  https_required: 'HTTPS Gerekli',
  unsupported: 'Desteklenmiyor',
};

type PermissionFn = () => Promise<'granted' | 'denied'>;

interface DeviceMotionEventWithPermission {
  requestPermission?: PermissionFn;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: PermissionFn;
}

export type GyroStatusListener = (status: GyroStatus) => void;
export type GyroDiagnosticsListener = (diag: GyroDiagnostics) => void;

export interface GyroControllerOptions {
  isTouchDevice?: boolean;
  initialSettings?: Readonly<GyroSettings>;
}

/**
 * Mobil cihazlar için yerel Web API tabanlı jiroskop nişan kontrolcüsü:
 * 1) Birincil: DeviceMotionEvent.rotationRate (beta/gamma saf ekran eksenli dönüşüm, dt <= 0.05s)
 * 2) Yedek (fallback): rotationRate boş/null ise DeviceOrientationEvent 3B kuaterniyon yerel
 *    açı farkı (0/360 sarma + gimbal-lock korumalı, aynı ekran açısı eşlemesi)
 *
 * Mevcut X Ters / Y Ters, hassasiyet ve ADS çarpanı bu düzeltilmiş eksenlerin üzerine uygulanır.
 */
export class GyroController {
  private readonly isTouchDevice: boolean;
  private readonly statusListeners = new Set<GyroStatusListener>();
  private readonly diagnosticsListeners = new Set<GyroDiagnosticsListener>();
  private readonly filterState: GyroFilterState = { smoothYaw: 0, smoothPitch: 0 };

  private settings: GyroSettings = {
    mode: 'off',
    sensitivity: 1.0,
    adsMultiplier: 0.65,
    invertX: false,
    invertY: false,
  };

  private status: GyroStatus = 'off';
  private activeSource: GyroSensorSource = 'none';
  private permissionGranted = false;
  private listening = false;
  private paused = false;
  private hasRotationRateData = false;
  private hasAnySensorData = false;
  private sensorProbeTimer: number | null = null;
  private lastMotionTimestampMs = 0;
  private lastOrientQuat: Quaternion4 | null = null;
  private pendingYawRad = 0;
  private pendingPitchRad = 0;
  private disposed = false;

  private readonly onDeviceMotionBound: (event: DeviceMotionEvent) => void;
  private readonly onDeviceOrientationBound: (event: DeviceOrientationEvent) => void;
  private readonly onOrientationChangeBound: () => void;

  constructor(options: GyroControllerOptions = {}) {
    this.isTouchDevice = options.isTouchDevice ?? false;

    this.onOrientationChangeBound = () => {
      // Yatay sol (90) <-> yatay sağ (270) geçişinde eski filtre/kuaterniyon artığını sıfırla
      this.resetAccumulators();
    };

    this.onDeviceMotionBound = (event: DeviceMotionEvent) => {
      if (this.disposed) {
        return;
      }

      const rate = event.rotationRate;
      if (!rate || (rate.beta === null && rate.gamma === null && rate.alpha === null)) {
        return;
      }
      const alpha = rate.alpha ?? 0;
      const beta = rate.beta ?? 0;
      const gamma = rate.gamma ?? 0;

      if (alpha === 0 && beta === 0 && gamma === 0 && !this.hasRotationRateData) {
        // Masaüstü veya sensörsüz cihazların ilk boş sıfır paketini ele
        return;
      }

      this.hasRotationRateData = true;
      this.markSensorDataReceived('devicemotion');

      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      let dtSeconds = 0.016;
      if (this.lastMotionTimestampMs > 0) {
        const measuredDt = (nowMs - this.lastMotionTimestampMs) / 1000;
        if (Number.isFinite(measuredDt) && measuredDt > 0) {
          dtSeconds = clampGyroDeltaSeconds(measuredDt);
        }
      } else if (
        typeof event.interval === 'number' &&
        Number.isFinite(event.interval) &&
        event.interval > 0
      ) {
        const rawIntervalSec = event.interval > 1 ? event.interval / 1000 : event.interval;
        dtSeconds = clampGyroDeltaSeconds(rawIntervalSec);
      }
      this.lastMotionTimestampMs = nowMs;

      // Ayarlar paneli açıkken yalnızca sensör akışını doğrula, kameraya delta ekleme
      if (this.paused || dtSeconds <= 0) {
        return;
      }

      const angle = this.readScreenOrientationAngle();
      const raw = mapRotationRateToCameraDelta(beta, gamma, dtSeconds, angle, alpha);
      this.accumulateFiltered(raw);
    };

    this.onDeviceOrientationBound = (event: DeviceOrientationEvent) => {
      if (this.disposed || this.hasRotationRateData) {
        return;
      }
      if (event.alpha === null && event.beta === null && event.gamma === null) {
        return;
      }
      const alpha = event.alpha ?? 0;
      const beta = event.beta ?? 0;
      const gamma = event.gamma ?? 0;

      if (alpha === 0 && beta === 0 && gamma === 0 && !this.hasAnySensorData) {
        return;
      }

      this.markSensorDataReceived('deviceorientation');

      const currQuat = deviceOrientationToQuaternion(alpha, beta, gamma);
      if (this.lastOrientQuat === null || this.paused) {
        this.lastOrientQuat = currQuat;
        return;
      }

      // 0/360 sarma + gimbal-lock korumalı yerel açı farkını (deg) aynı ekran açısı eşlemesinden geçir
      const { dBetaDeg, dGammaDeg, dAlphaDeg } = computeQuaternionLocalDeltaDeg(
        this.lastOrientQuat,
        currQuat,
      );
      this.lastOrientQuat = currQuat;

      const angle = this.readScreenOrientationAngle();
      // Delta zaten açı farkı olduğu için dt=1 yerine 0.05s sınırı içine düşmeyecek ölçekle doğrudan çevir
      const raw = mapRotationRateToCameraDelta(
        dBetaDeg / MAX_GYRO_DT_SECONDS,
        dGammaDeg / MAX_GYRO_DT_SECONDS,
        MAX_GYRO_DT_SECONDS,
        angle,
        dAlphaDeg / MAX_GYRO_DT_SECONDS,
      );
      this.accumulateFiltered(raw);
    };

    if (options.initialSettings) {
      this.applySettings(options.initialSettings);
    } else {
      this.refreshStatusAndListeners();
    }
  }

  public getStatus(): GyroStatus {
    return this.status;
  }

  public getDiagnostics(): GyroDiagnostics {
    return {
      status: this.status,
      source: this.activeSource,
      receivingData: this.hasAnySensorData,
    };
  }

  public getStatusLabel(): string {
    return GYRO_STATUS_LABELS[this.status];
  }

  public subscribeStatus(listener: GyroStatusListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public subscribeDiagnostics(listener: GyroDiagnosticsListener): () => void {
    this.diagnosticsListeners.add(listener);
    return () => {
      this.diagnosticsListeners.delete(listener);
    };
  }

  public applySettings(next: Readonly<GyroSettings>): void {
    this.settings = { ...next };
    this.resetAccumulators();
    this.refreshStatusAndListeners();
  }

  /**
   * Ayarlar paneli veya HUD düzenleyici açıkken jiroskop kamera döndürmesini duraklatır.
   */
  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.resetAccumulators();
    }
  }

  /**
   * Kullanıcı etkileşimi (buton / mod seçimi) içinde çağrılır:
   * iOS Safari'de hem DeviceMotion hem DeviceOrientation izinlerini ister ve dinleyicileri başlatır.
   */
  public async requestPermissionAndActivate(): Promise<GyroStatus> {
    if (this.disposed) {
      return this.status;
    }

    if (!this.hasSensorApiSupport()) {
      this.setStatus('unsupported');
      return this.status;
    }

    if (!this.isSecureEnvironment()) {
      this.attachListeners();
      this.setStatus('https_required');
      return this.status;
    }

    const motionCtor = this.getDeviceMotionCtor();
    const orientCtor = this.getDeviceOrientationCtor();
    const requestMotion = motionCtor?.requestPermission;
    const requestOrient = orientCtor?.requestPermission;

    if (typeof requestMotion === 'function' || typeof requestOrient === 'function') {
      try {
        const requests: Array<Promise<'granted' | 'denied'>> = [];
        if (typeof requestMotion === 'function') {
          requests.push(requestMotion());
        }
        if (typeof requestOrient === 'function') {
          requests.push(requestOrient());
        }
        const results = await Promise.allSettled(requests);
        const anyGranted = results.some(
          (r) => r.status === 'fulfilled' && r.value === 'granted',
        );
        this.permissionGranted = anyGranted;
        if (!anyGranted) {
          this.setStatus('needs_permission');
          return this.status;
        }
      } catch {
        this.permissionGranted = false;
        this.setStatus('needs_permission');
        return this.status;
      }
    } else {
      this.permissionGranted = true;
    }

    this.attachListeners();
    this.startSensorProbe();
    this.refreshStatusAndListeners();
    return this.status;
  }

  /**
   * Biriken jiroskop bakış deltasını döndürüp sıfırlar (dokunmatik sürükleme ile toplanır).
   */
  public consumeLookDelta(isScoped: boolean): GyroAxisDelta {
    const yaw = this.pendingYawRad;
    const pitch = this.pendingPitchRad;
    this.pendingYawRad = 0;
    this.pendingPitchRad = 0;

    if (this.disposed || this.paused || this.status !== 'active') {
      return { yawRad: 0, pitchRad: 0 };
    }
    if (this.settings.mode === 'off') {
      return { yawRad: 0, pitchRad: 0 };
    }
    if (this.settings.mode === 'scope_only' && !isScoped) {
      return { yawRad: 0, pitchRad: 0 };
    }

    const mult =
      GYRO_BASE_GAIN *
      this.settings.sensitivity *
      (isScoped ? this.settings.adsMultiplier : 1.0);
    return {
      yawRad: yaw * mult,
      pitchRad: pitch * mult,
    };
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clearSensorProbe();
    this.detachListeners();
    this.statusListeners.clear();
    this.diagnosticsListeners.clear();
  }

  private accumulateFiltered(raw: Readonly<GyroAxisDelta>): void {
    const filtered = filterGyroDelta(raw, this.filterState, {
      ...DEFAULT_GYRO_FILTER,
      invertX: this.settings.invertX,
      invertY: this.settings.invertY,
    });
    this.pendingYawRad += filtered.yawRad;
    this.pendingPitchRad += filtered.pitchRad;
  }

  private refreshStatusAndListeners(): void {
    if (!this.hasSensorApiSupport()) {
      this.detachListeners();
      this.setStatus('unsupported');
      return;
    }

    if (this.settings.mode === 'off') {
      this.detachListeners();
      this.setStatus('off');
      return;
    }

    if (!this.isSecureEnvironment()) {
      this.attachListeners();
      this.setStatus(this.hasAnySensorData ? 'active' : 'https_required');
      return;
    }

    if (this.requiresExplicitPermission() && !this.permissionGranted) {
      this.detachListeners();
      this.setStatus('needs_permission');
      return;
    }

    this.attachListeners();
    if (!this.isTouchDevice && !this.hasAnySensorData) {
      this.startSensorProbe();
    }
    this.setStatus('active');
  }

  private markSensorDataReceived(source: GyroSensorSource): void {
    const sourceChanged = this.activeSource !== source;
    const firstSignal = !this.hasAnySensorData;
    this.hasAnySensorData = true;
    this.activeSource = source;
    this.clearSensorProbe();

    if (
      this.settings.mode !== 'off' &&
      (this.status === 'unsupported' || this.status === 'https_required')
    ) {
      this.setStatus('active');
      return;
    }
    if (firstSignal || sourceChanged) {
      this.emitDiagnostics();
    }
  }

  private startSensorProbe(): void {
    this.clearSensorProbe();
    if (this.hasAnySensorData || typeof window === 'undefined') {
      return;
    }
    this.sensorProbeTimer = window.setTimeout(() => {
      this.sensorProbeTimer = null;
      if (!this.disposed && !this.hasAnySensorData && !this.isTouchDevice) {
        this.setStatus('unsupported');
      }
    }, 900);
  }

  private clearSensorProbe(): void {
    if (this.sensorProbeTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.sensorProbeTimer);
      this.sensorProbeTimer = null;
    }
  }

  private attachListeners(): void {
    if (this.listening || typeof window === 'undefined') {
      return;
    }
    this.listening = true;
    this.resetAccumulators();
    window.addEventListener('devicemotion', this.onDeviceMotionBound, { passive: true });
    window.addEventListener('deviceorientation', this.onDeviceOrientationBound, { passive: true });
    window.addEventListener('orientationchange', this.onOrientationChangeBound, { passive: true });
    window.screen?.orientation?.addEventListener?.('change', this.onOrientationChangeBound);
  }

  private detachListeners(): void {
    if (!this.listening || typeof window === 'undefined') {
      return;
    }
    this.listening = false;
    window.removeEventListener('devicemotion', this.onDeviceMotionBound);
    window.removeEventListener('deviceorientation', this.onDeviceOrientationBound);
    window.removeEventListener('orientationchange', this.onOrientationChangeBound);
    window.screen?.orientation?.removeEventListener?.('change', this.onOrientationChangeBound);
    this.resetAccumulators();
  }

  private resetAccumulators(): void {
    this.pendingYawRad = 0;
    this.pendingPitchRad = 0;
    this.filterState.smoothYaw = 0;
    this.filterState.smoothPitch = 0;
    this.lastMotionTimestampMs = 0;
    this.lastOrientQuat = null;
  }

  private isSecureEnvironment(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }
    return window.isSecureContext !== false;
  }

  private hasSensorApiSupport(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }
    return (
      typeof window.DeviceMotionEvent !== 'undefined' ||
      typeof window.DeviceOrientationEvent !== 'undefined'
    );
  }

  private requiresExplicitPermission(): boolean {
    const m = this.getDeviceMotionCtor();
    const o = this.getDeviceOrientationCtor();
    return typeof m?.requestPermission === 'function' || typeof o?.requestPermission === 'function';
  }

  private getDeviceMotionCtor(): DeviceMotionEventWithPermission | null {
    if (typeof window === 'undefined' || typeof window.DeviceMotionEvent === 'undefined') {
      return null;
    }
    return window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
  }

  private getDeviceOrientationCtor(): DeviceOrientationEventWithPermission | null {
    if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') {
      return null;
    }
    return window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
  }

  private readScreenOrientationAngle(): ScreenAngle {
    if (typeof window === 'undefined') {
      return 0;
    }
    const screenAngle =
      typeof window.screen?.orientation?.angle === 'number'
        ? window.screen.orientation.angle
        : typeof (window as Window & { orientation?: number }).orientation === 'number'
          ? (window as Window & { orientation?: number }).orientation ?? 0
          : 0;
    return normalizeScreenOrientationAngle(screenAngle);
  }

  private setStatus(next: GyroStatus): void {
    const changed = this.status !== next;
    this.status = next;
    if (changed) {
      for (const listener of this.statusListeners) {
        listener(this.status);
      }
    }
    this.emitDiagnostics();
  }

  private emitDiagnostics(): void {
    const diag = this.getDiagnostics();
    for (const listener of this.diagnosticsListeners) {
      listener(diag);
    }
  }
}
