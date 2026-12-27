import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GYRO_FILTER,
  DEG_TO_RAD,
  GyroFilterState,
  MAX_GYRO_DT_SECONDS,
  clampGyroDeltaSeconds,
  computeQuaternionLocalDeltaDeg,
  deviceOrientationToQuaternion,
  filterGyroDelta,
  mapOrientationDeltaToCameraDelta,
  mapRotationRateToCameraDelta,
  normalizeScreenOrientationAngle,
  wrapAngleDeltaDeg,
} from '../../src/input/GyroMath';
import { SETTINGS_LIMITS, sanitizeSettings } from '../../src/settings/settingsStore';

describe('GyroMath — Eksen Dönüşü (0/90/180/270), dt Clamp, Deadzone ve Invert', () => {
  it('ekran dönüş açılarını (0, 90, 180, 270, -90) doğru normalize eder ve eksenleri eşler', () => {
    expect(normalizeScreenOrientationAngle(0)).toBe(0);
    expect(normalizeScreenOrientationAngle(90)).toBe(90);
    expect(normalizeScreenOrientationAngle(270)).toBe(270);
    expect(normalizeScreenOrientationAngle(-90)).toBe(270);
    expect(normalizeScreenOrientationAngle(180)).toBe(180);

    // 0° (Dikey): sağa dönüş (gamma < 0) -> yaw +, yukarı kaldırma (beta > 0) -> pitch -
    const p0 = mapRotationRateToCameraDelta(30, -60, 0.02, 0);
    expect(p0.pitchRad).toBeCloseTo(-0.6 * DEG_TO_RAD, 6);
    expect(p0.yawRad).toBeCloseTo(1.2 * DEG_TO_RAD, 6);

    // 90° (Yatay sol): sağa dönüş (beta < 0) -> yaw +, yukarı kaldırma (gamma < 0) -> pitch -
    const p90 = mapRotationRateToCameraDelta(-40, -50, 0.02, 90);
    expect(p90.yawRad).toBeCloseTo(0.8 * DEG_TO_RAD, 6);
    expect(p90.pitchRad).toBeCloseTo(-1.0 * DEG_TO_RAD, 6);

    // 270° / -90° (Yatay sağ): sağa dönüş (beta > 0) -> yaw +, yukarı kaldırma (gamma > 0) -> pitch -
    const p270 = mapRotationRateToCameraDelta(40, 50, 0.02, 270);
    expect(p270.yawRad).toBeCloseTo(0.8 * DEG_TO_RAD, 6);
    expect(p270.pitchRad).toBeCloseTo(-1.0 * DEG_TO_RAD, 6);

    // İki yatay yön arasında aynı fiziksel hareket aynı kamera yönünü üretir, roll (alpha) yaw'a sızmaz
    const p90WithRoll = mapRotationRateToCameraDelta(-40, -50, 0.02, 90, 120);
    expect(p90WithRoll.yawRad).toBeCloseTo(p90.yawRad, 6);
    expect(p90WithRoll.pitchRad).toBeCloseTo(p90.pitchRad, 6);

    // 180° (Ters dikey): beta -> +pitch, gamma -> +yaw
    const p180 = mapRotationRateToCameraDelta(-30, 60, 0.02, 180);
    expect(p180.pitchRad).toBeCloseTo(-0.6 * DEG_TO_RAD, 6);
    expect(p180.yawRad).toBeCloseTo(1.2 * DEG_TO_RAD, 6);

    // DeviceOrientation 0/360 sınır sarımı ve fallback eşlemesi
    expect(wrapAngleDeltaDeg(2, 358)).toBeCloseTo(4, 6);
    expect(wrapAngleDeltaDeg(358, 2)).toBeCloseTo(-4, 6);
    const orient90 = mapOrientationDeltaToCameraDelta(-5, 0, -10, 90);
    expect(orient90.yawRad).toBeCloseTo(5 * DEG_TO_RAD, 6);
    expect(orient90.pitchRad).toBeCloseTo(-10 * DEG_TO_RAD, 6);
    const orient270 = mapOrientationDeltaToCameraDelta(-5, 0, 10, 270);
    expect(orient270.yawRad).toBeCloseTo(5 * DEG_TO_RAD, 6);
    expect(orient270.pitchRad).toBeCloseTo(-10 * DEG_TO_RAD, 6);
  });

  it('dt değerini 0.05s ile sınırlar ve geçersiz değerlerde 0 döndürür', () => {
    expect(clampGyroDeltaSeconds(0.016)).toBeCloseTo(0.016, 6);
    expect(clampGyroDeltaSeconds(0.25)).toBe(MAX_GYRO_DT_SECONDS);
    expect(clampGyroDeltaSeconds(-0.1)).toBe(0);
    expect(clampGyroDeltaSeconds(Number.NaN)).toBe(0);

    // dt = 0.4s verilse bile 0.05s olarak sınırlandırılır
    const clamped = mapRotationRateToCameraDelta(-100, 0, 0.4, 90);
    expect(clamped.yawRad).toBeCloseTo(100 * MAX_GYRO_DT_SECONDS * DEG_TO_RAD, 6);
  });

  it('küçük el titremesini deadzone ile keser ve ani sıçramaları maxDeltaRad ile sınırlar', () => {
    const state: GyroFilterState = { smoothYaw: 0, smoothPitch: 0 };

    // Deadzone altındaki mikro titreşim sıfırlanır
    const tremor = filterGyroDelta(
      { yawRad: 0.00005, pitchRad: -0.00008 },
      state,
      DEFAULT_GYRO_FILTER,
    );
    expect(tremor.yawRad).toBe(0);
    expect(tremor.pitchRad).toBe(0);

    // Aşırı sensör sıçraması maxDeltaRad sınırını asla aşmaz
    const spikeState: GyroFilterState = { smoothYaw: 0, smoothPitch: 0 };
    const spike = filterGyroDelta(
      { yawRad: 2.5, pitchRad: -4.0 },
      spikeState,
      { ...DEFAULT_GYRO_FILTER, smoothingAlpha: 1.0, maxDeltaRad: 0.12 },
    );
    expect(spike.yawRad).toBeLessThanOrEqual(0.12);
    expect(spike.pitchRad).toBeGreaterThanOrEqual(-0.12);
    expect(spike.yawRad).toBeGreaterThan(0.1);
  });

  it('invertX ve invertY eksen işaretlerini doğru ters çevirir', () => {
    const normalState: GyroFilterState = { smoothYaw: 0, smoothPitch: 0 };
    const invState: GyroFilterState = { smoothYaw: 0, smoothPitch: 0 };

    const normal = filterGyroDelta(
      { yawRad: 0.04, pitchRad: -0.03 },
      normalState,
      { ...DEFAULT_GYRO_FILTER, invertX: false, invertY: false },
    );
    const inverted = filterGyroDelta(
      { yawRad: 0.04, pitchRad: -0.03 },
      invState,
      { ...DEFAULT_GYRO_FILTER, invertX: true, invertY: true },
    );

    expect(inverted.yawRad).toBeCloseTo(-normal.yawRad, 6);
    expect(inverted.pitchRad).toBeCloseTo(-normal.pitchRad, 6);
  });

  it('settingsStore jiroskop ayarlarını doğrular ve sınır dışı/bozuk değerleri kırpar', () => {
    const sanitized = sanitizeSettings({
      gyro: {
        mode: 'invalid_mode',
        sensitivity: 9.9,
        adsMultiplier: 0.01,
        invertX: true,
        invertY: 'wrong',
      },
    });
    expect(sanitized.gyro.mode).toBe('off');
    expect(sanitized.gyro.sensitivity).toBe(SETTINGS_LIMITS.gyro.sensitivity.max);
    expect(sanitized.gyro.adsMultiplier).toBe(SETTINGS_LIMITS.gyro.adsMultiplier.min);
    expect(sanitized.gyro.invertX).toBe(true);
    expect(sanitized.gyro.invertY).toBe(false);
  });

  it('DeviceOrientation kuaterniyon fallback yatay 90° ve 270° yönlerinde 0/360 ve ±90° geçişlerinde tutarlı çalışır', () => {
    // 90° yatayda sağa 10° dönüş (0° -> 350° sarma) -> yaw +, pitch ~0
    const q90a = deviceOrientationToQuaternion(0, 0, -90);
    const q90b = deviceOrientationToQuaternion(350, 0, -90);
    const d90 = computeQuaternionLocalDeltaDeg(q90a, q90b);
    const cam90 = mapRotationRateToCameraDelta(
      d90.dBetaDeg / MAX_GYRO_DT_SECONDS,
      d90.dGammaDeg / MAX_GYRO_DT_SECONDS,
      MAX_GYRO_DT_SECONDS,
      90,
    );
    expect(cam90.yawRad).toBeCloseTo(10 * DEG_TO_RAD, 4);
    expect(cam90.pitchRad).toBeCloseTo(0, 4);

    // 270° yatayda sağa 10° dönüş (0° -> 350° sarma) -> aynı şekilde yaw +, pitch ~0
    const q270a = deviceOrientationToQuaternion(0, 0, 90);
    const q270b = deviceOrientationToQuaternion(350, 0, 90);
    const d270 = computeQuaternionLocalDeltaDeg(q270a, q270b);
    const cam270 = mapRotationRateToCameraDelta(
      d270.dBetaDeg / MAX_GYRO_DT_SECONDS,
      d270.dGammaDeg / MAX_GYRO_DT_SECONDS,
      MAX_GYRO_DT_SECONDS,
      270,
    );
    expect(cam270.yawRad).toBeCloseTo(10 * DEG_TO_RAD, 4);
    expect(cam270.pitchRad).toBeCloseTo(0, 4);

    // 90° yatayda ±90° gamma eşiğinden yukarı eğim (-88° -> -92° = 190/180/+88) -> pitch - (yukarı), 180° sıçrama yok
    const qPitch1 = deviceOrientationToQuaternion(10, 0, -88);
    const qPitch2 = deviceOrientationToQuaternion(190, 180, 88);
    const dPitch = computeQuaternionLocalDeltaDeg(qPitch1, qPitch2);
    const camPitch = mapRotationRateToCameraDelta(
      dPitch.dBetaDeg / MAX_GYRO_DT_SECONDS,
      dPitch.dGammaDeg / MAX_GYRO_DT_SECONDS,
      MAX_GYRO_DT_SECONDS,
      90,
    );
    expect(camPitch.pitchRad).toBeCloseTo(-4 * DEG_TO_RAD, 3);
    expect(Math.abs(camPitch.yawRad)).toBeLessThan(0.01);
  });
});
