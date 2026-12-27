import { describe, expect, it } from 'vitest';
import {
  HUD_LAYOUT_LIMITS,
  TOUCH_CONTROL_BASE_SIZES,
  TOUCH_CONTROL_IDS,
  clampControlPixelCenter,
  createDefaultTouchHudLayout,
  detectOrientation,
  normalizedToSafePixel,
  pixelToNormalized,
  sanitizeTouchHudLayout,
} from '../../src/settings/hudLayout';
import { SETTINGS_STORAGE_KEY, SettingsStore, StorageLike } from '../../src/settings/settingsStore';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('hudLayout — Normalizasyon, Ekran Sınırı (Clamp), Scale/Opacity ve Fallback', () => {
  it('ekran yönünü doğru algılar ve sürüklenen konumu ekran içine kırpıp normalize eder', () => {
    expect(detectOrientation(1280, 720)).toBe('landscape');
    expect(detectOrientation(390, 844)).toBe('portrait');

    // Ekran dışına (-200, 5000) sürüklenen ateş butonu güvenli ekran içine kırpılır
    const half = (TOUCH_CONTROL_BASE_SIZES.fire * 1.2) / 2;
    const clampedPx = clampControlPixelCenter(-200, 5000, half, 400, 800, {
      top: 10,
      right: 10,
      bottom: 20,
      left: 10,
    });
    expect(clampedPx.px).toBeGreaterThanOrEqual(10 + half);
    expect(clampedPx.py).toBeLessThanOrEqual(800 - 20 - half);

    const norm = pixelToNormalized(-50, 9999, half, 400, 800);
    expect(norm.x).toBeGreaterThanOrEqual(HUD_LAYOUT_LIMITS.x.min);
    expect(norm.x).toBeLessThanOrEqual(HUD_LAYOUT_LIMITS.x.max);
    expect(norm.y).toBeGreaterThanOrEqual(HUD_LAYOUT_LIMITS.y.min);
    expect(norm.y).toBeLessThanOrEqual(HUD_LAYOUT_LIMITS.y.max);

    // Kayıtlı uç normalize konum küçük ekranda bile taşmadan güvenli piksele çevrilir
    const safePx = normalizedToSafePixel(
      { x: 0.99, y: 0.99, scale: 1.6, opacity: 1 },
      TOUCH_CONTROL_BASE_SIZES.fire,
      360,
      640,
    );
    const maxAllowedX = 360 - (TOUCH_CONTROL_BASE_SIZES.fire * 1.6) / 2;
    const maxAllowedY = 640 - (TOUCH_CONTROL_BASE_SIZES.fire * 1.6) / 2;
    expect(safePx.px).toBeLessThanOrEqual(maxAllowedX);
    expect(safePx.py).toBeLessThanOrEqual(maxAllowedY);
  });

  it('scale/opacity limitlerini kırpar ve bozuk/eksik localStorage verisinde varsayılana düşer', () => {
    const defaults = createDefaultTouchHudLayout();
    const sanitized = sanitizeTouchHudLayout(
      {
        landscape: {
          fire: { x: 4.5, y: -3, scale: 9.9, opacity: 0.02 },
          joystick: { x: Number.NaN, y: Number.POSITIVE_INFINITY, scale: 0.1, opacity: 5 },
          scope: 'corrupt',
        },
        portrait: null,
      },
      defaults,
    );

    expect(sanitized.landscape.fire.x).toBe(HUD_LAYOUT_LIMITS.x.max);
    expect(sanitized.landscape.fire.y).toBe(HUD_LAYOUT_LIMITS.y.min);
    expect(sanitized.landscape.fire.scale).toBe(HUD_LAYOUT_LIMITS.scale.max);
    expect(sanitized.landscape.fire.opacity).toBe(HUD_LAYOUT_LIMITS.opacity.min);

    expect(sanitized.landscape.joystick.x).toBe(defaults.landscape.joystick.x);
    expect(sanitized.landscape.joystick.y).toBe(defaults.landscape.joystick.y);
    expect(sanitized.landscape.joystick.scale).toBe(HUD_LAYOUT_LIMITS.scale.min);
    expect(sanitized.landscape.joystick.opacity).toBe(HUD_LAYOUT_LIMITS.opacity.max);

    expect(sanitized.landscape.scope).toEqual(defaults.landscape.scope);
    for (const id of TOUCH_CONTROL_IDS) {
      expect(sanitized.portrait[id]).toEqual(defaults.portrait[id]);
    }
  });

  it('yatay ve dikey düzeni localStorage içinde ayrı kaydeder ve bozuk JSON durumunda fallback yapar', () => {
    const corrupt = createMemoryStorage({ [SETTINGS_STORAGE_KEY]: '{bozuk' });
    const fallbackStore = new SettingsStore({ storage: corrupt });
    expect(fallbackStore.get().hudLayout.landscape.fire.x).toBeGreaterThan(0.5);
    expect(fallbackStore.get().hudLayout.portrait.joystick.x).toBeLessThan(0.5);

    const storage = createMemoryStorage();
    const store = new SettingsStore({ storage });
    const nextPortrait = {
      ...store.get().hudLayout.portrait,
      fire: { x: 0.65, y: 0.72, scale: 1.25, opacity: 0.75 },
    };
    store.updateHudLayoutForOrientation('portrait', nextPortrait);

    const reloaded = new SettingsStore({ storage });
    expect(reloaded.get().hudLayout.portrait.fire).toEqual({
      x: 0.65,
      y: 0.72,
      scale: 1.25,
      opacity: 0.75,
    });
    // Yatay düzen etkilenmemeli
    expect(reloaded.get().hudLayout.landscape.fire.x).toBe(
      createDefaultTouchHudLayout().landscape.fire.x,
    );
  });
});
