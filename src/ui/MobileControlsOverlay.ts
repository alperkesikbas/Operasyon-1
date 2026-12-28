import { WeaponSlot } from '../data/weapons';
import { TouchControlElements } from '../input/TouchInputProvider';
import {
  OrientationHudLayout,
  SafeAreaInsets,
  TOUCH_CONTROL_BASE_SIZES,
  TOUCH_CONTROL_IDS,
  TouchControlId,
  TouchHudLayoutSettings,
  createDefaultTouchHudLayout,
  detectOrientation,
  normalizedToSafePixel,
} from '../settings/hudLayout';
import { CrosshairSettings } from '../settings/settingsStore';
import { RECOIL_CONFIG } from '../weapons/RecoilConfig';
import { WeaponHudSnapshot } from '../weapons/WeaponSystem';
import { MinimapRadar, resolveZoneLabel } from './MinimapRadar';

export interface MobileOverlayOptions {
  container?: HTMLElement;
  onToggleAudio?: () => boolean;
  onToggleSettings?: () => void;
  onToggleScoreboard?: () => void;
  onRequestFullscreen?: () => void;
}

const SPEAKER_ON_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const SPEAKER_OFF_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
const SETTINGS_GEAR_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
const SCOREBOARD_ICON_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/><line x1="15" y1="10" x2="15" y2="20"/></svg>`;
const FULLSCREEN_ICON_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;

// PUBG Mobile stili keskin beyaz inline SVG dokunmatik kontrol ikonları (yazısız)
const FIRE_BULLET_SVG = `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true"><g transform="rotate(-38 18 18)"><path d="M18 5c2.7 3.2 4.1 6.7 4.1 10.6v8.2h-8.2v-8.2C13.9 11.7 15.3 8.2 18 5Z" fill="currentColor"/><rect x="13.4" y="25.2" width="9.2" height="2.6" rx="0.9" fill="currentColor"/><rect x="12.6" y="29" width="10.8" height="2.4" rx="1" fill="currentColor"/><path d="M13.9 16.4h8.2" stroke="rgba(16,20,28,0.65)" stroke-width="1.5"/></g></svg>`;
const SCOPE_RETICLE_SVG = `<svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="16" cy="16" r="9.5"/><path d="M16 3.5v5.5M16 23v5.5M3.5 16H9M23 16h5.5"/><circle cx="16" cy="16" r="1.7" fill="currentColor" stroke="none"/></svg>`;
const RELOAD_MAG_SVG = `<svg viewBox="0 0 32 32" width="25" height="25" fill="none" aria-hidden="true"><path d="M10.5 7.5h7.2l-1.4 7.6c-.4 2.4-.2 4.6.8 6.8l-6.1 1.6c-1.4-2.8-1.7-6-1.1-9.3l.6-6.7Z" fill="currentColor"/><path d="M11 23.6l6.8-1.7.8 2-6.8 1.8-.8-2.1Z" fill="currentColor"/><path d="M23.5 10.2a7.2 7.2 0 0 1 1.8 8.3 7.2 7.2 0 0 1-5.8 4.4" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M24.2 6.8l.4 4.4-4.2-.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CROUCH_PERSON_SVG = `<svg viewBox="0 0 32 32" width="25" height="25" fill="none" aria-hidden="true"><circle cx="17.5" cy="8.2" r="2.7" fill="currentColor"/><path d="M15.8 12.2l-3.6 4.4c-.7.9-.5 2.1.4 2.7l3.6 2.1-1.3 4.6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.2 13.8l4.4 2.1 2.4-1.3" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.8 20.6l5.1 1.1 1.5 4.4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const JUMP_PERSON_SVG = `<svg viewBox="0 0 32 32" width="25" height="25" fill="none" aria-hidden="true"><path d="M10 8.5l2.5-2.6L15 8.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18.2" cy="8" r="2.6" fill="currentColor"/><path d="M17.2 11.8l-1.8 5.6 4.4 2.2 1.6 4.7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.4 17.4l-4.6 2.7-1.2 3.9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.8 13.4l-4.5-1.5M17.4 13.6l4.4-2.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * CS2 tarzı minimal mobil FPS HUD:
 * - Sol üst: Dairesel 2D Canvas radar/minimap
 * - Üst orta: Bulunulan bölge adı + süre çubuğu
 * - Sağ üst: Skor Tablosu, Tam Ekran, Ayarlar, Ses ikonları + 4 slotlu silah seçici
 * - Merkez: Dinamik 4 çizgili yeşil CS nişangahı + tam ekran CS dürbün katmanı + hasar/HEADSHOT bildirimi
 * - Alt orta: Can/Zırh (100 | 100) + Aktif Silah + Şarjör/Yedek Mermi (dikey ekranda butonlarla çakışmaz)
 * - Sol alt: Sanal joystick | Sağ: ATEŞ / DÜRBÜN (AWP) / R / ÇÖMEL / ZIPLA butonları
 */
export class MobileControlsOverlay {
  public readonly elements: TouchControlElements;

  private readonly root: HTMLDivElement;
  private readonly radar: MinimapRadar;
  private readonly zoneLabelEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly hintEl: HTMLDivElement;
  private readonly crosshairEl: HTMLDivElement;
  private readonly scopeOverlayEl: HTMLDivElement;
  private readonly scopeZoomLabelEl: HTMLElement;
  private readonly hitFeedbackEl: HTMLDivElement;
  private readonly damageVignetteEl: HTMLDivElement;
  private readonly roundBannerEl: HTMLDivElement;
  private readonly roundBannerTitleEl: HTMLElement;
  private readonly roundBannerSubEl: HTMLElement;
  private readonly spectatorTagEl: HTMLDivElement;
  private readonly mr12ScoreEl: HTMLElement;
  private readonly armorValEl: HTMLElement;
  private readonly hpValEl: HTMLElement;
  private readonly weaponNameEl: HTMLElement;
  private readonly ammoMagEl: HTMLElement;
  private readonly ammoSlashEl: HTMLElement;
  private readonly ammoReserveEl: HTMLElement;
  private readonly reloadBarEl: HTMLElement;
  private readonly scopeButtonEl: HTMLElement;
  private readonly reloadButtonEl: HTMLElement;
  private readonly audioToggleEl: HTMLButtonElement;
  private readonly settingsToggleEl: HTMLButtonElement;
  private readonly scoreboardToggleEl: HTMLButtonElement;
  private readonly fullscreenToggleEl: HTMLButtonElement;
  private readonly safeAreaProbeEl: HTMLDivElement;
  private readonly fpsBadgeEl: HTMLDivElement;
  private readonly controlElementsMap: Record<TouchControlId, HTMLElement>;
  private readonly slotButtonMap = new Map<WeaponSlot, HTMLElement>();
  private readonly onAudioClickBound: (e: Event) => void;
  private readonly onSettingsClickBound: (e: Event) => void;
  private readonly onScoreboardClickBound: (e: Event) => void;
  private readonly onFullscreenClickBound: (e: Event) => void;
  private readonly onViewportResizeBound: () => void;

  private hudLayoutSettings: TouchHudLayoutSettings = createDefaultTouchHudLayout();
  private hudEditMode = false;
  private mr12HudActive = false;
  private lastWeaponHasScope = false;
  private lastWeaponIsMelee = false;
  private hitFeedbackTimer = 0;
  private damageFlashTimer = 0;
  private roundTimerSeconds = 115; // 1:55 başlangıç sayacı
  private baseCrosshairGapPx: number = RECOIL_CONFIG.crosshair.baseGapPx;
  private dynamicCrosshair = true;
  private targetCrosshairGapPx: number = RECOIL_CONFIG.crosshair.baseGapPx;
  private currentCrosshairGapPx: number = RECOIL_CONFIG.crosshair.baseGapPx;
  private showFps = false;
  private smoothedFps = 60;
  private fpsDisplayTimer = 0;
  private disposed = false;

  constructor(options: MobileOverlayOptions = {}) {
    const container = options.container ?? document.body;

    this.root = document.createElement('div');
    this.root.id = 'controls-overlay';
    this.root.innerHTML = `
      <div id="scope-overlay" aria-hidden="true">
        <div class="scope-vignette"></div>
        <div class="scope-line-h"></div>
        <div class="scope-line-v"></div>
        <div class="scope-ticks-h"></div>
        <div class="scope-ticks-v"></div>
        <div id="scope-zoom-label">2.5x</div>
      </div>

      <div id="radar-wrapper" aria-label="Taktiksel radar">
        <canvas id="minimap-canvas" width="112" height="112"></canvas>
      </div>

      <div id="fps-badge" aria-label="Kare hızı">60 FPS</div>

      <div id="top-hud-bar" aria-label="Bölge ve süre bilgisi">
        <span id="hud-zone-name">MID</span>
        <span id="hud-mr12-score" class="hud-mr12-score hidden">T 0 : 0 CT</span>
        <span class="top-sep">|</span>
        <span id="hud-timer">1:55</span>
      </div>

      <div id="top-right-controls">
        <button id="btn-scoreboard-toggle" type="button" class="hud-icon-btn" aria-label="Skor Tablosu (Tab)" title="Skor Tablosu (Tab)">${SCOREBOARD_ICON_SVG}</button>
        <button id="btn-fullscreen-toggle" type="button" class="hud-icon-btn" aria-label="Tam Ekran ve Yatay Kilit" title="Tam Ekran">${FULLSCREEN_ICON_SVG}</button>
        <button id="btn-settings-toggle" type="button" class="hud-icon-btn" aria-label="Ayarlar (P)" title="Ayarlar (P)">${SETTINGS_GEAR_SVG}</button>
        <button id="btn-audio-toggle" type="button" class="hud-icon-btn" aria-label="Sesi aç veya kapat" title="Ses Aç/Kapat">${SPEAKER_ON_SVG}</button>
      </div>
      <div id="safe-area-probe" aria-hidden="true"></div>

      <div id="weapon-slot-bar" aria-label="Silah slotları">
        <button id="btn-slot-1" type="button" class="slot-btn active" data-slot="1"><span class="slot-num">1</span>AK</button>
        <button id="btn-slot-2" type="button" class="slot-btn" data-slot="2"><span class="slot-num">2</span>9MM</button>
        <button id="btn-slot-3" type="button" class="slot-btn" data-slot="3"><span class="slot-num">3</span>AWP</button>
        <button id="btn-slot-4" type="button" class="slot-btn" data-slot="4"><span class="slot-num">4</span>BIÇAK</button>
      </div>

      <div id="cs-crosshair" class="has-outline" aria-hidden="true">
        <span class="ch-line ch-top"></span>
        <span class="ch-line ch-bottom"></span>
        <span class="ch-line ch-left"></span>
        <span class="ch-line ch-right"></span>
        <span class="ch-dot"></span>
      </div>

      <div id="hit-feedback" aria-hidden="true">
        <span class="hs-tick hs-tl"></span>
        <span class="hs-tick hs-tr"></span>
        <span class="hs-tick hs-bl"></span>
        <span class="hs-tick hs-br"></span>
      </div>

      <div id="damage-vignette" aria-hidden="true"></div>
      <div id="round-banner" aria-live="polite" aria-hidden="true">
        <div id="round-banner-title" class="round-banner-title">ROUND 1</div>
        <div id="round-banner-sub" class="round-banner-sub">Hazırlan</div>
      </div>
      <div id="spectator-tag" aria-live="polite" aria-hidden="true">İZLENİYOR</div>

      <div id="desktop-hint">Tıkla: Bakış Kilidi · Sol Tık: Ateş · Sağ Tık: Dürbün · R: Şarjör · F: İncele · Tab: Skor · P: Ayarlar · 1-4 / Q: Silah · WASD · Shift: Sessiz Yürü · Ctrl: Çömel · Space: Zıpla</div>

      <div id="touch-look-zone" aria-label="Kamera sürükleme alanı"></div>

      <div id="touch-joystick-zone" class="hud-touch-control" data-hud-control="joystick" aria-label="Sanal hareket joystick'i">
        <div class="joystick-ring">
          <span class="joy-tick joy-t"></span>
          <span class="joy-tick joy-b"></span>
          <span class="joy-tick joy-l"></span>
          <span class="joy-tick joy-r"></span>
          <div id="touch-joystick-knob" class="joystick-knob"></div>
        </div>
      </div>

      <div id="bottom-hud-bar" aria-label="Can, zırh ve mermi durumu">
        <div class="hud-vitals">
          <span class="hud-armor">🛡 <span id="hud-armor-val">100</span></span>
          <span class="hud-hp">✚ <span id="hud-hp-val">100</span></span>
        </div>
        <div class="hud-weapon-pill">
          <span id="weapon-name">[1] AK-47M</span>
        </div>
        <div class="hud-ammo-box">
          <span id="weapon-ammo-mag">30</span>
          <span id="ammo-slash" class="ammo-slash">/</span>
          <span id="weapon-ammo-reserve">90</span>
          <div class="reload-track"><div id="reload-bar"></div></div>
        </div>
      </div>

      <button id="btn-scope" type="button" class="touch-btn touch-btn-scope hud-touch-control hidden" data-hud-control="scope" aria-label="Dürbün aç veya kapat">${SCOPE_RETICLE_SVG}</button>
      <button id="btn-reload" type="button" class="touch-btn touch-btn-reload hud-touch-control" data-hud-control="reload" aria-label="Şarjör değiştir">${RELOAD_MAG_SVG}</button>
      <button id="btn-fire" type="button" class="touch-btn touch-btn-fire hud-touch-control" data-hud-control="fire" aria-label="Ateş et">${FIRE_BULLET_SVG}</button>
      <button id="btn-crouch" type="button" class="touch-btn touch-btn-crouch hud-touch-control" data-hud-control="crouch" aria-label="Çömel veya kalk">${CROUCH_PERSON_SVG}</button>
      <button id="btn-jump" type="button" class="touch-btn touch-btn-jump hud-touch-control" data-hud-control="jump" aria-label="Zıpla">${JUMP_PERSON_SVG}</button>
    `;
    container.appendChild(this.root);

    const radarCanvas = this.requireElement('minimap-canvas') as HTMLCanvasElement;
    this.radar = new MinimapRadar(radarCanvas);

    const slotButtons: Array<{ slot: WeaponSlot; element: HTMLElement }> = [
      { slot: 1, element: this.requireElement('btn-slot-1') },
      { slot: 2, element: this.requireElement('btn-slot-2') },
      { slot: 3, element: this.requireElement('btn-slot-3') },
      { slot: 4, element: this.requireElement('btn-slot-4') },
    ];
    for (const item of slotButtons) {
      this.slotButtonMap.set(item.slot, item.element);
    }

    this.scopeButtonEl = this.requireElement('btn-scope');
    this.reloadButtonEl = this.requireElement('btn-reload');

    this.elements = {
      joystickZone: this.requireElement('touch-joystick-zone'),
      joystickKnob: this.requireElement('touch-joystick-knob'),
      lookZone: this.requireElement('touch-look-zone'),
      jumpButton: this.requireElement('btn-jump'),
      crouchButton: this.requireElement('btn-crouch'),
      fireButton: this.requireElement('btn-fire'),
      reloadButton: this.reloadButtonEl,
      scopeButton: this.scopeButtonEl,
      weaponSlotButtons: slotButtons,
    };

    this.controlElementsMap = {
      joystick: this.elements.joystickZone,
      fire: this.elements.fireButton,
      scope: this.elements.scopeButton,
      reload: this.elements.reloadButton,
      crouch: this.elements.crouchButton,
      jump: this.elements.jumpButton,
    };

    this.zoneLabelEl = this.requireElement('hud-zone-name');
    this.timerEl = this.requireElement('hud-timer');
    this.hintEl = this.requireElement('desktop-hint') as HTMLDivElement;
    this.crosshairEl = this.requireElement('cs-crosshair') as HTMLDivElement;
    this.scopeOverlayEl = this.requireElement('scope-overlay') as HTMLDivElement;
    this.scopeZoomLabelEl = this.requireElement('scope-zoom-label');
    this.hitFeedbackEl = this.requireElement('hit-feedback') as HTMLDivElement;
    this.damageVignetteEl = this.requireElement('damage-vignette') as HTMLDivElement;
    this.roundBannerEl = this.requireElement('round-banner') as HTMLDivElement;
    this.roundBannerTitleEl = this.requireElement('round-banner-title');
    this.roundBannerSubEl = this.requireElement('round-banner-sub');
    this.spectatorTagEl = this.requireElement('spectator-tag') as HTMLDivElement;
    this.mr12ScoreEl = this.requireElement('hud-mr12-score');
    this.armorValEl = this.requireElement('hud-armor-val');
    this.hpValEl = this.requireElement('hud-hp-val');
    this.weaponNameEl = this.requireElement('weapon-name');
    this.ammoMagEl = this.requireElement('weapon-ammo-mag');
    this.ammoSlashEl = this.requireElement('ammo-slash');
    this.ammoReserveEl = this.requireElement('weapon-ammo-reserve');
    this.reloadBarEl = this.requireElement('reload-bar');
    this.audioToggleEl = this.requireElement('btn-audio-toggle') as HTMLButtonElement;
    this.settingsToggleEl = this.requireElement('btn-settings-toggle') as HTMLButtonElement;
    this.scoreboardToggleEl = this.requireElement('btn-scoreboard-toggle') as HTMLButtonElement;
    this.fullscreenToggleEl = this.requireElement('btn-fullscreen-toggle') as HTMLButtonElement;
    this.safeAreaProbeEl = this.requireElement('safe-area-probe') as HTMLDivElement;
    this.fpsBadgeEl = this.requireElement('fps-badge') as HTMLDivElement;

    this.onAudioClickBound = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if (options.onToggleAudio) {
        const muted = options.onToggleAudio();
        this.setAudioMuted(muted);
      }
    };
    this.onSettingsClickBound = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      options.onToggleSettings?.();
    };
    this.onScoreboardClickBound = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      options.onToggleScoreboard?.();
    };
    this.onFullscreenClickBound = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      options.onRequestFullscreen?.();
    };
    this.onViewportResizeBound = () => {
      if (!this.hudEditMode) {
        this.renderActiveHudLayout();
      }
    };
    this.audioToggleEl.addEventListener('pointerdown', this.onAudioClickBound);
    this.settingsToggleEl.addEventListener('pointerdown', this.onSettingsClickBound);
    this.scoreboardToggleEl.addEventListener('pointerdown', this.onScoreboardClickBound);
    this.fullscreenToggleEl.addEventListener('pointerdown', this.onFullscreenClickBound);
    window.addEventListener('resize', this.onViewportResizeBound);
    window.addEventListener('orientationchange', this.onViewportResizeBound);

    this.renderActiveHudLayout();
  }

  public setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden-in-lobby', !visible);
  }

  public getTouchControlElementsMap(): Readonly<Record<TouchControlId, HTMLElement>> {
    return this.controlElementsMap;
  }

  public applyTouchHudLayout(layoutSettings: Readonly<TouchHudLayoutSettings>): void {
    this.hudLayoutSettings = layoutSettings;
    if (!this.hudEditMode) {
      this.renderActiveHudLayout();
    }
  }

  public applyOrientationLayout(layout: Readonly<OrientationHudLayout>): void {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const safeInsets = this.readSafeAreaInsets();
    for (const id of TOUCH_CONTROL_IDS) {
      const el = this.controlElementsMap[id];
      const item = layout[id];
      const baseSize = TOUCH_CONTROL_BASE_SIZES[id];
      const { px, py } = normalizedToSafePixel(item, baseSize, w, h, safeInsets);
      el.style.left = `${px.toFixed(1)}px`;
      el.style.top = `${py.toFixed(1)}px`;
      el.style.setProperty('--hud-scale', item.scale.toFixed(3));
      el.style.setProperty('--hud-opacity', item.opacity.toFixed(3));
    }
  }

  private readSafeAreaInsets(): SafeAreaInsets {
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }
    const style = window.getComputedStyle(this.safeAreaProbeEl);
    return {
      top: Number.parseFloat(style.paddingTop) || 0,
      right: Number.parseFloat(style.paddingRight) || 0,
      bottom: Number.parseFloat(style.paddingBottom) || 0,
      left: Number.parseFloat(style.paddingLeft) || 0,
    };
  }

  public setHudEditMode(active: boolean): void {
    this.hudEditMode = active;
    this.root.classList.toggle('hud-edit-mode', active);
    this.syncContextualButtonVisibility();
    if (!active) {
      this.renderActiveHudLayout();
    }
  }

  private renderActiveHudLayout(): void {
    const orientation = detectOrientation(window.innerWidth || 1280, window.innerHeight || 720);
    this.applyOrientationLayout(this.hudLayoutSettings[orientation]);
  }

  private syncContextualButtonVisibility(): void {
    // Düzenleme modunda tüm 6 buton her zaman görünür ve sürüklenebilir
    this.scopeButtonEl.classList.toggle('hidden', !this.hudEditMode && !this.lastWeaponHasScope);
    this.reloadButtonEl.classList.toggle('hidden', !this.hudEditMode && this.lastWeaponIsMelee);
  }

  public setAudioMuted(muted: boolean): void {
    this.audioToggleEl.innerHTML = muted ? SPEAKER_OFF_SVG : SPEAKER_ON_SVG;
    this.audioToggleEl.classList.toggle('muted', muted);
    this.audioToggleEl.setAttribute('aria-pressed', String(muted));
  }

  public setSettingsOpen(open: boolean): void {
    this.settingsToggleEl.classList.toggle('active', open);
    this.settingsToggleEl.setAttribute('aria-expanded', String(open));
  }

  public applyCrosshairSettings(ch: Readonly<CrosshairSettings>): void {
    this.baseCrosshairGapPx = ch.gap;
    this.dynamicCrosshair = ch.dynamic;
    this.crosshairEl.style.setProperty('--ch-color', ch.color);
    this.crosshairEl.style.setProperty('--ch-length', `${ch.length}px`);
    this.crosshairEl.style.setProperty('--ch-thickness', `${ch.thickness}px`);
    this.crosshairEl.classList.toggle('has-dot', ch.centerDot);
    this.crosshairEl.classList.toggle('has-outline', ch.outline);
    if (!ch.dynamic) {
      this.targetCrosshairGapPx = ch.gap;
      this.currentCrosshairGapPx = ch.gap;
      this.crosshairEl.style.setProperty('--ch-gap', `${ch.gap}px`);
    }
  }

  public setShowFps(visible: boolean): void {
    this.showFps = visible;
    this.fpsBadgeEl.classList.toggle('visible', visible);
  }

  public updateFps(deltaSeconds: number): void {
    if (!this.showFps || deltaSeconds <= 0.0001) {
      return;
    }
    const instant = Math.min(240, 1 / deltaSeconds);
    this.smoothedFps = this.smoothedFps * 0.88 + instant * 0.12;
    this.fpsDisplayTimer += deltaSeconds;
    if (this.fpsDisplayTimer >= 0.25) {
      this.fpsDisplayTimer = 0;
      this.fpsBadgeEl.textContent = `${Math.round(this.smoothedFps)} FPS`;
    }
  }

  public setPointerLocked(locked: boolean): void {
    this.hintEl.classList.toggle('hidden', locked);
  }

  public updateWeaponHud(snapshot: WeaponHudSnapshot): void {
    const isScoped = snapshot.scopeLevel > 0;

    // Dürbün açıkken normal yeşil 4 çizgili nişangah gizlenir, CS dürbün katmanı açılır
    this.crosshairEl.classList.toggle('hidden', isScoped);
    this.scopeOverlayEl.classList.toggle('visible', isScoped);
    if (isScoped) {
      this.scopeZoomLabelEl.textContent = snapshot.scopeLevel === 2 ? '5.5x' : '2.5x';
    }

    const ch = RECOIL_CONFIG.crosshair;
    this.targetCrosshairGapPx = this.dynamicCrosshair
      ? this.baseCrosshairGapPx + snapshot.crosshairSpreadFactor * ch.maxExtraGapPx
      : this.baseCrosshairGapPx;
    // Ani atış/sıçrama genişlemeleri anında tepki verir, daralma yumuşakça toparlanır
    if (this.targetCrosshairGapPx > this.currentCrosshairGapPx || !this.dynamicCrosshair) {
      this.currentCrosshairGapPx = this.targetCrosshairGapPx;
      this.crosshairEl.style.setProperty('--ch-gap', `${Math.round(this.currentCrosshairGapPx)}px`);
    }

    // 4 slot seçicide aktif silah vurgusu
    for (const [slot, btn] of this.slotButtonMap.entries()) {
      btn.classList.toggle('active', slot === snapshot.slot);
    }

    // DÜRBÜN butonu yalnızca AWP seçiliyken (veya HUD düzenleme modundayken) görünür; ikon korunur
    this.lastWeaponHasScope = snapshot.hasScope;
    this.lastWeaponIsMelee = snapshot.isMelee;
    this.syncContextualButtonVisibility();
    this.scopeButtonEl.classList.toggle('active', isScoped);
    this.scopeButtonEl.classList.toggle('scope-x2', snapshot.scopeLevel === 2);
    this.scopeButtonEl.setAttribute(
      'aria-label',
      snapshot.scopeLevel === 2
        ? 'Dürbün 2x aktif'
        : snapshot.scopeLevel === 1
          ? 'Dürbün 1x aktif'
          : 'Dürbün aç veya kapat',
    );

    this.weaponNameEl.textContent = `[${snapshot.slot}] ${snapshot.shortLabel}`;
    if (snapshot.isMelee) {
      this.ammoMagEl.textContent = '∞';
      this.ammoSlashEl.style.display = 'none';
      this.ammoReserveEl.textContent = '';
      this.ammoMagEl.classList.remove('low-ammo');
    } else {
      this.ammoSlashEl.style.display = '';
      if (snapshot.isReloading) {
        this.ammoMagEl.textContent = '···';
        this.ammoReserveEl.textContent = String(snapshot.reserveAmmo);
      } else {
        this.ammoMagEl.textContent = String(snapshot.ammoInMag);
        this.ammoReserveEl.textContent = String(snapshot.reserveAmmo);
      }
      const lowThreshold = Math.max(1, Math.ceil(snapshot.magSize * 0.25));
      this.ammoMagEl.classList.toggle(
        'low-ammo',
        snapshot.ammoInMag <= lowThreshold && !snapshot.isReloading,
      );
    }

    this.reloadBarEl.style.width = snapshot.isReloading
      ? `${Math.round(snapshot.reloadProgress * 100)}%`
      : '0%';
  }

  public updateRadarAndLocation(
    playerX: number,
    playerZ: number,
    yawRadians: number,
    deltaSeconds: number,
  ): void {
    this.radar.render(playerX, playerZ, yawRadians);
    if (!this.mr12HudActive) {
      this.zoneLabelEl.textContent = resolveZoneLabel(playerX, playerZ);
      this.roundTimerSeconds -= deltaSeconds;
      if (this.roundTimerSeconds <= 0) {
        this.roundTimerSeconds = 115;
      }
      this.timerEl.textContent = formatClock(this.roundTimerSeconds);
    }
  }

  public setMr12HudActive(active: boolean): void {
    this.mr12HudActive = active;
    this.zoneLabelEl.classList.toggle('hidden', active);
    this.mr12ScoreEl.classList.toggle('hidden', !active);
    if (!active) {
      this.hideRoundBanner();
      this.setSpectatorLabel(null);
    }
  }

  public updateMr12TopHud(scoreT: number, scoreCT: number, timerSeconds: number): void {
    if (!this.mr12HudActive) {
      return;
    }
    this.mr12ScoreEl.innerHTML = `<span class="mr12-t">T ${scoreT}</span> <span class="mr12-colon">:</span> <span class="mr12-ct">${scoreCT} CT</span>`;
    this.timerEl.textContent = formatClock(Math.ceil(timerSeconds));
  }

  public updatePlayerVitals(hp: number, armor: number): void {
    const safeHp = Math.max(0, Math.round(hp));
    const safeArmor = Math.max(0, Math.round(armor));
    this.hpValEl.textContent = String(safeHp);
    this.armorValEl.textContent = String(safeArmor);
    this.hpValEl.classList.toggle('low-hp', safeHp <= 30);
  }

  public triggerDamageFlash(): void {
    this.damageFlashTimer = 0.28;
    this.damageVignetteEl.classList.add('visible');
  }

  public showRoundBanner(title: string, subtitle: string, tone: 'neutral' | 't' | 'ct' | 'halftime' = 'neutral'): void {
    this.roundBannerTitleEl.textContent = title;
    this.roundBannerSubEl.textContent = subtitle;
    this.roundBannerEl.className = `visible tone-${tone}`;
    this.roundBannerEl.setAttribute('aria-hidden', 'false');
  }

  public hideRoundBanner(): void {
    this.roundBannerEl.className = '';
    this.roundBannerEl.setAttribute('aria-hidden', 'true');
  }

  public setSpectatorLabel(botName: string | null): void {
    if (!botName) {
      this.spectatorTagEl.classList.remove('visible');
      this.spectatorTagEl.setAttribute('aria-hidden', 'true');
      return;
    }
    this.spectatorTagEl.textContent = `İZLENİYOR · ${botName}`;
    this.spectatorTagEl.classList.add('visible');
    this.spectatorTagEl.setAttribute('aria-hidden', 'false');
  }

  public showHitFeedback(_damage: number, isHeadshot: boolean, _eliminated: boolean): void {
    // Hasar yazısı gösterilmez; yalnızca kafa vuruşunda (HS) kısa ve sade bir nişangâh tepkisi yanıp söner
    if (!isHeadshot) {
      return;
    }
    this.hitFeedbackEl.classList.remove('visible');
    void this.hitFeedbackEl.offsetWidth;
    this.hitFeedbackEl.classList.add('visible');
    this.hitFeedbackTimer = 0.22;
  }

  public update(deltaSeconds: number): void {
    const ch = RECOIL_CONFIG.crosshair;
    const gapDiff = this.targetCrosshairGapPx - this.currentCrosshairGapPx;
    if (Math.abs(gapDiff) > 0.1) {
      this.currentCrosshairGapPx += gapDiff * Math.min(1, deltaSeconds * ch.smoothLerpRate);
      this.crosshairEl.style.setProperty('--ch-gap', `${this.currentCrosshairGapPx.toFixed(1)}px`);
    }

    if (this.hitFeedbackTimer > 0) {
      this.hitFeedbackTimer -= deltaSeconds;
      if (this.hitFeedbackTimer <= 0) {
        this.hitFeedbackEl.classList.remove('visible');
      }
    }

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer -= deltaSeconds;
      if (this.damageFlashTimer <= 0) {
        this.damageVignetteEl.classList.remove('visible');
      }
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.audioToggleEl.removeEventListener('pointerdown', this.onAudioClickBound);
    this.settingsToggleEl.removeEventListener('pointerdown', this.onSettingsClickBound);
    this.scoreboardToggleEl.removeEventListener('pointerdown', this.onScoreboardClickBound);
    this.fullscreenToggleEl.removeEventListener('pointerdown', this.onFullscreenClickBound);
    window.removeEventListener('resize', this.onViewportResizeBound);
    window.removeEventListener('orientationchange', this.onViewportResizeBound);
    this.root.remove();
  }

  private requireElement(id: string): HTMLElement {
    const el = this.root.querySelector(`#${id}`);
    if (!(el instanceof HTMLElement)) {
      throw new Error(`Kontrol öğesi oluşturulamadı: #${id}`);
    }
    return el;
  }
}
