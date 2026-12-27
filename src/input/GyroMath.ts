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

export interface GravityVector {
  x: number;
  y: number;
  z: number;
}

export interface Quaternion4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const DEG_TO_RAD = Math.PI / 180;

/**
 * Mobil FPS el tutuşunda 1.0x hassasiyetin akıcı ve yeterli hissedilmesi için temel kazanç.
 * (30° telefon çevirme ~72° oyun içi bakış dönüşü sağlar; ADS çarpanı dürbünde inceliği korur.)
 */
export const GYRO_BASE_GAIN = 2.4;

export const DEFAULT_GYRO_FILTER: Readonly<GyroFilterParams> = {
  // 120Hz–240Hz modern mobil sensörlerde ince nişanı yutmayan, el titremesini kesen ölü bölge
  deadzoneRad: 0.00012,
  smoothingAlpha: 0.68,
  maxDeltaRad: 0.14,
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
 * W3C DeviceOrientation Euler açılarını (Z-X'-Y'' intrinsic: alpha, beta, gamma derece)
 * gimbal-lock'suz birim kuaterniyona dönüştürür.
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
 * gimbal-lock'suz açısal değişimi (derece) ve Dünya Yukarı vektörünü hesaplar.
 */
export function computeQuaternionLocalDeltaDeg(
  prev: Readonly<Quaternion4>,
  curr: Readonly<Quaternion4>,
): { dBetaDeg: number; dGammaDeg: number; dAlphaDeg: number; worldUpInDevice: GravityVector } {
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
  let dBetaDeg = 0;
  let dGammaDeg = 0;
  let dAlphaDeg = 0;
  if (vecLen > 1e-8) {
    const angleDeg = (2 * Math.atan2(vecLen, Math.min(1, rw))) / DEG_TO_RAD;
    const scale = angleDeg / vecLen;
    dBetaDeg = rx * scale;
    dGammaDeg = ry * scale;
    dAlphaDeg = rz * scale;
  }

  // Dünya +Z (yukarı) ekseninin cihaz koordinatlarındaki izdüşümü: conj(curr) * (0,0,1) * curr
  const gx = 2 * (curr.x * curr.z - curr.w * curr.y) * 9.81;
  const gy = 2 * (curr.y * curr.z + curr.w * curr.x) * 9.81;
  const gz = (1 - 2 * (curr.x * curr.x + curr.y * curr.y)) * 9.81;

  return {
    dBetaDeg,
    dGammaDeg,
    dAlphaDeg,
    worldUpInDevice: { x: gx, y: gy, z: gz },
  };
}

/**
 * DeviceMotionEvent.rotationRate (deg/s) ve dt (saniye) verisini ekran yönüne ve telefon eğimine göre
 * kamera yaw (+ sağa) ve pitch (+ aşağı, - yukarı; Babylon sol-el) radyan deltasına dönüştürür.
 *
 * - Telefon dik tutulduğunda yatay dönüş (yaw) ekranın yukarı ekseninden gelir.
 * - Telefon elde 30°–60° eğik veya düz tutulduğunda Z ekseni (alpha) bileşeni yerçekimi açısıyla
 *   doğal biçimde harmanlanır; hem Android (+g) hem iOS (-g) ivme işaretleriyle tam uyumludur.
 */
export function mapRotationRateToCameraDelta(
  betaDegPerSec: number,
  gammaDegPerSec: number,
  dtSeconds: number,
  screenAngle: ScreenAngle,
  alphaDegPerSec: number = 0,
  gravity?: Readonly<GravityVector>,
): GyroAxisDelta {
  const dt = Number.isFinite(dtSeconds) ? Math.max(0, Math.min(0.1, dtSeconds)) : 0;
  const beta = Number.isFinite(betaDegPerSec) ? betaDegPerSec : 0;
  const gamma = Number.isFinite(gammaDegPerSec) ? gammaDegPerSec : 0;
  const alpha = Number.isFinite(alphaDegPerSec) ? alphaDegPerSec : 0;

  // Ekranın yukarı (up) eksenindeki açısal hız ve yerçekimi bileşeni + pitch ekseni
  let upRate = 0;
  let pitchDegPerSec = 0;
  let gUp = 0;

  switch (screenAngle) {
    case 0:
      // Dikey normal tutuş: +Y yukarı, +X sağ
      upRate = gamma;
      pitchDegPerSec = -beta;
      gUp = gravity ? gravity.y : 0;
      break;
    case 90:
      // Yatay sol (90° CCW): +X yukarı, +Y sol
      upRate = beta;
      pitchDegPerSec = gamma;
      gUp = gravity ? gravity.x : 0;
      break;
    case 180:
      // Dikey ters tutuş: -Y yukarı
      upRate = -gamma;
      pitchDegPerSec = beta;
      gUp = gravity ? -gravity.y : 0;
      break;
    case 270:
      // Yatay sağ (270° / -90° CW): -X yukarı, +Y sağ
      upRate = -beta;
      pitchDegPerSec = -gamma;
      gUp = gravity ? -gravity.x : 0;
      break;
  }

  let yawDegPerSec = -upRate;
  if (alpha !== 0 || gravity !== undefined) {
    if (
      gravity &&
      Number.isFinite(gravity.x) &&
      Number.isFinite(gravity.y) &&
      Number.isFinite(gravity.z)
    ) {
      const gz = gravity.z;
      const planeLen = Math.hypot(gUp, gz);
      if (planeLen > 1.0) {
        const cosTilt = Math.abs(gUp) / planeLen;
        // Android (+g) ve iOS (-g) işaret farkından bağımsız olarak ekran yukarı/aşağı yönünü koru
        const sameSign = Math.abs(gUp) < 0.8 ? 1 : gUp * gz >= 0 ? 1 : -1;
        const sinTilt = (Math.abs(gz) / planeLen) * sameSign;
        yawDegPerSec = -(upRate * cosTilt + alpha * sinTilt);
      } else {
        yawDegPerSec = -(upRate * 0.78 + alpha * 0.62);
      }
    } else if (alpha !== 0) {
      // Yerçekimi verisi yoksa elde doğal ~40° eğik tutuş karışımı kullan
      yawDegPerSec = -(upRate * 0.78 + alpha * 0.62);
    }
  }

  return {
    yawRad: yawDegPerSec * dt * DEG_TO_RAD,
    pitchRad: pitchDegPerSec * dt * DEG_TO_RAD,
  };
}

/**
 * DeviceOrientationEvent (alpha, beta, gamma derece) ardışık açı farklarını ekran yönüne göre
 * kamera yaw/pitch radyan deltasına dönüştürür (basit Euler yardımcısı).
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
