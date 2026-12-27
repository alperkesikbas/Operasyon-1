import {
  HUD_LAYOUT_LIMITS,
  OrientationHudLayout,
  OrientationMode,
  TOUCH_CONTROL_BASE_SIZES,
  TOUCH_CONTROL_IDS,
  TOUCH_CONTROL_LABELS,
  TouchControlId,
  cloneOrientationLayout,
  createDefaultLandscapeLayout,
  createDefaultPortraitLayout,
  detectOrientation,
  pixelToNormalized,
} from '../settings/hudLayout';
import { SettingsStore } from '../settings/settingsStore';
import { MobileControlsOverlay } from './MobileControlsOverlay';

export interface HudLayoutEditorOptions {
  store: SettingsStore;
  overlay: MobileControlsOverlay;
  container?: HTMLElement;
  onActiveChange?: (active: boolean) => void;
}

const SAVE_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
const RESET_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`;
const CANCEL_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

/**
 * PUBG Mobile / CS2 tarzı sürükle-bırak dokunmatik HUD düzenleyicisi.
 * - Tüm 6 dokunmatik kontrol (Ateş, Dürbün, Şarjör, Çömel, Zıpla, Joystick) parmak/fareyle serbestçe taşınır.
 * - Seçili butonun Boyut (%) ve Saydamlık (%) değerleri anlık ayarlanır.
 * - Yatay (landscape) ve dikey (portrait) düzenler ayrı ayrı normalize (0..1) oranla kaydedilir.
 */
export class HudLayoutEditor {
  private readonly store: SettingsStore;
  private readonly overlay: MobileControlsOverlay;
  private readonly onActiveChange?: (active: boolean) => void;
  private readonly toolbarRoot: HTMLDivElement;
  private readonly selectedLabelEl: HTMLElement;
  private readonly orientationBadgeEl: HTMLElement;
  private readonly scaleSliderEl: HTMLInputElement;
  private readonly scaleValEl: HTMLElement;
  private readonly opacitySliderEl: HTMLInputElement;
  private readonly opacityValEl: HTMLElement;

  private readonly controlBindings: Array<{
    id: TouchControlId;
    el: HTMLElement;
    onDown: (e: PointerEvent) => void;
    onMove: (e: PointerEvent) => void;
    onUp: (e: PointerEvent) => void;
  }> = [];
  private readonly onResizeBound: () => void;

  private active = false;
  private activeOrientation: OrientationMode = 'landscape';
  private draftLayouts: Record<OrientationMode, OrientationHudLayout>;
  private selectedId: TouchControlId = 'fire';
  private dragControlId: TouchControlId | null = null;
  private dragPointerId: number | null = null;
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private disposed = false;

  constructor(options: HudLayoutEditorOptions) {
    this.store = options.store;
    this.overlay = options.overlay;
    this.onActiveChange = options.onActiveChange;

    const current = this.store.get().hudLayout;
    this.draftLayouts = {
      landscape: cloneOrientationLayout(current.landscape),
      portrait: cloneOrientationLayout(current.portrait),
    };

    const container = options.container ?? document.body;
    const L = HUD_LAYOUT_LIMITS;

    this.toolbarRoot = document.createElement('div');
    this.toolbarRoot.id = 'hud-editor-bar';
    this.toolbarRoot.setAttribute('role', 'region');
    this.toolbarRoot.setAttribute('aria-label', 'Buton düzeni düzenleyici');
    this.toolbarRoot.innerHTML = `
      <div class="hud-editor-top">
        <div class="hud-editor-meta">
          <span class="hud-editor-title">BUTON DÜZENİ</span>
          <span id="hud-ed-orient" class="hud-editor-pill">YATAY</span>
          <span id="hud-ed-selected" class="hud-editor-selected">Seçili: Ateş</span>
        </div>
        <div class="hud-editor-actions">
          <button id="hud-ed-save" type="button" class="hud-ed-btn hud-ed-primary">${SAVE_SVG}<span>Kaydet</span></button>
          <button id="hud-ed-reset" type="button" class="hud-ed-btn hud-ed-secondary">${RESET_SVG}<span>Varsayılana Sıfırla</span></button>
          <button id="hud-ed-cancel" type="button" class="hud-ed-btn hud-ed-ghost">${CANCEL_SVG}<span>İptal</span></button>
        </div>
      </div>

      <div class="hud-editor-sliders">
        <label class="hud-ed-slider-row">
          <span class="hud-ed-slider-head"><span>Boyut</span><strong id="hud-ed-scale-val">100%</strong></span>
          <input id="hud-ed-scale" type="range" min="${Math.round(L.scale.min * 100)}" max="${Math.round(L.scale.max * 100)}" step="5" value="100" />
        </label>
        <label class="hud-ed-slider-row">
          <span class="hud-ed-slider-head"><span>Saydamlık</span><strong id="hud-ed-opacity-val">90%</strong></span>
          <input id="hud-ed-opacity" type="range" min="${Math.round(L.opacity.min * 100)}" max="${Math.round(L.opacity.max * 100)}" step="5" value="90" />
        </label>
      </div>
    `;
    container.appendChild(this.toolbarRoot);

    this.selectedLabelEl = this.requireElement('hud-ed-selected');
    this.orientationBadgeEl = this.requireElement('hud-ed-orient');
    this.scaleSliderEl = this.requireElement('hud-ed-scale') as HTMLInputElement;
    this.scaleValEl = this.requireElement('hud-ed-scale-val');
    this.opacitySliderEl = this.requireElement('hud-ed-opacity') as HTMLInputElement;
    this.opacityValEl = this.requireElement('hud-ed-opacity-val');

    this.requireElement('hud-ed-save').addEventListener('click', () => this.saveAndClose());
    this.requireElement('hud-ed-reset').addEventListener('click', () => this.resetCurrentOrientation());
    this.requireElement('hud-ed-cancel').addEventListener('click', () => this.cancelAndClose());

    this.scaleSliderEl.addEventListener('input', () => {
      if (!this.active) {
        return;
      }
      const pct = Number.parseFloat(this.scaleSliderEl.value);
      if (!Number.isFinite(pct)) {
        return;
      }
      const item = this.getActiveDraft()[this.selectedId];
      item.scale = Math.max(L.scale.min, Math.min(L.scale.max, pct / 100));
      this.applyDraftToOverlay();
      this.syncToolbar();
    });

    this.opacitySliderEl.addEventListener('input', () => {
      if (!this.active) {
        return;
      }
      const pct = Number.parseFloat(this.opacitySliderEl.value);
      if (!Number.isFinite(pct)) {
        return;
      }
      const item = this.getActiveDraft()[this.selectedId];
      item.opacity = Math.max(L.opacity.min, Math.min(L.opacity.max, pct / 100));
      this.applyDraftToOverlay();
      this.syncToolbar();
    });

    // Tüm 6 dokunmatik kontrole yakalama fazında sürükle-bırak Pointer Events bağla
    const controlMap = this.overlay.getTouchControlElementsMap();
    for (const id of TOUCH_CONTROL_IDS) {
      const el = controlMap[id];
      const onDown = (event: PointerEvent) => {
        if (!this.active) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.selectControl(id);
        this.dragControlId = id;
        this.dragPointerId = event.pointerId;
        const rect = el.getBoundingClientRect();
        const centerX = rect.left + rect.width * 0.5;
        const centerY = rect.top + rect.height * 0.5;
        this.dragOffsetX = centerX - event.clientX;
        this.dragOffsetY = centerY - event.clientY;
        el.classList.add('hud-dragging');
        if (typeof el.setPointerCapture === 'function') {
          try {
            el.setPointerCapture(event.pointerId);
          } catch {
            // Emülasyon ortamlarında pointer capture opsiyoneldir
          }
        }
      };

      const onMove = (event: PointerEvent) => {
        if (!this.active || this.dragControlId !== id || this.dragPointerId !== event.pointerId) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        const item = this.getActiveDraft()[id];
        const half = TOUCH_CONTROL_BASE_SIZES[id] * item.scale * 0.5;
        const w = window.innerWidth || 1280;
        const h = window.innerHeight || 720;
        const norm = pixelToNormalized(
          event.clientX + this.dragOffsetX,
          event.clientY + this.dragOffsetY,
          half,
          w,
          h,
        );
        item.x = norm.x;
        item.y = norm.y;
        this.applyDraftToOverlay();
      };

      const onUp = (event: PointerEvent) => {
        if (this.dragControlId !== id || this.dragPointerId !== event.pointerId) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        el.classList.remove('hud-dragging');
        this.dragControlId = null;
        this.dragPointerId = null;
      };

      el.addEventListener('pointerdown', onDown, true);
      el.addEventListener('pointermove', onMove, true);
      el.addEventListener('pointerup', onUp, true);
      el.addEventListener('pointercancel', onUp, true);
      this.controlBindings.push({ id, el, onDown, onMove, onUp });
    }

    this.onResizeBound = () => {
      if (!this.active) {
        return;
      }
      this.activeOrientation = detectOrientation(window.innerWidth || 1280, window.innerHeight || 720);
      this.applyDraftToOverlay();
      this.syncToolbar();
    };
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('orientationchange', this.onResizeBound);
  }

  public isActive(): boolean {
    return this.active;
  }

  public open(): void {
    if (this.disposed || this.active) {
      return;
    }
    const saved = this.store.get().hudLayout;
    this.draftLayouts = {
      landscape: cloneOrientationLayout(saved.landscape),
      portrait: cloneOrientationLayout(saved.portrait),
    };
    this.activeOrientation = detectOrientation(window.innerWidth || 1280, window.innerHeight || 720);
    this.active = true;
    this.toolbarRoot.classList.add('visible');
    this.overlay.setHudEditMode(true);
    this.selectControl('fire');
    this.applyDraftToOverlay();
    this.syncToolbar();

    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Pointer lock zaten serbest olabilir
      }
    }
    this.onActiveChange?.(true);
  }

  public saveAndClose(): void {
    if (!this.active) {
      return;
    }
    this.store.update({
      hudLayout: {
        landscape: cloneOrientationLayout(this.draftLayouts.landscape),
        portrait: cloneOrientationLayout(this.draftLayouts.portrait),
      },
    });
    this.closeInternal();
  }

  public cancelAndClose(): void {
    if (!this.active) {
      return;
    }
    this.closeInternal();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('orientationchange', this.onResizeBound);
    for (const binding of this.controlBindings) {
      binding.el.removeEventListener('pointerdown', binding.onDown, true);
      binding.el.removeEventListener('pointermove', binding.onMove, true);
      binding.el.removeEventListener('pointerup', binding.onUp, true);
      binding.el.removeEventListener('pointercancel', binding.onUp, true);
      binding.el.classList.remove('hud-selected', 'hud-dragging');
    }
    this.controlBindings.length = 0;
    this.toolbarRoot.remove();
  }

  private resetCurrentOrientation(): void {
    if (!this.active) {
      return;
    }
    this.draftLayouts[this.activeOrientation] =
      this.activeOrientation === 'landscape'
        ? createDefaultLandscapeLayout()
        : createDefaultPortraitLayout();
    this.applyDraftToOverlay();
    this.syncToolbar();
  }

  private closeInternal(): void {
    this.active = false;
    this.dragControlId = null;
    this.dragPointerId = null;
    this.toolbarRoot.classList.remove('visible');
    for (const binding of this.controlBindings) {
      binding.el.classList.remove('hud-selected', 'hud-dragging');
    }
    this.overlay.setHudEditMode(false);
    this.onActiveChange?.(false);
  }

  private selectControl(id: TouchControlId): void {
    this.selectedId = id;
    for (const binding of this.controlBindings) {
      binding.el.classList.toggle('hud-selected', binding.id === id);
    }
    this.syncToolbar();
  }

  private getActiveDraft(): OrientationHudLayout {
    return this.draftLayouts[this.activeOrientation];
  }

  private applyDraftToOverlay(): void {
    this.overlay.applyOrientationLayout(this.getActiveDraft());
  }

  private syncToolbar(): void {
    const item = this.getActiveDraft()[this.selectedId];
    this.orientationBadgeEl.textContent = this.activeOrientation === 'landscape' ? 'YATAY' : 'DİKEY';
    this.selectedLabelEl.textContent = `Seçili: ${TOUCH_CONTROL_LABELS[this.selectedId]}`;

    const scalePct = Math.round(item.scale * 100);
    const opacityPct = Math.round(item.opacity * 100);
    this.scaleSliderEl.value = String(scalePct);
    this.scaleValEl.textContent = `${scalePct}%`;
    this.opacitySliderEl.value = String(opacityPct);
    this.opacityValEl.textContent = `${opacityPct}%`;
  }

  private requireElement(id: string): HTMLElement {
    const el = this.toolbarRoot.querySelector(`#${id}`);
    if (!(el instanceof HTMLElement)) {
      throw new Error(`HUD düzenleyici öğesi bulunamadı: #${id}`);
    }
    return el;
  }
}
