import { AudioSourceMode, sanitizeAudioSourceMode } from '../audio/AudioManifest';
import {
  OrientationHudLayout,
  OrientationMode,
  TouchHudLayoutSettings,
  cloneTouchHudLayout,
  createDefaultTouchHudLayout,
  sanitizeOrientationLayout,
  sanitizeTouchHudLayout,
} from './hudLayout';

export type { AudioSourceMode };

export type GraphicsPresetId = 'mobile' | 'medium' | 'high';
export type EffectDensityId = 'low' | 'medium' | 'high';
export type GyroMode = 'off' | 'always' | 'scope_only';

export interface GyroSettings {
  mode: GyroMode;
  sensitivity: number;
  adsMultiplier: number;
  invertX: boolean;
  invertY: boolean;
}

export interface CrosshairSettings {
  /** Geçerli #RRGGBB renk kodu */
  color: string;
  /** Çizgi uzunluğu (px) */
  length: number;
  /** Merkez açıklığı (px) */
  gap: number;
  /** Çizgi kalınlığı (px) */
  thickness: number;
  /** Merkez nokta görünürlüğü */
  centerDot: boolean;
  /** Siyah dış kontur */
  outline: boolean;
  /** Hareket/sekmede dinamik açılma (false = statik) */
  dynamic: boolean;
}

export interface ControlSettings {
  /** Masaüstü fare hassasiyet çarpanı */
  mouseSensitivity: number;
  /** AWP dürbün açıkken ek hassasiyet çarpanı */
  scopeSensitivityMultiplier: number;
  /** Mobil dokunmatik bakış hassasiyet çarpanı */
  touchSensitivity: number;
  /** Dikey bakış eksenini ters çevir */
  invertY: boolean;
  /** Dikey görüş açısı (derece) */
  fovDegrees: number;
}

export interface GraphicsSettings {
  preset: GraphicsPresetId;
  shadowsEnabled: boolean;
  /** Maksimum DPR / çözünürlük ölçeği */
  resolutionScale: number;
  postProcessingEnabled: boolean;
  /** Görüntü kenar keskinleştirme (Sharpen) */
  sharpenEnabled: boolean;
  /** Mermi izi, kovan ve çarpma parçacığı yoğunluğu */
  effectDensity: EffectDensityId;
  showFps: boolean;
}

export interface AudioSettings {
  muted: boolean;
  lobbyMusicEnabled: boolean;
  masterVolume: number;
  sfxVolume: number;
  movementVolume: number;
  sourceMode: AudioSourceMode;
}

/**
 * Tüm kullanıcı ayarlarının tek tip güvenli sözleşmesi.
 * İleride jiroskop (gyro) veya ek ses kanalları yeni alt alan olarak geriye dönük
 * uyumlu biçimde eklenebilir.
 */
export interface GameSettings {
  version: number;
  crosshair: CrosshairSettings;
  controls: ControlSettings;
  gyro: GyroSettings;
  graphics: GraphicsSettings;
  audio: AudioSettings;
  hudLayout: TouchHudLayoutSettings;
}

export interface GameSettingsPatch {
  crosshair?: Partial<CrosshairSettings>;
  controls?: Partial<ControlSettings>;
  gyro?: Partial<GyroSettings>;
  graphics?: Partial<GraphicsSettings>;
  audio?: Partial<AudioSettings>;
  hudLayout?: Partial<TouchHudLayoutSettings>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const SETTINGS_STORAGE_KEY = 'operasyon1.settings.v1';
export const SETTINGS_SCHEMA_VERSION = 1;

export interface NumericRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const SETTINGS_LIMITS = {
  crosshair: {
    length: { min: 3, max: 18, step: 1 } as NumericRange,
    gap: { min: 0, max: 14, step: 1 } as NumericRange,
    thickness: { min: 1, max: 5, step: 1 } as NumericRange,
  },
  controls: {
    mouseSensitivity: { min: 0.2, max: 3.0, step: 0.05 } as NumericRange,
    scopeSensitivityMultiplier: { min: 0.3, max: 2.0, step: 0.05 } as NumericRange,
    touchSensitivity: { min: 0.3, max: 3.0, step: 0.05 } as NumericRange,
    fovDegrees: { min: 50, max: 82, step: 1 } as NumericRange,
  },
  gyro: {
    sensitivity: { min: 0.2, max: 3.0, step: 0.05 } as NumericRange,
    adsMultiplier: { min: 0.2, max: 2.0, step: 0.05 } as NumericRange,
  },
  graphics: {
    resolutionScale: { min: 0.75, max: 2.0, step: 0.05 } as NumericRange,
  },
  audio: {
    masterVolume: { min: 0, max: 1, step: 0.05 } as NumericRange,
    sfxVolume: { min: 0, max: 1, step: 0.05 } as NumericRange,
    movementVolume: { min: 0, max: 1, step: 0.05 } as NumericRange,
  },
} as const;

export const CROSSHAIR_COLOR_PRESETS: ReadonlyArray<{ id: string; label: string; hex: string }> = [
  { id: 'green', label: 'Yeşil', hex: '#5cff72' },
  { id: 'cyan', label: 'Turkuaz', hex: '#3df2ff' },
  { id: 'yellow', label: 'Sarı', hex: '#ffe24a' },
  { id: 'white', label: 'Beyaz', hex: '#f4f8ff' },
  { id: 'red', label: 'Kırmızı', hex: '#ff5252' },
  { id: 'pink', label: 'Pembe', hex: '#ff66d9' },
];

export const GRAPHICS_PRESETS: Record<
  GraphicsPresetId,
  Pick<
    GraphicsSettings,
    'shadowsEnabled' | 'resolutionScale' | 'postProcessingEnabled' | 'sharpenEnabled' | 'effectDensity'
  >
> = {
  mobile: {
    shadowsEnabled: false,
    // Mobilde 1.0x yerine dengeli 1.45x DPR + buğusuz doğrudan donanımsal çizim
    resolutionScale: 1.45,
    postProcessingEnabled: false,
    sharpenEnabled: false,
    effectDensity: 'low',
  },
  medium: {
    shadowsEnabled: true,
    resolutionScale: 1.65,
    postProcessingEnabled: false,
    sharpenEnabled: true,
    effectDensity: 'medium',
  },
  high: {
    shadowsEnabled: true,
    resolutionScale: 2.0,
    postProcessingEnabled: true,
    sharpenEnabled: true,
    effectDensity: 'high',
  },
};

const VALID_PRESETS = new Set<GraphicsPresetId>(['mobile', 'medium', 'high']);
const VALID_DENSITIES = new Set<EffectDensityId>(['low', 'medium', 'high']);
const VALID_GYRO_MODES = new Set<GyroMode>(['off', 'always', 'scope_only']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampNumber(value: unknown, range: NumericRange, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(range.min, Math.min(range.max, value));
  // Ondalık kayma gürültüsünü temizle
  return Math.round(clamped * 1000) / 1000;
}

function sanitizeBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value) ? value.toLowerCase() : fallback;
}

function sanitizePreset(value: unknown, fallback: GraphicsPresetId): GraphicsPresetId {
  return typeof value === 'string' && VALID_PRESETS.has(value as GraphicsPresetId)
    ? (value as GraphicsPresetId)
    : fallback;
}

function sanitizeDensity(value: unknown, fallback: EffectDensityId): EffectDensityId {
  return typeof value === 'string' && VALID_DENSITIES.has(value as EffectDensityId)
    ? (value as EffectDensityId)
    : fallback;
}

function sanitizeGyroMode(value: unknown, fallback: GyroMode): GyroMode {
  return typeof value === 'string' && VALID_GYRO_MODES.has(value as GyroMode)
    ? (value as GyroMode)
    : fallback;
}

export function createDefaultSettings(isTouchDevice: boolean = false): GameSettings {
  const defaultPreset: GraphicsPresetId = isTouchDevice ? 'mobile' : 'high';
  const presetValues = GRAPHICS_PRESETS[defaultPreset];

  return {
    version: SETTINGS_SCHEMA_VERSION,
    crosshair: {
      color: '#5cff72',
      length: 9,
      gap: 4,
      thickness: 2,
      centerDot: false,
      outline: true,
      dynamic: true,
    },
    controls: {
      mouseSensitivity: 1.0,
      scopeSensitivityMultiplier: 1.0,
      touchSensitivity: 1.0,
      invertY: false,
      fovDegrees: 60,
    },
    gyro: {
      mode: 'off',
      sensitivity: 1.0,
      adsMultiplier: 0.65,
      invertX: false,
      invertY: false,
    },
    graphics: {
      preset: defaultPreset,
      shadowsEnabled: presetValues.shadowsEnabled,
      resolutionScale: presetValues.resolutionScale,
      postProcessingEnabled: presetValues.postProcessingEnabled,
      sharpenEnabled: presetValues.sharpenEnabled,
      effectDensity: presetValues.effectDensity,
      showFps: false,
    },
    audio: {
      muted: false,
      lobbyMusicEnabled: true,
      masterVolume: 0.8,
      sfxVolume: 1.0,
      movementVolume: 0.85,
      sourceMode: 'auto',
    },
    hudLayout: createDefaultTouchHudLayout(),
  };
}

function cloneSettings(settings: GameSettings): GameSettings {
  return {
    version: settings.version,
    crosshair: { ...settings.crosshair },
    controls: { ...settings.controls },
    gyro: { ...settings.gyro },
    graphics: { ...settings.graphics },
    audio: { ...settings.audio },
    hudLayout: cloneTouchHudLayout(settings.hudLayout),
  };
}

/**
 * Herhangi bir ham/bozuk veriyi güvenli sınırlara ve varsayılan fallback değerlere dönüştürür.
 */
export function sanitizeSettings(
  raw: unknown,
  fallback: GameSettings = createDefaultSettings(),
): GameSettings {
  const base = cloneSettings(fallback);
  if (!isRecord(raw)) {
    return base;
  }

  const rawCh = isRecord(raw.crosshair) ? raw.crosshair : {};
  const rawCtrl = isRecord(raw.controls) ? raw.controls : {};
  const rawGyro = isRecord(raw.gyro) ? raw.gyro : {};
  const rawGfx = isRecord(raw.graphics) ? raw.graphics : {};
  const rawAudio = isRecord(raw.audio) ? raw.audio : {};

  return {
    version: SETTINGS_SCHEMA_VERSION,
    crosshair: {
      color: sanitizeColor(rawCh.color, base.crosshair.color),
      length: Math.round(clampNumber(rawCh.length, SETTINGS_LIMITS.crosshair.length, base.crosshair.length)),
      gap: Math.round(clampNumber(rawCh.gap, SETTINGS_LIMITS.crosshair.gap, base.crosshair.gap)),
      thickness: Math.round(
        clampNumber(rawCh.thickness, SETTINGS_LIMITS.crosshair.thickness, base.crosshair.thickness),
      ),
      centerDot: sanitizeBool(rawCh.centerDot, base.crosshair.centerDot),
      outline: sanitizeBool(rawCh.outline, base.crosshair.outline),
      dynamic: sanitizeBool(rawCh.dynamic, base.crosshair.dynamic),
    },
    controls: {
      mouseSensitivity: clampNumber(
        rawCtrl.mouseSensitivity,
        SETTINGS_LIMITS.controls.mouseSensitivity,
        base.controls.mouseSensitivity,
      ),
      scopeSensitivityMultiplier: clampNumber(
        rawCtrl.scopeSensitivityMultiplier,
        SETTINGS_LIMITS.controls.scopeSensitivityMultiplier,
        base.controls.scopeSensitivityMultiplier,
      ),
      touchSensitivity: clampNumber(
        rawCtrl.touchSensitivity,
        SETTINGS_LIMITS.controls.touchSensitivity,
        base.controls.touchSensitivity,
      ),
      invertY: sanitizeBool(rawCtrl.invertY, base.controls.invertY),
      fovDegrees: Math.round(
        clampNumber(rawCtrl.fovDegrees, SETTINGS_LIMITS.controls.fovDegrees, base.controls.fovDegrees),
      ),
    },
    gyro: {
      mode: sanitizeGyroMode(rawGyro.mode, base.gyro.mode),
      sensitivity: clampNumber(
        rawGyro.sensitivity,
        SETTINGS_LIMITS.gyro.sensitivity,
        base.gyro.sensitivity,
      ),
      adsMultiplier: clampNumber(
        rawGyro.adsMultiplier,
        SETTINGS_LIMITS.gyro.adsMultiplier,
        base.gyro.adsMultiplier,
      ),
      invertX: sanitizeBool(rawGyro.invertX, base.gyro.invertX),
      invertY: sanitizeBool(rawGyro.invertY, base.gyro.invertY),
    },
    graphics: {
      preset: sanitizePreset(rawGfx.preset, base.graphics.preset),
      shadowsEnabled: sanitizeBool(rawGfx.shadowsEnabled, base.graphics.shadowsEnabled),
      resolutionScale: clampNumber(
        rawGfx.resolutionScale,
        SETTINGS_LIMITS.graphics.resolutionScale,
        base.graphics.resolutionScale,
      ),
      postProcessingEnabled: sanitizeBool(
        rawGfx.postProcessingEnabled,
        base.graphics.postProcessingEnabled,
      ),
      sharpenEnabled: sanitizeBool(rawGfx.sharpenEnabled, base.graphics.sharpenEnabled),
      effectDensity: sanitizeDensity(rawGfx.effectDensity, base.graphics.effectDensity),
      showFps: sanitizeBool(rawGfx.showFps, base.graphics.showFps),
    },
    audio: {
      muted: sanitizeBool(rawAudio.muted, base.audio.muted),
      lobbyMusicEnabled: sanitizeBool(rawAudio.lobbyMusicEnabled, base.audio.lobbyMusicEnabled),
      masterVolume: clampNumber(
        rawAudio.masterVolume,
        SETTINGS_LIMITS.audio.masterVolume,
        base.audio.masterVolume,
      ),
      sfxVolume: clampNumber(
        rawAudio.sfxVolume,
        SETTINGS_LIMITS.audio.sfxVolume,
        base.audio.sfxVolume,
      ),
      movementVolume: clampNumber(
        rawAudio.movementVolume,
        SETTINGS_LIMITS.audio.movementVolume,
        base.audio.movementVolume,
      ),
      sourceMode: sanitizeAudioSourceMode(rawAudio.sourceMode, base.audio.sourceMode),
    },
    hudLayout: sanitizeTouchHudLayout(raw.hudLayout, base.hudLayout),
  };
}

function resolveBrowserStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Gizli sekme veya engellenmiş depolama ortamı
  }
  return null;
}

export type SettingsListener = (settings: Readonly<GameSettings>) => void;

export interface SettingsStoreOptions {
  storage?: StorageLike | null;
  storageKey?: string;
  isTouchDevice?: boolean;
}

/**
 * Tip güvenli, sınır kontrollü ve bozuk localStorage verisine dayanıklı merkezi ayar deposu.
 */
export class SettingsStore {
  private readonly storage: StorageLike | null;
  private readonly storageKey: string;
  private readonly defaults: GameSettings;
  private readonly listeners = new Set<SettingsListener>();
  private state: GameSettings;

  constructor(options: SettingsStoreOptions = {}) {
    this.storage = options.storage !== undefined ? options.storage : resolveBrowserStorage();
    this.storageKey = options.storageKey ?? SETTINGS_STORAGE_KEY;
    this.defaults = createDefaultSettings(options.isTouchDevice ?? false);
    this.state = this.loadFromStorage();
  }

  public get(): Readonly<GameSettings> {
    return this.state;
  }

  public update(patch: GameSettingsPatch): Readonly<GameSettings> {
    const merged: GameSettings = {
      version: SETTINGS_SCHEMA_VERSION,
      crosshair: { ...this.state.crosshair, ...(patch.crosshair ?? {}) },
      controls: { ...this.state.controls, ...(patch.controls ?? {}) },
      gyro: { ...this.state.gyro, ...(patch.gyro ?? {}) },
      graphics: { ...this.state.graphics, ...(patch.graphics ?? {}) },
      audio: { ...this.state.audio, ...(patch.audio ?? {}) },
      hudLayout: {
        landscape: patch.hudLayout?.landscape
          ? sanitizeOrientationLayout(patch.hudLayout.landscape, this.defaults.hudLayout.landscape)
          : this.state.hudLayout.landscape,
        portrait: patch.hudLayout?.portrait
          ? sanitizeOrientationLayout(patch.hudLayout.portrait, this.defaults.hudLayout.portrait)
          : this.state.hudLayout.portrait,
      },
    };
    this.state = sanitizeSettings(merged, this.defaults);
    this.saveToStorage();
    this.emit();
    return this.state;
  }

  public updateHudLayoutForOrientation(
    orientation: OrientationMode,
    layout: OrientationHudLayout,
  ): Readonly<GameSettings> {
    return this.update({
      hudLayout: orientation === 'landscape' ? { landscape: layout } : { portrait: layout },
    });
  }

  public applyGraphicsPreset(preset: GraphicsPresetId): Readonly<GameSettings> {
    const safePreset = sanitizePreset(preset, this.defaults.graphics.preset);
    const values = GRAPHICS_PRESETS[safePreset];
    return this.update({
      graphics: {
        preset: safePreset,
        shadowsEnabled: values.shadowsEnabled,
        resolutionScale: values.resolutionScale,
        postProcessingEnabled: values.postProcessingEnabled,
        sharpenEnabled: values.sharpenEnabled,
        effectDensity: values.effectDensity,
      },
    });
  }

  public reset(): Readonly<GameSettings> {
    this.state = cloneSettings(this.defaults);
    this.saveToStorage();
    this.emit();
    return this.state;
  }

  public subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private loadFromStorage(): GameSettings {
    if (!this.storage) {
      return cloneSettings(this.defaults);
    }
    try {
      const rawText = this.storage.getItem(this.storageKey);
      if (!rawText) {
        return cloneSettings(this.defaults);
      }
      const parsed: unknown = JSON.parse(rawText);
      return sanitizeSettings(parsed, this.defaults);
    } catch {
      return cloneSettings(this.defaults);
    }
  }

  private saveToStorage(): void {
    if (!this.storage) {
      return;
    }
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch {
      // Depolama kotası veya güvenlik kısıtında uygulama çökmeden devam eder
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
