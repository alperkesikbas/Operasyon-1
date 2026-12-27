export type ScreenAngle = 0 | 90 | 180 | 270;

export interface GyroFilterParams {
  /** Radyan cinsinden küçük el titremesi ölü bölgesi */
  deadzoneRad: number;
  /** Low-pass smoothing katsayısı (0..1; küçük değer daha yumuşak) */
  smoothingAlpha: number;
  /** Tek örnekte izin verilen maksimum açısal sıçrama (radyan) */
  maxDeltaRad: number;
  invertX: boolean;
  invertY: boolean;
}

export interface GyroFilterState {
  smoothYaw: number;
  smoothPitch: number;
}

export interface GyroAxisDelta {
  yawRad: number;
  pitchRad: number;
}

export const DEG_TO_RAD = Math.PI / 180;

export const DEFAULT_GYRO_FILTER: Readonly<GyroFilterParams> = {
  deadzoneRad: 0.00045,
  smoothingAlpha: 0.58,
  maxDeltaRad: 0.12,
  invertX: false,
  invertY: false,
};

/**
 * Herhangi bir ekran dönüş açısını (0, 90, 180, 270, -90 vb.) kanonik 0|90|180|270 değerine çevirir.
 */
export function normalizeScreenOrientationAngle(rawAngle: number): ScreenAngle {
  if (!Number.isFinite(rawAngle)) {
    return 0;
  }
  const mod = ((Math.round(rawAngle / 90) * 90) % 360 + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) {
    return mod;
  }
  return 0;
}

/**
 * 360° sınır geçişlerinde (ör. 359° -> 1°) sıçrama olmaması için en kısa açı farkını [-180, 180] döndürür.
 */
export function wrapAngleDeltaDeg(currentDeg: number, previousDeg: number): number {
  if (!Number.isFinite(currentDeg) || !Number.isFinite(previousDeg)) {
    return 0;
  }
  let diff = (currentDeg - previousDeg) % 360;
  if (diff > 180) {
    diff -= 360;
  } else if (diff < -180) {
    diff += 360;
  }
  return diff;
}

/**
 * DeviceMotionEvent.rotationRate (deg/s) ve dt (saniye) verisini ekran yönüne göre
 * kamera yaw (+ sağa) ve pitch (+ aşağı, - yukarı; Babylon sol-el) radyan deltasına dönüştürür.
 */
export function mapRotationRateToCameraDelta(
  betaDegPerSec: number,
  gammaDegPerSec: number,
  dtSeconds: number,
  screenAngle: ScreenAngle,
): GyroAxisDelta {
  const dt = Number.isFinite(dtSeconds) ? Math.max(0, Math.min(0.1, dtSeconds)) : 0;
  const beta = Number.isFinite(betaDegPerSec) ? betaDegPerSec : 0;
  const gamma = Number.isFinite(gammaDegPerSec) ? gammaDegPerSec : 0;

  let yawDegPerSec = 0;
  let pitchDegPerSec = 0;

  switch (screenAngle) {
    case 0:
      // Dikey normal tutuş: +gamma sola eğim -> sağa dönüş için -gamma; +beta yukarı kaldırış -> -beta
      yawDegPerSec = -gamma;
      pitchDegPerSec = -beta;
      break;
    case 90:
      // Yatay sol (90° CCW): ekran yukarı = +X (beta), ekran sağ = -Y (-gamma)
      yawDegPerSec = -beta;
      pitchDegPerSec = gamma;
      break;
    case 180:
      // Dikey ters tutuş
      yawDegPerSec = gamma;
      pitchDegPerSec = beta;
      break;
    case 270:
      // Yatay sağ (270° / -90° CW): ekran yukarı = -X (-beta), ekran sağ = +Y (+gamma)
      yawDegPerSec = beta;
      pitchDegPerSec = -gamma;
      break;
  }

  return {
    yawRad: yawDegPerSec * dt * DEG_TO_RAD,
    pitchRad: pitchDegPerSec * dt * DEG_TO_RAD,
  };
}

/**
 * DeviceOrientationEvent (alpha, beta, gamma derece) ardışık açı farklarını ekran yönüne göre
 * kamera yaw/pitch radyan deltasına dönüştürür (rotationRate boşsa fallback).
 */
export function mapOrientationDeltaToCameraDelta(
  dAlphaDeg: number,
  dBetaDeg: number,
  dGammaDeg: number,
  screenAngle: ScreenAngle,
): GyroAxisDelta {
  const da = Number.isFinite(dAlphaDeg) ? dAlphaDeg : 0;
  const db = Number.isFinite(dBetaDeg) ? dBetaDeg : 0;
  const dg = Number.isFinite(dGammaDeg) ? dGammaDeg : 0;

  // Yatay pusula dönüşü (alpha) her yönelimde baş ekseni (yaw) olarak tutarlıdır (-da = sağa dönüş)
  const yawDeg = -da;
  let pitchDeg = 0;

  switch (screenAngle) {
    case 0:
      pitchDeg = -db;
      break;
    case 90:
      pitchDeg = dg;
      break;
    case 180:
      pitchDeg = db;
      break;
    case 270:
      pitchDeg = -dg;
      break;
  }

  return {
    yawRad: yawDeg * DEG_TO_RAD,
    pitchRad: pitchDeg * DEG_TO_RAD,
  };
}

function applyDeadzone(value: number, deadzone: number): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) {
    return 0;
  }
  return Math.sign(value) * (abs - deadzone);
}

function clampSym(value: number, limit: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-limit, Math.min(limit, value));
}

/**
 * Ham jiroskop radyan deltasına deadzone, low-pass yumuşatma, max-delta clamp
 * ve X/Y ters çevirme (invert) uygular.
 */
export function filterGyroDelta(
  raw: Readonly<GyroAxisDelta>,
  state: GyroFilterState,
  params: Readonly<GyroFilterParams>,
): GyroAxisDelta {
  const clampedYaw = clampSym(raw.yawRad, params.maxDeltaRad);
  const clampedPitch = clampSym(raw.pitchRad, params.maxDeltaRad);

  const dzYaw = applyDeadzone(clampedYaw, params.deadzoneRad);
  const dzPitch = applyDeadzone(clampedPitch, params.deadzoneRad);

  const alpha = Math.max(0.05, Math.min(1, params.smoothingAlpha));
  state.smoothYaw = state.smoothYaw + (dzYaw - state.smoothYaw) * alpha;
  state.smoothPitch = state.smoothPitch + (dzPitch - state.smoothPitch) * alpha;

  // Çok küçük artık sönümünü temiz sıfırla
  const outYaw = Math.abs(state.smoothYaw) < 1e-6 ? 0 : state.smoothYaw;
  const outPitch = Math.abs(state.smoothPitch) < 1e-6 ? 0 : state.smoothPitch;

  return {
    yawRad: clampSym(outYaw * (params.invertX ? -1 : 1), params.maxDeltaRad),
    pitchRad: clampSym(outPitch * (params.invertY ? -1 : 1), params.maxDeltaRad),
  };
}
