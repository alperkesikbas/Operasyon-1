import { WeaponSlot } from '../data/weapons';
import { TouchControlElements } from '../input/TouchInputProvider';
import { CrosshairSettings } from '../settings/settingsStore';
import { RECOIL_CONFIG } from '../weapons/RecoilConfig';
import { WeaponHudSnapshot } from '../weapons/WeaponSystem';
import { MinimapRadar, resolveZoneLabel } from './MinimapRadar';

export interface MobileOverlayOptions {
  container?: HTMLElement;
  onToggleAudio?: () => boolean;
  onToggleSettings?: () => void;
}

const SPEAKER_ON_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const SPEAKER_OFF_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
const SETTINGS_GEAR_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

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
 * - Sağ üst: Ses Aç/Kapat ikonu + 4 slotlu silah seçici (1 AK, 2 9MM, 3 AWP, 4 BIÇAK)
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
  private readonly weaponNameEl: HTMLElement;
  private readonly ammoMagEl: HTMLElement;
  private readonly ammoSlashEl: HTMLElement;
  private readonly ammoReserveEl: HTMLElement;
  private readonly reloadBarEl: HTMLElement;
  private readonly scopeButtonEl: HTMLElement;
  private readonly reloadButtonEl: HTMLElement;
  private readonly audioToggleEl: HTMLButtonElement;
  private readonly settingsToggleEl: HTMLButtonElement;
  private readonly fpsBadgeEl: HTMLDivElement;
  private readonly slotButtonMap = new Map<WeaponSlot, HTMLElement>();
  private readonly onAudioClickBound: (e: Event) => void;
  private readonly onSettingsClickBound: (e: Event) => void;

  private hitFeedbackTimer = 0;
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
        <span class="top-sep">|</span>
        <span id="hud-timer">1:55</span>
      </div>

      <div id="top-right-controls">
        <button id="btn-settings-toggle" type="button" class="hud-icon-btn" aria-label="Ayarlar (P)" title="Ayarlar (P)">${SETTINGS_GEAR_SVG}</button>
        <button id="btn-audio-toggle" type="button" class="hud-icon-btn" aria-label="Sesi aç veya kapat" title="Ses Aç/Kapat">${SPEAKER_ON_SVG}</button>
      </div>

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

      <div id="desktop-hint">Tıkla: Bakış Kilidi · Sol Tık: Ateş · Sağ Tık: Dürbün · R: Şarjör · F: İncele · P: Ayarlar · 1-4 / Q: Silah · WASD · Shift: Sessiz Yürü · Ctrl: Çömel · Space: Zıpla</div>

      <div id="touch-look-zone" aria-label="Kamera sürükleme alanı"></div>

      <div id="touch-joystick-zone" aria-label="Sanal hareket joystick'i">
        <div class="joystick-ring">
          <div id="touch-joystick-knob" class="joystick-knob"></div>
        </div>
      </div>

      <div id="bottom-hud-bar" aria-label="Can, zırh ve mermi durumu">
        <div class="hud-vitals">
          <span class="hud-armor">🛡 100</span>
          <span class="hud-hp">✚ 100</span>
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

      <div id="touch-weapon-buttons">
        <button id="btn-scope" type="button" class="touch-btn touch-btn-scope hidden">DÜRBÜN</button>
        <button id="btn-reload" type="button" class="touch-btn touch-btn-sm">R</button>
        <button id="btn-fire" type="button" class="touch-btn touch-btn-fire">ATEŞ</button>
      </div>

      <div id="touch-action-buttons">
        <button id="btn-crouch" type="button" class="touch-btn">ÇÖMEL</button>
        <button id="btn-jump" type="button" class="touch-btn">ZIPLA</button>
      </div>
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

    this.zoneLabelEl = this.requireElement('hud-zone-name');
    this.timerEl = this.requireElement('hud-timer');
    this.hintEl = this.requireElement('desktop-hint') as HTMLDivElement;
    this.crosshairEl = this.requireElement('cs-crosshair') as HTMLDivElement;
    this.scopeOverlayEl = this.requireElement('scope-overlay') as HTMLDivElement;
    this.scopeZoomLabelEl = this.requireElement('scope-zoom-label');
    this.hitFeedbackEl = this.requireElement('hit-feedback') as HTMLDivElement;
    this.weaponNameEl = this.requireElement('weapon-name');
    this.ammoMagEl = this.requireElement('weapon-ammo-mag');
    this.ammoSlashEl = this.requireElement('ammo-slash');
    this.ammoReserveEl = this.requireElement('weapon-ammo-reserve');
    this.reloadBarEl = this.requireElement('reload-bar');
    this.audioToggleEl = this.requireElement('btn-audio-toggle') as HTMLButtonElement;
    this.settingsToggleEl = this.requireElement('btn-settings-toggle') as HTMLButtonElement;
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
    this.audioToggleEl.addEventListener('pointerdown', this.onAudioClickBound);
    this.settingsToggleEl.addEventListener('pointerdown', this.onSettingsClickBound);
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

    // DÜRBÜN butonu yalnızca AWP seçiliyken görünür
    this.scopeButtonEl.classList.toggle('hidden', !snapshot.hasScope);
    this.scopeButtonEl.classList.toggle('active', isScoped);
    this.scopeButtonEl.textContent =
      snapshot.scopeLevel === 2 ? 'DÜRBÜN 2x' : snapshot.scopeLevel === 1 ? 'DÜRBÜN 1x' : 'DÜRBÜN';

    // Bıçak seçiliyken şarjör butonu gizlenir
    this.reloadButtonEl.classList.toggle('hidden', snapshot.isMelee);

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
    this.zoneLabelEl.textContent = resolveZoneLabel(playerX, playerZ);

    this.roundTimerSeconds -= deltaSeconds;
    if (this.roundTimerSeconds <= 0) {
      this.roundTimerSeconds = 115;
    }
    this.timerEl.textContent = formatClock(this.roundTimerSeconds);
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
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.audioToggleEl.removeEventListener('pointerdown', this.onAudioClickBound);
    this.settingsToggleEl.removeEventListener('pointerdown', this.onSettingsClickBound);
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
