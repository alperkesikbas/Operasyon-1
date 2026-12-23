import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_PIXEL_RATIO,
  clampDevicePixelRatio,
  computeHardwareScalingLevel,
} from '../../src/core/DeviceScaling';

describe('DeviceScaling', () => {
  it('yüksek mobil piksel oranlarını (ör. 3x) varsayılan üst sınırda (2x) tutar', () => {
    expect(clampDevicePixelRatio(3)).toBe(DEFAULT_MAX_PIXEL_RATIO);
    expect(computeHardwareScalingLevel(3)).toBeCloseTo(0.5);
  });

  it('1x ile 2x arasındaki değerleri korur', () => {
    expect(clampDevicePixelRatio(1)).toBe(1);
    expect(clampDevicePixelRatio(1.5)).toBe(1.5);
    expect(computeHardwareScalingLevel(1)).toBeCloseTo(1);
  });

  it('geçersiz veya 1 altı piksel oranlarını 1 olarak döndürür', () => {
    expect(clampDevicePixelRatio(0)).toBe(1);
    expect(clampDevicePixelRatio(-2)).toBe(1);
    expect(clampDevicePixelRatio(Number.NaN)).toBe(1);
  });
});
