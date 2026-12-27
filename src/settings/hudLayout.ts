export type TouchControlId = 'joystick' | 'fire' | 'scope' | 'reload' | 'crouch' | 'jump';
export type OrientationMode = 'landscape' | 'portrait';

export interface TouchControlLayoutItem {
  /** Normalize yatay merkez konumu (0..1 ekran genişliği oranı) */
  x: number;
  /** Normalize dikey merkez konumu (0..1 ekran yüksekliği oranı) */
  y: number;
  /** Boyut ölçeği (0.65..1.65) */
  scale: number;
  /** Saydamlık (0.25..1.0) */
  opacity: number;
}

export type OrientationHudLayout = Record<TouchControlId, TouchControlLayoutItem>;

export interface TouchHudLayoutSettings {
  landscape: OrientationHudLayout;
  portrait: OrientationHudLayout;
}

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const TOUCH_CONTROL_IDS: readonly TouchControlId[] = [
  'joystick',
  'fire',
  'scope',
  'reload',
  'crouch',
  'jump',
];

export const TOUCH_CONTROL_BASE_SIZES: Record<TouchControlId, number> = {
  joystick: 118,
  fire: 74,
  scope: 56,
  reload: 54,
  crouch: 54,
  jump: 54,
};

export const TOUCH_CONTROL_LABELS: Record<TouchControlId, string> = {
  joystick: 'Joystick',
  fire: 'Ateş',
  scope: 'Dürbün',
  reload: 'Şarjör',
  crouch: 'Çömel',
  jump: 'Zıpla',
};

export const HUD_LAYOUT_LIMITS = {
  x: { min: 0.04, max: 0.96 },
  y: { min: 0.08, max: 0.94 },
  scale: { min: 0.65, max: 1.65, step: 0.05 },
  opacity: { min: 0.25, max: 1.0, step: 0.05 },
} as const;

const EDGE_MARGIN_PX = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped * 10000) / 10000;
}

export function detectOrientation(viewportWidth: number, viewportHeight: number): OrientationMode {
  const w = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
  const h = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 720;
  return w >= h ? 'landscape' : 'portrait';
}

export function createDefaultLandscapeLayout(): OrientationHudLayout {
  return {
    joystick: { x: 0.13, y: 0.77, scale: 1.0, opacity: 0.88 },
    fire: { x: 0.82, y: 0.77, scale: 1.0, opacity: 0.94 },
    scope: { x: 0.92, y: 0.5, scale: 1.0, opacity: 0.9 },
    reload: { x: 0.8, y: 0.56, scale: 1.0, opacity: 0.88 },
    jump: { x: 0.93, y: 0.69, scale: 1.0, opacity: 0.9 },
    crouch: { x: 0.91, y: 0.87, scale: 1.0, opacity: 0.9 },
  };
}

export function createDefaultPortraitLayout(): OrientationHudLayout {
  return {
    joystick: { x: 0.2, y: 0.78, scale: 0.92, opacity: 0.88 },
    fire: { x: 0.71, y: 0.79, scale: 0.94, opacity: 0.94 },
    scope: { x: 0.88, y: 0.57, scale: 0.92, opacity: 0.9 },
    reload: { x: 0.71, y: 0.65, scale: 0.9, opacity: 0.88 },
    jump: { x: 0.89, y: 0.7, scale: 0.92, opacity: 0.9 },
    crouch: { x: 0.88, y: 0.82, scale: 0.92, opacity: 0.9 },
  };
}

export function createDefaultTouchHudLayout(): TouchHudLayoutSettings {
  return {
    landscape: createDefaultLandscapeLayout(),
    portrait: createDefaultPortraitLayout(),
  };
}

export function cloneOrientationLayout(layout: Readonly<OrientationHudLayout>): OrientationHudLayout {
  return {
    joystick: { ...layout.joystick },
    fire: { ...layout.fire },
    scope: { ...layout.scope },
    reload: { ...layout.reload },
    crouch: { ...layout.crouch },
    jump: { ...layout.jump },
  };
}

export function cloneTouchHudLayout(layout: Readonly<TouchHudLayoutSettings>): TouchHudLayoutSettings {
  return {
    landscape: cloneOrientationLayout(layout.landscape),
    portrait: cloneOrientationLayout(layout.portrait),
  };
}

export function sanitizeControlLayoutItem(
  raw: unknown,
  fallback: Readonly<TouchControlLayoutItem>,
): TouchControlLayoutItem {
  if (!isRecord(raw)) {
    return { ...fallback };
  }
  return {
    x: clampFinite(raw.x, HUD_LAYOUT_LIMITS.x.min, HUD_LAYOUT_LIMITS.x.max, fallback.x),
    y: clampFinite(raw.y, HUD_LAYOUT_LIMITS.y.min, HUD_LAYOUT_LIMITS.y.max, fallback.y),
    scale: clampFinite(
      raw.scale,
      HUD_LAYOUT_LIMITS.scale.min,
      HUD_LAYOUT_LIMITS.scale.max,
      fallback.scale,
    ),
    opacity: clampFinite(
      raw.opacity,
      HUD_LAYOUT_LIMITS.opacity.min,
      HUD_LAYOUT_LIMITS.opacity.max,
      fallback.opacity,
    ),
  };
}

export function sanitizeOrientationLayout(
  raw: unknown,
  fallback: Readonly<OrientationHudLayout>,
): OrientationHudLayout {
  const src = isRecord(raw) ? raw : {};
  const result = cloneOrientationLayout(fallback);
  for (const id of TOUCH_CONTROL_IDS) {
    result[id] = sanitizeControlLayoutItem(src[id], fallback[id]);
  }
  return result;
}

export function sanitizeTouchHudLayout(
  raw: unknown,
  fallback: Readonly<TouchHudLayoutSettings> = createDefaultTouchHudLayout(),
): TouchHudLayoutSettings {
  if (!isRecord(raw)) {
    return cloneTouchHudLayout(fallback);
  }
  return {
    landscape: sanitizeOrientationLayout(raw.landscape, fallback.landscape),
    portrait: sanitizeOrientationLayout(raw.portrait, fallback.portrait),
  };
}

/**
 * Bir butonun merkez piksel koordinatını viewport + safe-area sınırları içinde güvenli tutar.
 */
export function clampControlPixelCenter(
  pixelX: number,
  pixelY: number,
  controlHalfSizePx: number,
  viewportWidth: number,
  viewportHeight: number,
  safeInsets: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 },
): { px: number; py: number } {
  const safeW = Math.max(120, Number.isFinite(viewportWidth) ? viewportWidth : 1280);
  const safeH = Math.max(120, Number.isFinite(viewportHeight) ? viewportHeight : 720);
  const half = Math.max(12, Number.isFinite(controlHalfSizePx) ? controlHalfSizePx : 28);

  const minX = Math.min(safeW * 0.5, safeInsets.left + half + EDGE_MARGIN_PX);
  const maxX = Math.max(safeW * 0.5, safeW - safeInsets.right - half - EDGE_MARGIN_PX);
  const minY = Math.min(safeH * 0.5, safeInsets.top + half + EDGE_MARGIN_PX);
  const maxY = Math.max(safeH * 0.5, safeH - safeInsets.bottom - half - EDGE_MARGIN_PX);

  const rawX = Number.isFinite(pixelX) ? pixelX : safeW * 0.5;
  const rawY = Number.isFinite(pixelY) ? pixelY : safeH * 0.5;

  return {
    px: Math.max(minX, Math.min(maxX, rawX)),
    py: Math.max(minY, Math.min(maxY, rawY)),
  };
}

/**
 * Sürüklenen piksel merkezini ekran sınırlarına kırpıp normalize (0..1) orana çevirir.
 */
export function pixelToNormalized(
  pixelX: number,
  pixelY: number,
  controlHalfSizePx: number,
  viewportWidth: number,
  viewportHeight: number,
  safeInsets?: SafeAreaInsets,
): { x: number; y: number } {
  const safeW = Math.max(120, Number.isFinite(viewportWidth) ? viewportWidth : 1280);
  const safeH = Math.max(120, Number.isFinite(viewportHeight) ? viewportHeight : 720);
  const { px, py } = clampControlPixelCenter(
    pixelX,
    pixelY,
    controlHalfSizePx,
    safeW,
    safeH,
    safeInsets,
  );
  return {
    x: clampFinite(px / safeW, HUD_LAYOUT_LIMITS.x.min, HUD_LAYOUT_LIMITS.x.max, 0.5),
    y: clampFinite(py / safeH, HUD_LAYOUT_LIMITS.y.min, HUD_LAYOUT_LIMITS.y.max, 0.5),
  };
}

/**
 * Kayıtlı normalize (0..1) konumu geçerli ekran boyutuna göre güvenli piksel merkezine çevirir.
 */
export function normalizedToSafePixel(
  item: Readonly<TouchControlLayoutItem>,
  baseSizePx: number,
  viewportWidth: number,
  viewportHeight: number,
  safeInsets?: SafeAreaInsets,
): { px: number; py: number } {
  const safeW = Math.max(120, Number.isFinite(viewportWidth) ? viewportWidth : 1280);
  const safeH = Math.max(120, Number.isFinite(viewportHeight) ? viewportHeight : 720);
  const clampedScale = clampFinite(
    item.scale,
    HUD_LAYOUT_LIMITS.scale.min,
    HUD_LAYOUT_LIMITS.scale.max,
    1.0,
  );
  const half = (baseSizePx * clampedScale) * 0.5;
  return clampControlPixelCenter(
    item.x * safeW,
    item.y * safeH,
    half,
    safeW,
    safeH,
    safeInsets,
  );
}
