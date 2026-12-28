import { DEFAULT_MAP_ID, MAP_CATALOG, MapCatalogEntry, MapId } from '../data/maps.data';

export interface LobbyOverlayOptions {
  container?: HTMLElement;
  initialMapId?: MapId;
  initialMusicEnabled?: boolean;
  onPlay: (mapId: MapId) => void;
  onOpenSettings: () => void;
  onToggleMusic?: () => void;
}

const PLAY_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
const SETTINGS_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
const MAP_PIN_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
const MUSIC_ON_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
const MUSIC_OFF_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`;

/**
 * Koyu taktik açılış Lobisi (Ana Menü).
 * Arka planda 3D sahneyi ve operatörü açık bırakacak şekilde sol tarafa konumlandırılmıştır.
 */
export class LobbyOverlay {
  private readonly root: HTMLDivElement;
  private readonly mapCards = new Map<MapId, HTMLButtonElement>();
  private readonly selectedMapLabelEl: HTMLElement;
  private readonly playBtnEl: HTMLButtonElement;
  private readonly settingsBtnEl: HTMLButtonElement;
  private readonly musicBtnEl: HTMLButtonElement;

  private readonly onPlay: (mapId: MapId) => void;
  private readonly onOpenSettings: () => void;
  private readonly onToggleMusic?: () => void;

  private selectedMapId: MapId;
  private visible = true;
  private disposed = false;

  constructor(options: LobbyOverlayOptions) {
    this.onPlay = options.onPlay;
    this.onOpenSettings = options.onOpenSettings;
    this.onToggleMusic = options.onToggleMusic;
    this.selectedMapId = options.initialMapId ?? DEFAULT_MAP_ID;

    const container = options.container ?? document.body;

    this.root = document.createElement('div');
    this.root.id = 'lobby-overlay';
    this.root.className = 'visible';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'Operasyon 1 Ana Menü');
    this.root.innerHTML = `
      <div class="lobby-backdrop-vignette" aria-hidden="true"></div>
      <button id="lobby-btn-music" type="button" class="lobby-music-btn" aria-label="Lobi müziğini aç veya kapat" title="Lobi Müziği">
        ${MUSIC_ON_SVG}
      </button>
      <div class="lobby-shell">
        <div class="lobby-panel">
          <div class="lobby-brand">
            <span class="lobby-kicker">TAKTİKSEL MOBİL FPS</span>
            <h1 class="lobby-title">OPERASYON <span>1</span></h1>
          </div>

          <div class="lobby-section">
            <div class="lobby-section-head">
              <span class="lobby-section-label">${MAP_PIN_SVG} HARİTA SEÇİMİ</span>
              <span id="lobby-selected-map-label" class="lobby-selected-pill">Kumkale</span>
            </div>
            <div class="lobby-map-grid" role="radiogroup" aria-label="Harita seçimi">
              ${MAP_CATALOG.map((entry) => this.renderMapCard(entry)).join('')}
            </div>
          </div>

          <div class="lobby-actions">
            <button id="lobby-btn-play" type="button" class="lobby-play-btn">
              ${PLAY_SVG}
              <span>OYNA</span>
            </button>
            <button id="lobby-btn-settings" type="button" class="lobby-settings-btn">
              ${SETTINGS_SVG}
              <span>Ayarlar</span>
            </button>
          </div>
        </div>

        <div class="lobby-operator-tag" aria-hidden="true">
          <span class="lobby-op-badge">ALFA TİMİ</span>
          <span class="lobby-op-name">OPERATÖR</span>
        </div>
      </div>
    `;

    container.appendChild(this.root);

    this.selectedMapLabelEl = this.requireElement('lobby-selected-map-label');
    this.playBtnEl = this.requireElement('lobby-btn-play') as HTMLButtonElement;
    this.settingsBtnEl = this.requireElement('lobby-btn-settings') as HTMLButtonElement;
    this.musicBtnEl = this.requireElement('lobby-btn-music') as HTMLButtonElement;

    for (const entry of MAP_CATALOG) {
      const card = this.root.querySelector<HTMLButtonElement>(`[data-map-id="${entry.id}"]`);
      if (card) {
        this.mapCards.set(entry.id, card);
        if (entry.available) {
          card.addEventListener('click', () => {
            this.selectMap(entry.id);
          });
        }
      }
    }

    this.playBtnEl.addEventListener('click', () => {
      if (!this.disposed) {
        this.onPlay(this.selectedMapId);
      }
    });

    this.settingsBtnEl.addEventListener('click', () => {
      if (!this.disposed) {
        this.onOpenSettings();
      }
    });

    this.musicBtnEl.addEventListener('click', () => {
      if (!this.disposed) {
        this.onToggleMusic?.();
      }
    });

    this.setMusicEnabled(options.initialMusicEnabled ?? true);
    this.syncSelectionUi();
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicBtnEl.classList.toggle('muted', !enabled);
    this.musicBtnEl.innerHTML = enabled ? MUSIC_ON_SVG : MUSIC_OFF_SVG;
    this.musicBtnEl.setAttribute('aria-pressed', String(enabled));
    this.musicBtnEl.setAttribute(
      'aria-label',
      enabled ? 'Lobi müziği açık — kapatmak için dokun' : 'Lobi müziği kapalı — açmak için dokun',
    );
  }

  public getSelectedMapId(): MapId {
    return this.selectedMapId;
  }

  public selectMap(mapId: MapId): void {
    const entry = MAP_CATALOG.find((m) => m.id === mapId);
    if (!entry || !entry.available) {
      return;
    }
    this.selectedMapId = mapId;
    this.syncSelectionUi();
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean): void {
    if (this.disposed) {
      return;
    }
    this.visible = visible;
    this.root.classList.toggle('visible', visible);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.mapCards.clear();
    this.root.remove();
  }

  private renderMapCard(entry: MapCatalogEntry): string {
    const disabledAttr = entry.available ? '' : 'disabled aria-disabled="true"';
    const stateClass = entry.available ? 'available' : 'locked';
    const badgeClass = entry.available ? 'active-badge' : 'soon-badge';
    return `
      <button
        type="button"
        class="lobby-map-card ${stateClass}"
        data-map-id="${entry.id}"
        role="radio"
        aria-checked="false"
        ${disabledAttr}
      >
        <div class="lobby-map-card-top">
          <span class="lobby-map-name">${entry.name}</span>
          <span class="lobby-map-badge ${badgeClass}">${entry.themeTag}</span>
        </div>
        <span class="lobby-map-sub">${entry.subtitle}</span>
      </button>
    `;
  }

  private syncSelectionUi(): void {
    for (const entry of MAP_CATALOG) {
      const card = this.mapCards.get(entry.id);
      if (!card) {
        continue;
      }
      const selected = entry.id === this.selectedMapId;
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-checked', String(selected));
    }
    const active = MAP_CATALOG.find((m) => m.id === this.selectedMapId);
    this.selectedMapLabelEl.textContent = active?.name ?? 'Kumkale';
  }

  private requireElement(id: string): HTMLElement {
    const el = this.root.querySelector(`#${id}`);
    if (!(el instanceof HTMLElement)) {
      throw new Error(`Lobi öğesi bulunamadı: #${id}`);
    }
    return el;
  }
}
