export const DEFAULT_MAX_PIXEL_RATIO = 2;
export const MIN_PIXEL_RATIO = 1;

/**
 * Mobil cihazlarda yüksek piksel yoğunluğunun (ör. 3x) GPU'yu aşırı yormasını
 * önlemek için cihaz piksel oranını güvenli bir aralıkta sınırlar.
 */
export function clampDevicePixelRatio(
  devicePixelRatio: number,
  maxPixelRatio: number = DEFAULT_MAX_PIXEL_RATIO,
): number {
  const safeMax = Number.isFinite(maxPixelRatio) && maxPixelRatio >= MIN_PIXEL_RATIO
    ? maxPixelRatio
    : DEFAULT_MAX_PIXEL_RATIO;

  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio <= 0) {
    return MIN_PIXEL_RATIO;
  }

  return Math.min(Math.max(devicePixelRatio, MIN_PIXEL_RATIO), safeMax);
}

/**
 * Babylon.js'in engine.setHardwareScalingLevel() metodunun beklediği ölçek değerini hesaplar.
 * Örnek: 2x piksel oranı için hardwareScalingLevel = 0.5 olur; 3x cihazda 2x sınırıyla yine 0.5 döner.
 */
export function computeHardwareScalingLevel(
  devicePixelRatio: number,
  maxPixelRatio: number = DEFAULT_MAX_PIXEL_RATIO,
): number {
  const clamped = clampDevicePixelRatio(devicePixelRatio, maxPixelRatio);
  return 1 / clamped;
}
