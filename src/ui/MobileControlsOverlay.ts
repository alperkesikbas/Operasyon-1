import { WeaponSlot } from '../data/weapons';
import { TouchControlElements } from '../input/TouchInputProvider';
import { RECOIL_CONFIG } from '../weapons/RecoilConfig';
import { WeaponHudSnapshot } from '../weapons/WeaponSystem';
import { MinimapRadar, resolveZoneLabel } from './MinimapRadar';

export interface MobileOverlayOptions {
  container?: HTMLElement;
  onToggleAudio?: () => boolean;
}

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
  private readonly slotButtonMap = new Map<WeaponSlot, HTMLElement>();
  private readonly onAudioClickBound: (e: Event) => void;

  private hitFeedbackTimer = 0;
  private roundTimerSeconds = 115; // 1:55 başlangıç sayacı
  private targetCrosshairGapPx: number = RECOIL_CONFIG.crosshair.baseGapPx;
  private currentCrosshairGapPx: number = RECOIL_CONFIG.crosshair.baseGapPx;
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

      <div id="top-hud-bar" aria-label="Bölge ve süre bilgisi">
        <span id="hud-zone-name">MID</span>
        <span class="top-sep">|</span>
        <span id="hud-timer">1:55</span>
      </div>

      <div id="top-right-controls">
        <button id="btn-audio-toggle" type="button" class="hud-icon-btn" aria-label="Sesi aç veya kapat" title="Ses Aç/Kapat">🔊</button>
      </div>

      <div id="weapon-slot-bar" aria-label="Silah slotları">
        <button id="btn-slot-1" type="button" class="slot-btn active" data-slot="1"><span class="slot-num">1</span>AK</button>
        <button id="btn-slot-2" type="button" class="slot-btn" data-slot="2"><span class="slot-num">2</span>9MM</button>
        <button id="btn-slot-3" type="button" class="slot-btn" data-slot="3"><span class="slot-num">3</span>AWP</button>
        <button id="btn-slot-4" type="button" class="slot-btn" data-slot="4"><span class="slot-num">4</span>BIÇAK</button>
      </div>

      <div id="cs-crosshair" aria-hidden="true">
        <span class="ch-line ch-top"></span>
        <span class="ch-line ch-bottom"></span>
        <span class="ch-line ch-left"></span>
        <span class="ch-line ch-right"></span>
      </div>

      <div id="hit-feedback" aria-live="polite"></div>

      <div id="desktop-hint">Tıkla: Bakış Kilidi · Sol Tık: Ateş · Sağ Tık: Dürbün · R: Şarjör · F: İncele · 1-4 / Q: Silah · WASD · Shift: Sessiz Yürü · Ctrl: Çömel · Space: Zıpla</div>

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

    this.onAudioClickBound = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if (options.onToggleAudio) {
        const muted = options.onToggleAudio();
        this.setAudioMuted(muted);
      }
    };
    this.audioToggleEl.addEventListener('pointerdown', this.onAudioClickBound);
  }

  public setAudioMuted(muted: boolean): void {
    this.audioToggleEl.textContent = muted ? '🔇' : '🔊';
    this.audioToggleEl.classList.toggle('muted', muted);
    this.audioToggleEl.setAttribute('aria-pressed', String(muted));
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
    this.targetCrosshairGapPx = ch.baseGapPx + snapshot.crosshairSpreadFactor * ch.maxExtraGapPx;
    // Ani atış/sıçrama genişlemeleri anında tepki verir, daralma yumuşakça toparlanır
    if (this.targetCrosshairGapPx > this.currentCrosshairGapPx) {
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

  public showHitFeedback(damage: number, isHeadshot: boolean, eliminated: boolean): void {
    const prefix = isHeadshot ? 'HEADSHOT! ' : '';
    const suffix = eliminated ? ' · HEDEF DÜŞTÜ' : '';
    this.hitFeedbackEl.textContent = `${prefix}-${damage}${suffix}`;
    this.hitFeedbackEl.classList.toggle('headshot', isHeadshot);
    this.hitFeedbackEl.classList.add('visible');
    this.hitFeedbackTimer = isHeadshot ? 0.95 : 0.65;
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
