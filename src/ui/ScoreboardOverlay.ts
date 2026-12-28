import { ScoreboardEntry, ScoreboardState, TeamId } from '../match/ScoreboardState';

export interface ScoreboardOverlayOptions {
  state: ScoreboardState;
  container?: HTMLElement;
  /** Yalnızca oynanış modunda (lobide değilken) Tab kısayoluna izin verir */
  canOpenWithTab?: () => boolean;
}

const CLOSE_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Oyun içi CS tarzı Skor Tablosu paneli:
 * - PC'de Tab tuşuna basılı tutularak (veya HUD butonuna tıklayarak) açılır.
 * - Oyuncu adı, Öldürme (K), Ölüm (D) ve Skor sütunlarını temiz biçimde gösterir.
 * - İleride 5v5 takımlar ve botlar eklendiğinde Bravo takım bölümü otomatik görünür.
 */
export class ScoreboardOverlay {
  private readonly state: ScoreboardState;
  private readonly canOpenWithTab: () => boolean;
  private readonly root: HTMLDivElement;
  private readonly mapNameEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly closeBtnEl: HTMLButtonElement;
  private readonly unsubscribeState: () => void;

  private readonly onKeyDownBound: (event: KeyboardEvent) => void;
  private readonly onKeyUpBound: (event: KeyboardEvent) => void;
  private readonly onWindowBlurBound: () => void;

  private pinnedOpen = false;
  private tabHeld = false;
  private disposed = false;

  constructor(options: ScoreboardOverlayOptions) {
    this.state = options.state;
    this.canOpenWithTab = options.canOpenWithTab ?? (() => true);
    const container = options.container ?? document.body;

    this.root = document.createElement('div');
    this.root.id = 'scoreboard-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Skor Tablosu');
    this.root.innerHTML = `
      <div class="scoreboard-card">
        <div class="scoreboard-header">
          <div class="scoreboard-title-wrap">
            <span class="scoreboard-title">SKOR TABLOSU</span>
            <span class="scoreboard-sep">·</span>
            <span id="scoreboard-map-name" class="scoreboard-map">Kumkale</span>
          </div>
          <div class="scoreboard-header-right">
            <span class="scoreboard-key-hint">TAB</span>
            <button id="scoreboard-btn-close" type="button" class="scoreboard-close-btn" aria-label="Skor tablosunu kapat">${CLOSE_SVG}</button>
          </div>
        </div>
        <div id="scoreboard-body" class="scoreboard-body"></div>
      </div>
    `;
    container.appendChild(this.root);

    this.mapNameEl = this.requireElement('scoreboard-map-name');
    this.bodyEl = this.requireElement('scoreboard-body');
    this.closeBtnEl = this.requireElement('scoreboard-btn-close') as HTMLButtonElement;

    this.closeBtnEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });

    this.root.addEventListener('click', (event) => {
      if (event.target === this.root && this.pinnedOpen) {
        this.close();
      }
    });

    this.onKeyDownBound = (event: KeyboardEvent) => {
      if (event.code === 'Tab' && this.canOpenWithTab()) {
        event.preventDefault();
        if (!this.tabHeld) {
          this.tabHeld = true;
          this.syncVisibility();
        }
      } else if (event.code === 'Escape' && this.isVisible()) {
        this.close();
      }
    };

    this.onKeyUpBound = (event: KeyboardEvent) => {
      if (event.code === 'Tab' && this.tabHeld) {
        this.tabHeld = false;
        this.syncVisibility();
      }
    };

    this.onWindowBlurBound = () => {
      if (this.tabHeld) {
        this.tabHeld = false;
        this.syncVisibility();
      }
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onWindowBlurBound);

    this.unsubscribeState = this.state.subscribe(() => {
      this.render();
    });
    this.render();
  }

  public isVisible(): boolean {
    return this.pinnedOpen || this.tabHeld;
  }

  public toggle(): void {
    if (this.disposed) {
      return;
    }
    this.pinnedOpen = !this.pinnedOpen;
    this.syncVisibility();
  }

  public close(): void {
    if (this.disposed) {
      return;
    }
    this.pinnedOpen = false;
    this.tabHeld = false;
    this.syncVisibility();
  }

  public render(): void {
    if (this.disposed) {
      return;
    }
    this.mapNameEl.textContent = this.state.getMapName();

    const alphaEntries = this.state.getTeamEntries('alpha');
    const bravoEntries = this.state.getTeamEntries('bravo');
    const sections: string[] = [this.renderTeamTable('alpha', alphaEntries)];
    if (bravoEntries.length > 0) {
      sections.push(this.renderTeamTable('bravo', bravoEntries));
    }
    this.bodyEl.innerHTML = sections.join('');
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.unsubscribeState();
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    this.root.remove();
  }

  private syncVisibility(): void {
    const visible = this.isVisible();
    this.root.classList.toggle('visible', visible);
    this.root.classList.toggle('interactive', this.pinnedOpen);
    if (visible) {
      this.render();
    }
  }

  private renderTeamTable(team: TeamId, entries: readonly ScoreboardEntry[]): string {
    const teamClass = team === 'alpha' ? 'team-alpha' : 'team-bravo';
    const label = this.state.getTeamLabel(team);
    const teamScore = this.state.getTeamScore(team);
    const metaText =
      teamScore !== null ? `Skor ${teamScore} · ${entries.length} Oyuncu` : `${entries.length} Oyuncu`;

    const rows = entries
      .map((entry) => {
        const classes = ['sb-row'];
        if (entry.isLocalPlayer) {
          classes.push('is-local');
        }
        if (!entry.alive) {
          classes.push('is-dead');
        }
        const botBadge = entry.isBot ? '<span class="sb-bot-tag">BOT</span>' : '';
        const deadBadge = !entry.alive ? '<span class="sb-dead-tag">✕</span>' : '';
        return `
          <tr class="${classes.join(' ')}">
            <td class="sb-col-name">${deadBadge}${escapeHtml(entry.name)}${botBadge}</td>
            <td class="sb-col-num">${entry.kills}</td>
            <td class="sb-col-num">${entry.deaths}</td>
            <td class="sb-col-score">${entry.score}</td>
          </tr>
        `;
      })
      .join('');

    return `
      <div class="sb-team-block ${teamClass}">
        <div class="sb-team-head">
          <span>${escapeHtml(label)}</span>
          <span class="sb-team-count">${metaText}</span>
        </div>
        <table class="sb-table">
          <thead>
            <tr>
              <th class="sb-col-name">Oyuncu</th>
              <th class="sb-col-num">Öldürme (K)</th>
              <th class="sb-col-num">Ölüm (D)</th>
              <th class="sb-col-score">Skor</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
  }

  private requireElement(id: string): HTMLElement {
    const el = this.root.querySelector(`#${id}`);
    if (!(el instanceof HTMLElement)) {
      throw new Error(`Skor tablosu öğesi bulunamadı: #${id}`);
    }
    return el;
  }
}
