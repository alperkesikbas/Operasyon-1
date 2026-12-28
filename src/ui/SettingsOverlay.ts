import { AudioStatusSummary, formatAudioStatusText } from '../audio/AudioManifest';
import {
  GYRO_STATUS_LABELS,
  GyroDiagnostics,
  GyroStatus,
} from '../input/GyroController';
import {
  AudioSourceMode,
  CROSSHAIR_COLOR_PRESETS,
  EffectDensityId,
  GameSettings,
  GraphicsPresetId,
  GyroMode,
  SETTINGS_LIMITS,
  SettingsStore,
} from '../settings/settingsStore';

export interface SettingsOverlayOptions {
  store: SettingsStore;
  container?: HTMLElement;
  onOpenChange?: (open: boolean) => void;
  onResume?: () => void;
  onReturnToLobby?: () => void;
  onOpenHudEditor?: () => void;
  onRequestGyroPermission?: () => Promise<GyroStatus> | GyroStatus;
  onTestAudio?: (weapon?: 'ak47' | 'awp') => void;
}

type SettingsTabId = 'crosshair' | 'controls' | 'graphics' | 'audio';

const CLOSE_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
const RESET_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`;
const LOBBY_EXIT_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`;
const HUD_LAYOUT_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><circle cx="17.5" cy="17.5" r="3.5"/></svg>`;
const TEST_AUDIO_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const GEAR_SMALL_SVG = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

/**
 * CS2 tarzı karanlık yarı saydam, mobilde taşmadan kaydırılabilen Ayarlar paneli.
 * Tüm değişiklikler anında SettingsStore'a yazılır ve sahne yeniden yüklenmeden uygulanır.
 */
export class SettingsOverlay {
  private readonly store: SettingsStore;
  private readonly onOpenChange?: (open: boolean) => void;
  private readonly onResume?: () => void;
  private readonly onReturnToLobby?: () => void;
  private readonly onOpenHudEditor?: () => void;
  private readonly onRequestGyroPermission?: () => Promise<GyroStatus> | GyroStatus;
  private readonly onTestAudio?: (weapon?: 'ak47' | 'awp') => void;
  private readonly backdrop: HTMLDivElement;
  private readonly previewCrosshairEl: HTMLElement;
  private readonly gyroStatusBadgeEl: HTMLElement;
  private readonly gyroDiagHintEl: HTMLElement;
  private readonly audioStatusBadgeEl: HTMLElement;
  private readonly lobbyBtnEl: HTMLButtonElement;
  private readonly unsubscribeStore: () => void;
  private readonly onKeyDownBound: (event: KeyboardEvent) => void;

  private activeTab: SettingsTabId = 'crosshair';
  private open = false;
  private disposed = false;

  constructor(options: SettingsOverlayOptions) {
    this.store = options.store;
    this.onOpenChange = options.onOpenChange;
    this.onResume = options.onResume;
    this.onReturnToLobby = options.onReturnToLobby;
    this.onOpenHudEditor = options.onOpenHudEditor;
    this.onRequestGyroPermission = options.onRequestGyroPermission;
    this.onTestAudio = options.onTestAudio;

    const container = options.container ?? document.body;
    const L = SETTINGS_LIMITS;

    this.backdrop = document.createElement('div');
    this.backdrop.id = 'settings-backdrop';
    this.backdrop.setAttribute('role', 'dialog');
    this.backdrop.setAttribute('aria-modal', 'true');
    this.backdrop.setAttribute('aria-label', 'Oyun Ayarları');
    this.backdrop.innerHTML = `
      <div id="settings-panel">
        <div class="settings-header">
          <div class="settings-title-wrap">
            <span class="settings-title-icon">${GEAR_SMALL_SVG}</span>
            <h2 class="settings-title">AYARLAR</h2>
            <span class="settings-shortcut-pill">P</span>
          </div>
          <button id="settings-btn-close" type="button" class="settings-close-btn" aria-label="Ayarları kapat">${CLOSE_SVG}</button>
        </div>

        <div class="settings-tabs" role="tablist">
          <button type="button" class="settings-tab active" data-tab="crosshair" role="tab">Nişangâh</button>
          <button type="button" class="settings-tab" data-tab="controls" role="tab">Kontroller</button>
          <button type="button" class="settings-tab" data-tab="graphics" role="tab">Grafik</button>
          <button type="button" class="settings-tab" data-tab="audio" role="tab">Ses</button>
        </div>

        <div class="settings-body">
          <!-- NİŞANGÂH -->
          <section class="settings-section active" data-section="crosshair">
            <div class="ch-preview-stage" aria-label="Canlı nişangâh önizlemesi">
              <div id="settings-ch-preview" class="ch-preview-reticle">
                <span class="ch-line ch-top"></span>
                <span class="ch-line ch-bottom"></span>
                <span class="ch-line ch-left"></span>
                <span class="ch-line ch-right"></span>
                <span class="ch-dot"></span>
              </div>
              <span class="ch-preview-caption">CANLI ÖNİZLEME</span>
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Renk</span></div>
              <div class="settings-swatches">
                ${CROSSHAIR_COLOR_PRESETS.map(
                  (c) =>
                    `<button type="button" class="color-swatch" data-ch-color="${c.hex}" title="${c.label}" style="background:${c.hex}"></button>`,
                ).join('')}
                <input id="set-ch-color" type="color" class="color-picker-input" aria-label="Özel nişangâh rengi" />
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Uzunluk</span><strong id="val-ch-length">9 px</strong></div>
              <input id="set-ch-length" type="range" min="${L.crosshair.length.min}" max="${L.crosshair.length.max}" step="${L.crosshair.length.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Aralık (Gap)</span><strong id="val-ch-gap">4 px</strong></div>
              <input id="set-ch-gap" type="range" min="${L.crosshair.gap.min}" max="${L.crosshair.gap.max}" step="${L.crosshair.gap.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Kalınlık</span><strong id="val-ch-thickness">2 px</strong></div>
              <input id="set-ch-thickness" type="range" min="${L.crosshair.thickness.min}" max="${L.crosshair.thickness.max}" step="${L.crosshair.thickness.step}" />
            </div>

            <div class="settings-toggles-grid">
              <label class="settings-toggle"><input id="set-ch-dot" type="checkbox" /><span>Merkez Nokta</span></label>
              <label class="settings-toggle"><input id="set-ch-outline" type="checkbox" /><span>Dış Kontur</span></label>
              <label class="settings-toggle"><input id="set-ch-dynamic" type="checkbox" /><span>Dinamik Nişangâh</span></label>
            </div>
          </section>

          <!-- KONTROLLER -->
          <section class="settings-section" data-section="controls">
            <div class="settings-row">
              <div class="settings-label"><span>Fare Hassasiyeti</span><strong id="val-ctrl-mouse">1.00x</strong></div>
              <input id="set-ctrl-mouse" type="range" min="${L.controls.mouseSensitivity.min}" max="${L.controls.mouseSensitivity.max}" step="${L.controls.mouseSensitivity.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>AWP Dürbün Çarpanı</span><strong id="val-ctrl-scope">1.00x</strong></div>
              <input id="set-ctrl-scope" type="range" min="${L.controls.scopeSensitivityMultiplier.min}" max="${L.controls.scopeSensitivityMultiplier.max}" step="${L.controls.scopeSensitivityMultiplier.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Dokunmatik Hassasiyet</span><strong id="val-ctrl-touch">1.00x</strong></div>
              <input id="set-ctrl-touch" type="range" min="${L.controls.touchSensitivity.min}" max="${L.controls.touchSensitivity.max}" step="${L.controls.touchSensitivity.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Görüş Açısı (FOV)</span><strong id="val-ctrl-fov">60°</strong></div>
              <input id="set-ctrl-fov" type="range" min="${L.controls.fovDegrees.min}" max="${L.controls.fovDegrees.max}" step="${L.controls.fovDegrees.step}" />
            </div>

            <div class="settings-toggles-grid">
              <label class="settings-toggle"><input id="set-ctrl-inverty" type="checkbox" /><span>Y Eksenini Ters Çevir (Invert Y)</span></label>
            </div>

            <button id="settings-btn-hud-layout" type="button" class="settings-action-card">
              ${HUD_LAYOUT_SVG}
              <span>Buton Düzenini Özelleştir</span>
            </button>

            <div class="settings-subsection">
              <div class="settings-subhead">
                <span>JİROSKOP (MOBİL NİŞAN)</span>
                <span id="gyro-status-badge" class="gyro-status-badge status-off">Kapalı</span>
              </div>

              <div class="settings-row">
                <div class="settings-label"><span>Jiroskop Modu</span></div>
                <div class="settings-seg-group">
                  <button type="button" class="seg-btn" data-gyro-mode="off">Kapalı</button>
                  <button type="button" class="seg-btn" data-gyro-mode="always">Her Zaman</button>
                  <button type="button" class="seg-btn" data-gyro-mode="scope_only">Sadece Dürbün</button>
                </div>
              </div>

              <div class="settings-row">
                <div class="settings-label"><span>Jiroskop Hassasiyeti</span><strong id="val-gyro-sens">1.00x</strong></div>
                <input id="set-gyro-sens" type="range" min="${L.gyro.sensitivity.min}" max="${L.gyro.sensitivity.max}" step="${L.gyro.sensitivity.step}" />
              </div>

              <div class="settings-row">
                <div class="settings-label"><span>Dürbün (ADS) Jiroskop Çarpanı</span><strong id="val-gyro-ads">0.65x</strong></div>
                <input id="set-gyro-ads" type="range" min="${L.gyro.adsMultiplier.min}" max="${L.gyro.adsMultiplier.max}" step="${L.gyro.adsMultiplier.step}" />
              </div>

              <div class="settings-toggles-inline">
                <label class="settings-toggle"><input id="set-gyro-invx" type="checkbox" /><span>X Ters</span></label>
                <label class="settings-toggle"><input id="set-gyro-invy" type="checkbox" /><span>Y Ters</span></label>
              </div>

              <button id="settings-btn-gyro-activate" type="button" class="settings-action-card">
                <span>Jiroskopu Aktifleştir / İzin Ver</span>
              </button>
              <p id="gyro-diag-hint" class="settings-diag-hint">Jiroskop kapalı.</p>
            </div>
          </section>

          <!-- GRAFİK -->
          <section class="settings-section" data-section="graphics">
            <div class="settings-row">
              <div class="settings-label"><span>Kalite Ön Ayarı</span></div>
              <div class="settings-seg-group">
                <button type="button" class="seg-btn" data-gfx-preset="mobile">Mobil</button>
                <button type="button" class="seg-btn" data-gfx-preset="medium">Orta</button>
                <button type="button" class="seg-btn" data-gfx-preset="high">Yüksek</button>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Çözünürlük Ölçeği (DPR)</span><strong id="val-gfx-res">2.00x</strong></div>
              <input id="set-gfx-res" type="range" min="${L.graphics.resolutionScale.min}" max="${L.graphics.resolutionScale.max}" step="${L.graphics.resolutionScale.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Mermi İzi / Kovan / Parçacık</span></div>
              <div class="settings-seg-group">
                <button type="button" class="seg-btn" data-gfx-density="low">Düşük</button>
                <button type="button" class="seg-btn" data-gfx-density="medium">Orta</button>
                <button type="button" class="seg-btn" data-gfx-density="high">Yüksek</button>
              </div>
            </div>

            <div class="settings-toggles-grid">
              <label class="settings-toggle"><input id="set-gfx-shadows" type="checkbox" /><span>Güneş Gölgeleri</span></label>
              <label class="settings-toggle"><input id="set-gfx-post" type="checkbox" /><span>Post-Processing (Bloom/FXAA)</span></label>
              <label class="settings-toggle"><input id="set-gfx-sharpen" type="checkbox" /><span>Keskinleştirme (Sharpen)</span></label>
              <label class="settings-toggle"><input id="set-gfx-fps" type="checkbox" /><span>FPS Göstergesi</span></label>
            </div>
          </section>

          <!-- SES -->
          <section class="settings-section" data-section="audio">
            <div class="settings-toggles-grid">
              <label class="settings-toggle"><input id="set-audio-muted" type="checkbox" /><span>Tüm Sesleri Kapat (Sessiz)</span></label>
              <label class="settings-toggle"><input id="set-audio-lobby-music" type="checkbox" /><span>Lobi Müziği</span></label>
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Ana Ses (Master)</span><strong id="val-audio-master">80%</strong></div>
              <input id="set-audio-master" type="range" min="${L.audio.masterVolume.min}" max="${L.audio.masterVolume.max}" step="${L.audio.masterVolume.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Silah &amp; Efektler (SFX)</span><strong id="val-audio-sfx">100%</strong></div>
              <input id="set-audio-sfx" type="range" min="${L.audio.sfxVolume.min}" max="${L.audio.sfxVolume.max}" step="${L.audio.sfxVolume.step}" />
            </div>

            <div class="settings-row">
              <div class="settings-label"><span>Hareket &amp; Çevre</span><strong id="val-audio-move">85%</strong></div>
              <input id="set-audio-move" type="range" min="${L.audio.movementVolume.min}" max="${L.audio.movementVolume.max}" step="${L.audio.movementVolume.step}" />
            </div>

            <div class="settings-subsection">
              <div class="settings-subhead">
                <span>HİBRİT SES MOTORU</span>
                <span id="audio-status-badge" class="audio-status-badge">0 gerçek kayıt · 16 sentez</span>
              </div>

              <div class="settings-row">
                <div class="settings-label"><span>Ses Kaynağı</span></div>
                <div class="settings-seg-group">
                  <button type="button" class="seg-btn" data-audio-source="auto">Otomatik</button>
                  <button type="button" class="seg-btn" data-audio-source="real">Gerçek Kayıt</button>
                  <button type="button" class="seg-btn" data-audio-source="synth">Sentez</button>
                </div>
              </div>

              <div class="settings-toggles-inline">
                <button id="settings-btn-test-ak" type="button" class="settings-action-card">
                  ${TEST_AUDIO_SVG}
                  <span>Test: AK-47M</span>
                </button>
                <button id="settings-btn-test-awp" type="button" class="settings-action-card">
                  ${TEST_AUDIO_SVG}
                  <span>Test: AWP</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        <div class="settings-footer">
          <div class="settings-footer-left">
            <button id="settings-btn-reset" type="button" class="settings-btn-secondary">${RESET_SVG}<span>Varsayılana Sıfırla</span></button>
            <button id="settings-btn-lobby" type="button" class="settings-btn-danger hidden">${LOBBY_EXIT_SVG}<span>Lobiye Dön</span></button>
          </div>
          <button id="settings-btn-resume" type="button" class="settings-btn-primary">Devam Et</button>
        </div>
      </div>
    `;

    container.appendChild(this.backdrop);
    this.previewCrosshairEl = this.requireElement('settings-ch-preview');
    this.gyroStatusBadgeEl = this.requireElement('gyro-status-badge');
    this.gyroDiagHintEl = this.requireElement('gyro-diag-hint');
    this.audioStatusBadgeEl = this.requireElement('audio-status-badge');
    this.lobbyBtnEl = this.requireElement('settings-btn-lobby') as HTMLButtonElement;

    this.bindEvents();
    this.syncFromSettings(this.store.get());
    this.unsubscribeStore = this.store.subscribe((next) => {
      this.syncFromSettings(next);
    });

    // Esc ile çakışmayan P kısayolu ile Ayarlar panelini aç/kapat
    this.onKeyDownBound = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      if (event.code === 'KeyP') {
        event.preventDefault();
        this.toggle();
      }
    };
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  public setInMatch(inMatch: boolean): void {
    this.lobbyBtnEl.classList.toggle('hidden', !inMatch);
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(nextOpen: boolean): void {
    if (this.disposed || this.open === nextOpen) {
      return;
    }
    this.open = nextOpen;
    this.backdrop.classList.toggle('visible', nextOpen);
    if (nextOpen) {
      this.syncFromSettings(this.store.get());
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        try {
          document.exitPointerLock();
        } catch {
          // Pointer lock zaten serbest olabilir
        }
      }
    }
    this.onOpenChange?.(nextOpen);
  }

  public toggle(): void {
    this.setOpen(!this.open);
  }

  public setGyroStatus(status: GyroStatus): void {
    this.gyroStatusBadgeEl.textContent = GYRO_STATUS_LABELS[status];
    this.gyroStatusBadgeEl.className = `gyro-status-badge status-${status}`;
  }

  public setGyroDiagnostics(diag: GyroDiagnostics): void {
    this.setGyroStatus(diag.status);
    if (diag.status === 'active') {
      if (diag.receivingData) {
        const sourceLabel =
          diag.source === 'devicemotion'
            ? 'DeviceMotion'
            : diag.source === 'gyroscope_api'
              ? 'Gyroscope API'
              : 'DeviceOrientation (3B)';
        this.gyroDiagHintEl.textContent = `Sensör akışı doğrulanıyor: ${sourceLabel} aktif.`;
      } else {
        this.gyroDiagHintEl.textContent =
          'Aktif — sensör akışını görmek için telefonu hafifçe hareket ettirin.';
      }
      return;
    }
    if (diag.status === 'https_required') {
      this.gyroDiagHintEl.textContent =
        'Yerel ağ http:// bağlantısında tarayıcı jiroskopu engeller; HTTPS adresinden açın.';
      return;
    }
    if (diag.status === 'needs_permission') {
      this.gyroDiagHintEl.textContent =
        'Sensör izni gerekiyor — yukarıdaki "Jiroskopu Aktifleştir / İzin Ver" butonuna dokunun.';
      return;
    }
    if (diag.status === 'unsupported') {
      this.gyroDiagHintEl.textContent =
        'Bu cihazda veya tarayıcıda jiroskop sensörü algılanamadı.';
      return;
    }
    this.gyroDiagHintEl.textContent =
      'Jiroskop kapalı. Kullanmak için Her Zaman veya Sadece Dürbün seçin.';
  }

  public setAudioStatus(summary: AudioStatusSummary): void {
    this.audioStatusBadgeEl.textContent = formatAudioStatusText(summary);
    this.audioStatusBadgeEl.className =
      summary.realCount > 0 ? 'audio-status-badge has-real' : 'audio-status-badge synth-only';
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDownBound);
    this.unsubscribeStore();
    this.backdrop.remove();
  }

  private bindEvents(): void {
    // Arka plan tıklaması ile kapat
    this.backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === this.backdrop) {
        e.stopPropagation();
        this.setOpen(false);
        this.onResume?.();
      }
    });

    this.requireElement('settings-btn-close').addEventListener('click', () => {
      this.setOpen(false);
      this.onResume?.();
    });

    this.requireElement('settings-btn-resume').addEventListener('click', () => {
      this.setOpen(false);
      this.onResume?.();
    });

    this.requireElement('settings-btn-reset').addEventListener('click', () => {
      this.store.reset();
    });

    this.lobbyBtnEl.addEventListener('click', () => {
      this.setOpen(false);
      this.onReturnToLobby?.();
    });

    this.requireElement('settings-btn-hud-layout').addEventListener('click', () => {
      this.setOpen(false);
      this.onOpenHudEditor?.();
    });

    // Sekme geçişleri
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as SettingsTabId | undefined;
        if (tab) {
          this.selectTab(tab);
        }
      });
    });

    // Nişangâh renk butonları ve özel renk seçici
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-ch-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.chColor;
        if (hex) {
          this.store.update({ crosshair: { color: hex } });
        }
      });
    });
    this.requireInput('set-ch-color').addEventListener('input', (e) => {
      this.store.update({ crosshair: { color: (e.target as HTMLInputElement).value } });
    });

    // Nişangâh kaydırıcıları ve anahtarları
    this.bindRange('set-ch-length', (v) => this.store.update({ crosshair: { length: v } }));
    this.bindRange('set-ch-gap', (v) => this.store.update({ crosshair: { gap: v } }));
    this.bindRange('set-ch-thickness', (v) => this.store.update({ crosshair: { thickness: v } }));
    this.bindCheckbox('set-ch-dot', (v) => this.store.update({ crosshair: { centerDot: v } }));
    this.bindCheckbox('set-ch-outline', (v) => this.store.update({ crosshair: { outline: v } }));
    this.bindCheckbox('set-ch-dynamic', (v) => this.store.update({ crosshair: { dynamic: v } }));

    // Kontrol ayarları
    this.bindRange('set-ctrl-mouse', (v) => this.store.update({ controls: { mouseSensitivity: v } }));
    this.bindRange('set-ctrl-scope', (v) =>
      this.store.update({ controls: { scopeSensitivityMultiplier: v } }),
    );
    this.bindRange('set-ctrl-touch', (v) => this.store.update({ controls: { touchSensitivity: v } }));
    this.bindRange('set-ctrl-fov', (v) => this.store.update({ controls: { fovDegrees: v } }));
    this.bindCheckbox('set-ctrl-inverty', (v) => this.store.update({ controls: { invertY: v } }));

    // Jiroskop ayarları
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-gyro-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.gyroMode as GyroMode | undefined;
        if (mode) {
          this.store.update({ gyro: { mode } });
          if (mode !== 'off') {
            this.triggerGyroPermissionRequest();
          }
        }
      });
    });
    this.bindRange('set-gyro-sens', (v) => this.store.update({ gyro: { sensitivity: v } }));
    this.bindRange('set-gyro-ads', (v) => this.store.update({ gyro: { adsMultiplier: v } }));
    this.bindCheckbox('set-gyro-invx', (v) => this.store.update({ gyro: { invertX: v } }));
    this.bindCheckbox('set-gyro-invy', (v) => this.store.update({ gyro: { invertY: v } }));

    this.requireElement('settings-btn-gyro-activate').addEventListener('click', () => {
      if (this.store.get().gyro.mode === 'off') {
        this.store.update({ gyro: { mode: 'always' } });
      }
      this.triggerGyroPermissionRequest();
    });

    // Grafik ön ayarları ve tekil ayarlar
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-gfx-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.gfxPreset as GraphicsPresetId | undefined;
        if (preset) {
          this.store.applyGraphicsPreset(preset);
        }
      });
    });
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-gfx-density]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const density = btn.dataset.gfxDensity as EffectDensityId | undefined;
        if (density) {
          this.store.update({ graphics: { effectDensity: density } });
        }
      });
    });
    this.bindRange('set-gfx-res', (v) => this.store.update({ graphics: { resolutionScale: v } }));
    this.bindCheckbox('set-gfx-shadows', (v) =>
      this.store.update({ graphics: { shadowsEnabled: v } }),
    );
    this.bindCheckbox('set-gfx-post', (v) =>
      this.store.update({ graphics: { postProcessingEnabled: v } }),
    );
    this.bindCheckbox('set-gfx-sharpen', (v) =>
      this.store.update({ graphics: { sharpenEnabled: v } }),
    );
    this.bindCheckbox('set-gfx-fps', (v) => this.store.update({ graphics: { showFps: v } }));

    // Ses ayarları
    this.bindCheckbox('set-audio-muted', (v) => this.store.update({ audio: { muted: v } }));
    this.bindCheckbox('set-audio-lobby-music', (v) =>
      this.store.update({ audio: { lobbyMusicEnabled: v } }),
    );
    this.bindRange('set-audio-master', (v) => this.store.update({ audio: { masterVolume: v } }));
    this.bindRange('set-audio-sfx', (v) => this.store.update({ audio: { sfxVolume: v } }));
    this.bindRange('set-audio-move', (v) => this.store.update({ audio: { movementVolume: v } }));
    this.backdrop.querySelectorAll<HTMLButtonElement>('[data-audio-source]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sourceMode = btn.dataset.audioSource as AudioSourceMode | undefined;
        if (sourceMode) {
          this.store.update({ audio: { sourceMode } });
        }
      });
    });
    this.requireElement('settings-btn-test-ak').addEventListener('click', () => {
      this.onTestAudio?.('ak47');
    });
    this.requireElement('settings-btn-test-awp').addEventListener('click', () => {
      this.onTestAudio?.('awp');
    });
  }

  private triggerGyroPermissionRequest(): void {
    const res = this.onRequestGyroPermission?.();
    if (res && typeof (res as Promise<GyroStatus>).then === 'function') {
      (res as Promise<GyroStatus>).then((status) => this.setGyroStatus(status)).catch(() => {});
    } else if (typeof res === 'string') {
      this.setGyroStatus(res);
    }
  }

  private selectTab(tab: SettingsTabId): void {
    this.activeTab = tab;
    this.backdrop.querySelectorAll<HTMLElement>('[data-tab]').forEach((el) => {
      el.classList.toggle('active', el.dataset.tab === this.activeTab);
    });
    this.backdrop.querySelectorAll<HTMLElement>('[data-section]').forEach((el) => {
      el.classList.toggle('active', el.dataset.section === this.activeTab);
    });
  }

  private syncFromSettings(s: Readonly<GameSettings>): void {
    // 1) Nişangâh + canlı önizleme
    this.requireInput('set-ch-color').value = s.crosshair.color;
    this.backdrop.querySelectorAll<HTMLElement>('[data-ch-color]').forEach((el) => {
      el.classList.toggle('active', el.dataset.chColor === s.crosshair.color);
    });
    this.setRangeValue('set-ch-length', 'val-ch-length', s.crosshair.length, `${s.crosshair.length} px`);
    this.setRangeValue('set-ch-gap', 'val-ch-gap', s.crosshair.gap, `${s.crosshair.gap} px`);
    this.setRangeValue(
      'set-ch-thickness',
      'val-ch-thickness',
      s.crosshair.thickness,
      `${s.crosshair.thickness} px`,
    );
    this.requireInput('set-ch-dot').checked = s.crosshair.centerDot;
    this.requireInput('set-ch-outline').checked = s.crosshair.outline;
    this.requireInput('set-ch-dynamic').checked = s.crosshair.dynamic;

    this.previewCrosshairEl.style.setProperty('--ch-color', s.crosshair.color);
    this.previewCrosshairEl.style.setProperty('--ch-length', `${s.crosshair.length}px`);
    this.previewCrosshairEl.style.setProperty('--ch-thickness', `${s.crosshair.thickness}px`);
    this.previewCrosshairEl.style.setProperty('--ch-gap', `${s.crosshair.gap}px`);
    this.previewCrosshairEl.classList.toggle('has-dot', s.crosshair.centerDot);
    this.previewCrosshairEl.classList.toggle('has-outline', s.crosshair.outline);

    // 2) Kontroller
    this.setRangeValue(
      'set-ctrl-mouse',
      'val-ctrl-mouse',
      s.controls.mouseSensitivity,
      `${s.controls.mouseSensitivity.toFixed(2)}x`,
    );
    this.setRangeValue(
      'set-ctrl-scope',
      'val-ctrl-scope',
      s.controls.scopeSensitivityMultiplier,
      `${s.controls.scopeSensitivityMultiplier.toFixed(2)}x`,
    );
    this.setRangeValue(
      'set-ctrl-touch',
      'val-ctrl-touch',
      s.controls.touchSensitivity,
      `${s.controls.touchSensitivity.toFixed(2)}x`,
    );
    this.setRangeValue('set-ctrl-fov', 'val-ctrl-fov', s.controls.fovDegrees, `${s.controls.fovDegrees}°`);
    this.requireInput('set-ctrl-inverty').checked = s.controls.invertY;

    // 2b) Jiroskop
    this.backdrop.querySelectorAll<HTMLElement>('[data-gyro-mode]').forEach((el) => {
      el.classList.toggle('active', el.dataset.gyroMode === s.gyro.mode);
    });
    this.setRangeValue(
      'set-gyro-sens',
      'val-gyro-sens',
      s.gyro.sensitivity,
      `${s.gyro.sensitivity.toFixed(2)}x`,
    );
    this.setRangeValue(
      'set-gyro-ads',
      'val-gyro-ads',
      s.gyro.adsMultiplier,
      `${s.gyro.adsMultiplier.toFixed(2)}x`,
    );
    this.requireInput('set-gyro-invx').checked = s.gyro.invertX;
    this.requireInput('set-gyro-invy').checked = s.gyro.invertY;

    // 3) Grafik
    this.backdrop.querySelectorAll<HTMLElement>('[data-gfx-preset]').forEach((el) => {
      el.classList.toggle('active', el.dataset.gfxPreset === s.graphics.preset);
    });
    this.backdrop.querySelectorAll<HTMLElement>('[data-gfx-density]').forEach((el) => {
      el.classList.toggle('active', el.dataset.gfxDensity === s.graphics.effectDensity);
    });
    this.setRangeValue(
      'set-gfx-res',
      'val-gfx-res',
      s.graphics.resolutionScale,
      `${s.graphics.resolutionScale.toFixed(2)}x`,
    );
    this.requireInput('set-gfx-shadows').checked = s.graphics.shadowsEnabled;
    this.requireInput('set-gfx-post').checked = s.graphics.postProcessingEnabled;
    this.requireInput('set-gfx-sharpen').checked = s.graphics.sharpenEnabled;
    this.requireInput('set-gfx-fps').checked = s.graphics.showFps;

    // 4) Ses
    this.requireInput('set-audio-muted').checked = s.audio.muted;
    this.requireInput('set-audio-lobby-music').checked = s.audio.lobbyMusicEnabled;
    this.backdrop.querySelectorAll<HTMLElement>('[data-audio-source]').forEach((el) => {
      el.classList.toggle('active', el.dataset.audioSource === s.audio.sourceMode);
    });
    this.setRangeValue(
      'set-audio-master',
      'val-audio-master',
      s.audio.masterVolume,
      `${Math.round(s.audio.masterVolume * 100)}%`,
    );
    this.setRangeValue(
      'set-audio-sfx',
      'val-audio-sfx',
      s.audio.sfxVolume,
      `${Math.round(s.audio.sfxVolume * 100)}%`,
    );
    this.setRangeValue(
      'set-audio-move',
      'val-audio-move',
      s.audio.movementVolume,
      `${Math.round(s.audio.movementVolume * 100)}%`,
    );
  }

  private bindRange(id: string, onChange: (value: number) => void): void {
    const el = this.requireInput(id);
    el.addEventListener('input', () => {
      const parsed = Number.parseFloat(el.value);
      if (Number.isFinite(parsed)) {
        onChange(parsed);
      }
    });
  }

  private bindCheckbox(id: string, onChange: (checked: boolean) => void): void {
    const el = this.requireInput(id);
    el.addEventListener('change', () => {
      onChange(el.checked);
    });
  }

  private setRangeValue(inputId: string, labelId: string, value: number, formatted: string): void {
    this.requireInput(inputId).value = String(value);
    this.requireElement(labelId).textContent = formatted;
  }

  private requireElement(id: string): HTMLElement {
    const el = this.backdrop.querySelector(`#${id}`);
    if (!(el instanceof HTMLElement)) {
      throw new Error(`Ayar öğesi bulunamadı: #${id}`);
    }
    return el;
  }

  private requireInput(id: string): HTMLInputElement {
    const el = this.requireElement(id);
    if (!(el instanceof HTMLInputElement)) {
      throw new Error(`Ayar girdisi HTMLInputElement değil: #${id}`);
    }
    return el;
  }
}
