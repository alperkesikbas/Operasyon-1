import { TouchControlElements } from '../input/TouchInputProvider';
import { WeaponHudSnapshot } from '../weapons/WeaponSystem';
import { MinimapRadar, resolveZoneLabel } from './MinimapRadar';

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
 * - Merkez: Dinamik 4 çizgili yeşil CS nişangahı + hasar/HEADSHOT geri bildirimi
 * - Alt orta: Can/Zırh (100 | 100) + Aktif Silah + Şarjör/Yedek Mermi (30 / 90)
 * - Sol alt: Sanal joystick | Sağ: Sade, yarı saydam ATEŞ/ŞARJÖR/1-2/ÇÖMEL/ZIPLA butonları
 */
export class MobileControlsOverlay {
  public readonly elements: TouchControlElements;

  private readonly root: HTMLDivElement;
  private readonly radar: MinimapRadar;
  private readonly zoneLabelEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly hintEl: HTMLDivElement;
  private readonly crosshairEl: HTMLDivElement;
  private readonly hitFeedbackEl: HTMLDivElement;
  private readonly weaponNameEl: HTMLElement;
  private readonly ammoMagEl: HTMLElement;
  private readonly ammoReserveEl: HTMLElement;
  private readonly reloadBarEl: HTMLElement;

  private hitFeedbackTimer = 0;
  private roundTimerSeconds = 115; // 1:55 başlangıç sayacı
  private disposed = false;

  constructor(container: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.id = 'controls-overlay';
    this.root.innerHTML = `
      <div id="radar-wrapper" aria-label="Taktiksel radar">
        <canvas id="minimap-canvas" width="112" height="112"></canvas>
      </div>

      <div id="top-hud-bar" aria-label="Bölge ve süre bilgisi">
        <span id="hud-zone-name">MID</span>
        <span class="top-sep">|</span>
        <span id="hud-timer">1:55</span>
      </div>

      <div id="cs-crosshair" aria-hidden="true">
        <span class="ch-line ch-top"></span>
        <span class="ch-line ch-bottom"></span>
        <span class="ch-line ch-left"></span>
        <span class="ch-line ch-right"></span>
      </div>

      <div id="hit-feedback" aria-live="polite"></div>

      <div id="desktop-hint">Tıkla: Bakış Kilidi · Sol Tık: Ateş · R: Şarjör · 1-2: Silah · WASD · Space: Zıpla</div>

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
          <span class="ammo-slash">/</span>
          <span id="weapon-ammo-reserve">90</span>
          <div class="reload-track"><div id="reload-bar"></div></div>
        </div>
      </div>

      <div id="touch-weapon-buttons">
        <button id="btn-switch" type="button" class="touch-btn touch-btn-sm">1 / 2</button>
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

    this.elements = {
      joystickZone: this.requireElement('touch-joystick-zone'),
      joystickKnob: this.requireElement('touch-joystick-knob'),
      lookZone: this.requireElement('touch-look-zone'),
      jumpButton: this.requireElement('btn-jump'),
      crouchButton: this.requireElement('btn-crouch'),
      fireButton: this.requireElement('btn-fire'),
      reloadButton: this.requireElement('btn-reload'),
      switchWeaponButton: this.requireElement('btn-switch'),
    };

    this.zoneLabelEl = this.requireElement('hud-zone-name');
    this.timerEl = this.requireElement('hud-timer');
    this.hintEl = this.requireElement('desktop-hint') as HTMLDivElement;
    this.crosshairEl = this.requireElement('cs-crosshair') as HTMLDivElement;
    this.hitFeedbackEl = this.requireElement('hit-feedback') as HTMLDivElement;
    this.weaponNameEl = this.requireElement('weapon-name');
    this.ammoMagEl = this.requireElement('weapon-ammo-mag');
    this.ammoReserveEl = this.requireElement('weapon-ammo-reserve');
    this.reloadBarEl = this.requireElement('reload-bar');
  }

  public setPointerLocked(locked: boolean): void {
    this.hintEl.classList.toggle('hidden', locked);
  }

  public updateWeaponHud(snapshot: WeaponHudSnapshot): void {
    const gapPx = Math.round(5 + snapshot.crosshairSpreadFactor * 18);
    this.crosshairEl.style.setProperty('--ch-gap', `${gapPx}px`);

    this.weaponNameEl.textContent = `[${snapshot.slot}] ${snapshot.shortLabel}`;
    if (snapshot.isReloading) {
      this.ammoMagEl.textContent = '···';
      this.ammoReserveEl.textContent = String(snapshot.reserveAmmo);
    } else {
      this.ammoMagEl.textContent = String(snapshot.ammoInMag);
      this.ammoReserveEl.textContent = String(snapshot.reserveAmmo);
    }
    this.ammoMagEl.classList.toggle('low-ammo', snapshot.ammoInMag <= 5 && !snapshot.isReloading);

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
