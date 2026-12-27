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

export interface Quaternion4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const DEG_TO_RAD = Math.PI / 180;

/** Tek sensör örneğinde izin verilen en yüksek dt (saniye) */
export const MAX_GYRO_DT_SECONDS = 0.05;

/**
 * Mobil FPS el tutuşunda 1.0x hassasiyetin akıcı ve dengeli hissedilmesi için temel kazanç.
 */
export const GYRO_BASE_GAIN = 2.0;

export const DEFAULT_GYRO_FILTER: Readonly<GyroFilterParams> = {
  // 60Hz–240Hz mobil sensörlerde ince nişanı bozmadan el titremesini kesen ölü bölge
  deadzoneRad: 0.00015,
  // Ani sıçrama ve el titremesini sönümleyen düşük geçişli (low-pass) yumuşatma
  smoothingAlpha: 0.42,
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
 * Sensör örneği arasındaki dt değerini güvenli [0, MAX_GYRO_DT_SECONDS (0.05s)] aralığına kırpar.
 */
export function clampGyroDeltaSeconds(dtSeconds: number): number {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
    return 0;
  }
  return Math.min(MAX_GYRO_DT_SECONDS, dtSeconds);
}

/**
 * 0/360° sınır geçişlerinde (ör. 359° -> 1°) sıçrama olmaması için en kısa açı farkını [-180, 180] döndürür.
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
 * W3C DeviceOrientation Euler açılarını (Z-X'-Y'' intrinsic: alpha, beta, gamma derece)
 * gimbal-lock ve 0/360 sarma sıçraması olmadan birim kuaterniyona dönüştürür.
 */
export function deviceOrientationToQuaternion(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
): Quaternion4 {
  const a = (Number.isFinite(alphaDeg) ? alphaDeg : 0) * DEG_TO_RAD * 0.5;
  const b = (Number.isFinite(betaDeg) ? betaDeg : 0) * DEG_TO_RAD * 0.5;
  const g = (Number.isFinite(gammaDeg) ? gammaDeg : 0) * DEG_TO_RAD * 0.5;

  const cz = Math.cos(a);
  const sz = Math.sin(a);
  const cx = Math.cos(b);
  const sx = Math.sin(b);
  const cy = Math.cos(g);
  const sy = Math.sin(g);

  // q = qz(alpha) * qx(beta) * qy(gamma)
  const w = cz * cx * cy - sz * sx * sy;
  const x = cz * sx * cy - sz * cx * sy;
  const y = cz * cx * sy + sz * sx * cy;
  const z = sz * cx * cy + cz * sx * sy;

  const len = Math.hypot(x, y, z, w) || 1;
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

/**
 * İki ardışık yönelim kuaterniyonundan cihaz yerel eksenlerindeki (X=beta, Y=gamma, Z=alpha)
 * gimbal-lock'suz ve 0/360 sarmalı açısal değişimi (derece) hesaplar.
 */
export function computeQuaternionLocalDeltaDeg(
  prev: Readonly<Quaternion4>,
  curr: Readonly<Quaternion4>,
): { dBetaDeg: number; dGammaDeg: number; dAlphaDeg: number } {
  // qRel = conj(prev) * curr
  let rx = prev.w * curr.x - prev.x * curr.w - prev.y * curr.z + prev.z * curr.y;
  let ry = prev.w * curr.y + prev.x * curr.z - prev.y * curr.w - prev.z * curr.x;
  let rz = prev.w * curr.z - prev.x * curr.y + prev.y * curr.x - prev.z * curr.w;
  let rw = prev.w * curr.w + prev.x * curr.x + prev.y * curr.y + prev.z * curr.z;

  // En kısa yay (double-cover düzeltmesi)
  if (rw < 0) {
    rx = -rx;
    ry = -ry;
    rz = -rz;
    rw = -rw;
  }

  const vecLen = Math.hypot(rx, ry, rz);
  if (vecLen <= 1e-8) {
    return { dBetaDeg: 0, dGammaDeg: 0, dAlphaDeg: 0 };
  }

  const angleDeg = (2 * Math.atan2(vecLen, Math.min(1, rw))) / DEG_TO_RAD;
  const scale = angleDeg / vecLen;
  return {
    dBetaDeg: rx * scale,
    dGammaDeg: ry * scale,
    dAlphaDeg: rz * scale,
  };
}

/**
 * W3C DeviceMotionEvent.rotationRate (beta = X ekseni, gamma = Y ekseni, alpha = Z ekseni; deg/s)
 * değerlerini screen.orientation.angle (0 / 90 / 180 / 270) açısına göre saf ekran eksenli
 * Babylon.js kamera yaw (+ sağa) ve pitch (- yukarı, + aşağı) radyan deltasına eşler.
 *
 * Ekran baz vektörleri (W3C sağ el kuralı; Z ekrandan kullanıcıya doğru, roll=alpha hariç tutulur):
 * - 0°   (Dikey normal)  : ScreenRight = +X, ScreenUp = +Y -> yaw = -gamma, pitch = -beta
 * - 90°  (Yatay sol CCW) : ScreenRight = -Y, ScreenUp = +X -> yaw = -beta,  pitch = +gamma
 * - 180° (Dikey ters)    : ScreenRight = -X, ScreenUp = -Y -> yaw = +gamma, pitch = +beta
 * - 270° (Yatay sağ CW)  : ScreenRight = +Y, ScreenUp = -X -> yaw = +beta,  pitch = -gamma
 */
export function mapRotationRateToCameraDelta(
  betaDegPerSec: number,
  gammaDegPerSec: number,
  dtSeconds: number,
  screenAngle: ScreenAngle,
  _alphaDegPerSec: number = 0,
): GyroAxisDelta {
  const dt = clampGyroDeltaSeconds(dtSeconds);
  const beta = Number.isFinite(betaDegPerSec) ? betaDegPerSec : 0;
  const gamma = Number.isFinite(gammaDegPerSec) ? gammaDegPerSec : 0;

  let yawDegPerSec = 0;
  let pitchDegPerSec = 0;

  switch (screenAngle) {
    case 0:
      yawDegPerSec = -gamma;
      pitchDegPerSec = -beta;
      break;
    case 90:
      yawDegPerSec = -beta;
      pitchDegPerSec = gamma;
      break;
    case 180:
      yawDegPerSec = gamma;
      pitchDegPerSec = beta;
      break;
    case 270:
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
 * DeviceOrientationEvent (alpha, beta, gamma derece) ardışık açı farklarını 0/360 sarma sonrası
 * ekran yönüne (0 / 90 / 180 / 270) göre kamera yaw (+ sağa) ve pitch (- yukarı) deltasına eşler.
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

  // Yatay pusula ekseni (-dAlpha = sağa dönüş), pitch ise ekran açısına göre beta/gamma eşlemesi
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
