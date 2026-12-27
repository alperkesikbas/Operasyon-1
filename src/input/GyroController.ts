import { GyroSettings } from '../settings/settingsStore';
import {
  DEFAULT_GYRO_FILTER,
  GyroAxisDelta,
  GyroFilterState,
  ScreenAngle,
  filterGyroDelta,
  mapOrientationDeltaToCameraDelta,
  mapRotationRateToCameraDelta,
  normalizeScreenOrientationAngle,
  wrapAngleDeltaDeg,
} from './GyroMath';

export type GyroStatus =
  | 'active'
  | 'off'
  | 'needs_permission'
  | 'https_required'
  | 'unsupported';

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

export interface GyroControllerOptions {
  isTouchDevice?: boolean;
  initialSettings?: Readonly<GyroSettings>;
}

/**
 * Mobil cihazlar için yerel Web API tabanlı jiroskop nişan kontrolcüsü:
 * - Birincil kaynak: DeviceMotionEvent.rotationRate (deg/s * dt -> radyan)
 * - Yedek (fallback): rotationRate boş/null ise DeviceOrientationEvent açı farkı
 * - Ekran dönüş açısına (0 / 90 / 180 / 270) göre doğru yaw/pitch eksen dönüşümü
 * - iOS Safari requestPermission() yalnızca kullanıcı butona tıkladığında çağrılır
 * - HTTPS dışı veya sensörsüz cihazlarda çökmeden temiz durum metni üretir
 */
export class GyroController {
  private readonly isTouchDevice: boolean;
  private readonly statusListeners = new Set<GyroStatusListener>();
  private readonly filterState: GyroFilterState = { smoothYaw: 0, smoothPitch: 0 };

  private settings: GyroSettings = {
    mode: 'off',
    sensitivity: 1.0,
    adsMultiplier: 0.65,
    invertX: false,
    invertY: false,
  };

  private status: GyroStatus = 'off';
  private permissionGranted = false;
  private listening = false;
  private paused = false;
  private hasRotationRateData = false;
  private hasAnySensorData = false;
  private sensorProbeTimer: number | null = null;
  private lastMotionTimestampMs = 0;
  private lastOrientAlpha: number | null = null;
  private lastOrientBeta: number | null = null;
  private lastOrientGamma: number | null = null;
  private pendingYawRad = 0;
  private pendingPitchRad = 0;
  private disposed = false;

  private readonly onDeviceMotionBound: (event: DeviceMotionEvent) => void;
  private readonly onDeviceOrientationBound: (event: DeviceOrientationEvent) => void;

  constructor(options: GyroControllerOptions = {}) {
    this.isTouchDevice = options.isTouchDevice ?? false;

    this.onDeviceMotionBound = (event: DeviceMotionEvent) => {
      if (this.disposed || this.paused) {
        return;
      }
      const rate = event.rotationRate;
      if (!rate || (rate.beta === null && rate.gamma === null && rate.alpha === null)) {
        return;
      }
      const beta = rate.beta ?? 0;
      const gamma = rate.gamma ?? 0;
      if (beta === 0 && gamma === 0 && (rate.alpha ?? 0) === 0 && !this.hasRotationRateData) {
        // Bazı masaüstü tarayıcılar tek seferlik sıfır event gönderir; gerçek sensör verisini bekle
        return;
      }

      this.hasRotationRateData = true;
      this.markSensorDataReceived();

      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      let dtSeconds = 0.016;
      if (typeof event.interval === 'number' && Number.isFinite(event.interval) && event.interval > 0) {
        // Bazı tarayıcılar interval'i ms (16), bazıları saniye (0.016) verir
        dtSeconds = event.interval > 1 ? event.interval / 1000 : event.interval;
      } else if (this.lastMotionTimestampMs > 0) {
        dtSeconds = (nowMs - this.lastMotionTimestampMs) / 1000;
      }
      this.lastMotionTimestampMs = nowMs;

      const angle = this.readScreenOrientationAngle();
      const raw = mapRotationRateToCameraDelta(beta, gamma, dtSeconds, angle);
      this.accumulateFiltered(raw);
    };

    this.onDeviceOrientationBound = (event: DeviceOrientationEvent) => {
      if (this.disposed || this.paused || this.hasRotationRateData) {
        return;
      }
      if (event.alpha === null && event.beta === null && event.gamma === null) {
        return;
      }
      const alpha = event.alpha ?? 0;
      const beta = event.beta ?? 0;
      const gamma = event.gamma ?? 0;

      this.markSensorDataReceived();

      if (
        this.lastOrientAlpha === null ||
        this.lastOrientBeta === null ||
        this.lastOrientGamma === null
      ) {
        this.lastOrientAlpha = alpha;
        this.lastOrientBeta = beta;
        this.lastOrientGamma = gamma;
        return;
      }

      const dAlpha = wrapAngleDeltaDeg(alpha, this.lastOrientAlpha);
      const dBeta = wrapAngleDeltaDeg(beta, this.lastOrientBeta);
      const dGamma = wrapAngleDeltaDeg(gamma, this.lastOrientGamma);
      this.lastOrientAlpha = alpha;
      this.lastOrientBeta = beta;
      this.lastOrientGamma = gamma;

      const angle = this.readScreenOrientationAngle();
      const raw = mapOrientationDeltaToCameraDelta(dAlpha, dBeta, dGamma, angle);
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

  public getStatusLabel(): string {
    return GYRO_STATUS_LABELS[this.status];
  }

  public subscribeStatus(listener: GyroStatusListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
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
   * Yalnızca kullanıcı "Jiroskopu Aktifleştir / İzin Ver" butonuna tıkladığında çağrılmalıdır (iOS Safari uyumu).
   */
  public async requestPermissionAndActivate(): Promise<GyroStatus> {
    if (this.disposed) {
      return this.status;
    }

    if (!this.isSecureEnvironment()) {
      this.setStatus('https_required');
      return this.status;
    }

    if (!this.hasSensorApiSupport()) {
      this.setStatus('unsupported');
      return this.status;
    }

    const motionCtor = this.getDeviceMotionCtor();
    const orientCtor = this.getDeviceOrientationCtor();
    const requestMotion = motionCtor?.requestPermission;
    const requestOrient = orientCtor?.requestPermission;

    if (typeof requestMotion === 'function' || typeof requestOrient === 'function') {
      try {
        let granted = false;
        if (typeof requestMotion === 'function') {
          const res = await requestMotion();
          granted = res === 'granted';
        }
        if (!granted && typeof requestOrient === 'function') {
          const res = await requestOrient();
          granted = res === 'granted';
        }
        this.permissionGranted = granted;
        if (!granted) {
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
      this.settings.sensitivity * (isScoped ? this.settings.adsMultiplier : 1.0);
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
    if (!this.isSecureEnvironment()) {
      this.detachListeners();
      this.setStatus('https_required');
      return;
    }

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

  private markSensorDataReceived(): void {
    if (this.hasAnySensorData) {
      return;
    }
    this.hasAnySensorData = true;
    this.clearSensorProbe();
    if (this.settings.mode !== 'off' && this.status === 'unsupported') {
      this.setStatus('active');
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
    }, 650);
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
  }

  private detachListeners(): void {
    if (!this.listening || typeof window === 'undefined') {
      return;
    }
    this.listening = false;
    window.removeEventListener('devicemotion', this.onDeviceMotionBound);
    window.removeEventListener('deviceorientation', this.onDeviceOrientationBound);
    this.resetAccumulators();
  }

  private resetAccumulators(): void {
    this.pendingYawRad = 0;
    this.pendingPitchRad = 0;
    this.filterState.smoothYaw = 0;
    this.filterState.smoothPitch = 0;
    this.lastMotionTimestampMs = 0;
    this.lastOrientAlpha = null;
    this.lastOrientBeta = null;
    this.lastOrientGamma = null;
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
    if (this.status === next) {
      return;
    }
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(this.status);
    }
  }
}
