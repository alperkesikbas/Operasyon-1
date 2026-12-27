import { describe, expect, it, vi } from 'vitest';
import {
  GRAPHICS_PRESETS,
  SETTINGS_LIMITS,
  SETTINGS_STORAGE_KEY,
  SettingsStore,
  StorageLike,
  createDefaultSettings,
  sanitizeSettings,
} from '../../src/settings/settingsStore';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('settingsStore — Doğrulama, Sınır Kontrolü ve Fallback', () => {
  it('sınır dışı sayıları, geçersiz renkleri ve yanlış tipleri güvenle kırpar veya varsayılana düşer', () => {
    const defaults = createDefaultSettings(false);
    const sanitized = sanitizeSettings(
      {
        crosshair: {
          color: 'not-a-hex',
          length: 999,
          gap: -20,
          thickness: Number.NaN,
          centerDot: 'yes',
          outline: false,
          dynamic: false,
        },
        controls: {
          mouseSensitivity: 12.5,
          scopeSensitivityMultiplier: 0.01,
          touchSensitivity: Number.POSITIVE_INFINITY,
          invertY: true,
          fovDegrees: 140,
        },
        graphics: {
          preset: 'ultra-fake',
          shadowsEnabled: false,
          resolutionScale: 0.1,
          postProcessingEnabled: 'nope',
          effectDensity: 'extreme',
          showFps: true,
        },
        audio: {
          muted: true,
          masterVolume: 5,
          sfxVolume: -1,
          movementVolume: Number.NaN,
        },
      },
      defaults,
    );

    expect(sanitized.crosshair.color).toBe(defaults.crosshair.color);
    expect(sanitized.crosshair.length).toBe(SETTINGS_LIMITS.crosshair.length.max);
    expect(sanitized.crosshair.gap).toBe(SETTINGS_LIMITS.crosshair.gap.min);
    expect(sanitized.crosshair.thickness).toBe(defaults.crosshair.thickness);
    expect(sanitized.crosshair.centerDot).toBe(defaults.crosshair.centerDot);
    expect(sanitized.crosshair.outline).toBe(false);
    expect(sanitized.crosshair.dynamic).toBe(false);

    expect(sanitized.controls.mouseSensitivity).toBe(SETTINGS_LIMITS.controls.mouseSensitivity.max);
    expect(sanitized.controls.scopeSensitivityMultiplier).toBe(
      SETTINGS_LIMITS.controls.scopeSensitivityMultiplier.min,
    );
    expect(sanitized.controls.touchSensitivity).toBe(defaults.controls.touchSensitivity);
    expect(sanitized.controls.invertY).toBe(true);
    expect(sanitized.controls.fovDegrees).toBe(SETTINGS_LIMITS.controls.fovDegrees.max);

    expect(sanitized.graphics.preset).toBe(defaults.graphics.preset);
    expect(sanitized.graphics.resolutionScale).toBe(SETTINGS_LIMITS.graphics.resolutionScale.min);
    expect(sanitized.graphics.effectDensity).toBe(defaults.graphics.effectDensity);
    expect(sanitized.graphics.showFps).toBe(true);

    expect(sanitized.audio.muted).toBe(true);
    expect(sanitized.audio.masterVolume).toBe(1);
    expect(sanitized.audio.sfxVolume).toBe(0);
    expect(sanitized.audio.movementVolume).toBe(defaults.audio.movementVolume);
  });

  it('bozuk JSON veya hata fırlatan localStorage durumunda çökmeden varsayılana döner', () => {
    const corruptStorage = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: '{bozuk-json!!!',
    });
    const store1 = new SettingsStore({ storage: corruptStorage, isTouchDevice: true });
    expect(store1.get().graphics.preset).toBe('mobile');
    expect(store1.get().crosshair.color).toBe('#5cff72');

    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('storage blocked');
      },
      setItem: () => {
        throw new Error('quota exceeded');
      },
    };
    const store2 = new SettingsStore({ storage: throwingStorage });
    expect(() => store2.update({ controls: { invertY: true } })).not.toThrow();
    expect(store2.get().controls.invertY).toBe(true);
  });

  it('güncellemeleri kalıcı kaydeder, grafik ön ayarlarını uygular, dinleyicileri tetikler ve sıfırlar', () => {
    const storage = createMemoryStorage();
    const store = new SettingsStore({ storage, isTouchDevice: false });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);

    store.update({
      crosshair: { color: '#3DF2FF', centerDot: true, dynamic: false },
      controls: { mouseSensitivity: 1.45, fovDegrees: 72 },
      audio: { muted: true, masterVolume: 0.6 },
    });
    store.applyGraphicsPreset('mobile');

    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.get().graphics.shadowsEnabled).toBe(GRAPHICS_PRESETS.mobile.shadowsEnabled);
    expect(store.get().graphics.effectDensity).toBe('low');

    // Yeni örnek aynı depodan doğrulanmış veriyi geri yükler
    const reloaded = new SettingsStore({ storage, isTouchDevice: false });
    expect(reloaded.get().crosshair.color).toBe('#3df2ff');
    expect(reloaded.get().crosshair.centerDot).toBe(true);
    expect(reloaded.get().controls.mouseSensitivity).toBe(1.45);
    expect(reloaded.get().controls.fovDegrees).toBe(72);
    expect(reloaded.get().audio.muted).toBe(true);
    expect(reloaded.get().graphics.preset).toBe('mobile');

    reloaded.reset();
    expect(reloaded.get().controls.mouseSensitivity).toBe(1.0);
    expect(reloaded.get().audio.muted).toBe(false);
    expect(reloaded.get().graphics.preset).toBe('high');

    unsub();
  });
});
