import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GYRO_FILTER,
  DEG_TO_RAD,
  GyroFilterState,
  filterGyroDelta,
  mapOrientationDeltaToCameraDelta,
  mapRotationRateToCameraDelta,
  normalizeScreenOrientationAngle,
  wrapAngleDeltaDeg,
} from '../../src/input/GyroMath';
import { SETTINGS_LIMITS, sanitizeSettings } from '../../src/settings/settingsStore';

describe('GyroMath — Eksen Dönüşü (0/90/270), Deadzone, Clamp ve Invert', () => {
  it('ekran dönüş açılarını (0, 90, 180, 270, -90) doğru normalize eder ve eksenleri eşler', () => {
    expect(normalizeScreenOrientationAngle(0)).toBe(0);
    expect(normalizeScreenOrientationAngle(90)).toBe(90);
    expect(normalizeScreenOrientationAngle(270)).toBe(270);
    expect(normalizeScreenOrientationAngle(-90)).toBe(270);
    expect(normalizeScreenOrientationAngle(180)).toBe(180);

    // 0° (Dikey): beta -> -pitch, gamma -> -yaw
    const p0 = mapRotationRateToCameraDelta(30, 60, 0.1, 0);
    expect(p0.pitchRad).toBeCloseTo(-3 * DEG_TO_RAD, 6);
    expect(p0.yawRad).toBeCloseTo(-6 * DEG_TO_RAD, 6);

    // 90° (Yatay sol): beta -> -yaw, gamma -> +pitch
    const p90 = mapRotationRateToCameraDelta(30, 60, 0.1, 90);
    expect(p90.yawRad).toBeCloseTo(-3 * DEG_TO_RAD, 6);
    expect(p90.pitchRad).toBeCloseTo(6 * DEG_TO_RAD, 6);

    // 270° / -90° (Yatay sağ): beta -> +yaw, gamma -> -pitch
    const p270 = mapRotationRateToCameraDelta(30, 60, 0.1, 270);
    expect(p270.yawRad).toBeCloseTo(3 * DEG_TO_RAD, 6);
    expect(p270.pitchRad).toBeCloseTo(-6 * DEG_TO_RAD, 6);

    // DeviceOrientation 360° sınır sarımı ve fallback eşlemesi
    expect(wrapAngleDeltaDeg(2, 358)).toBeCloseTo(4, 6);
    expect(wrapAngleDeltaDeg(358, 2)).toBeCloseTo(-4, 6);
    const orient90 = mapOrientationDeltaToCameraDelta(5, 0, 10, 90);
    expect(orient90.yawRad).toBeCloseTo(-5 * DEG_TO_RAD, 6);
    expect(orient90.pitchRad).toBeCloseTo(10 * DEG_TO_RAD, 6);
  });

  it('küçük el titremesini deadzone ile keser ve ani sıçramaları maxDeltaRad ile sınırlar', () => {
    const state: GyroFilterState = { smoothYaw: 0, smoothPitch: 0 };

    // Deadzone altındaki mikro titreşim sıfırlanır
    const tremor = filterGyroDelta(
      { yawRad: 0.0002, pitchRad: -0.0003 },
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
});
