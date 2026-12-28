export interface MatchEndSummary {
  readonly playerWon: boolean;
  readonly scoreT: number;
  readonly scoreCT: number;
  readonly kills: number;
  readonly deaths: number;
  readonly score: number;
  readonly mapName: string;
}

export interface MatchEndOverlayOptions {
  container?: HTMLElement;
  onPlayAgain: () => void;
  onReturnToLobby: () => void;
}

/**
 * CS2 MR12 Maç Sonu Ekranı:
 * - 13 round'a ulaşıldığında Zafer / Yenilgi, T : CT skoru, toplam K/D ve
 *   "Tekrar Oyna" / "Lobiye Dön" butonlarını gösterir.
 */
export class MatchEndOverlay {
  private readonly root: HTMLDivElement;
  private readonly titleEl: HTMLElement;
  private readonly scoreEl: HTMLElement;
  private readonly mapEl: HTMLElement;
  private readonly kdEl: HTMLElement;
  private readonly scorePointsEl: HTMLElement;
  private readonly playAgainBtn: HTMLButtonElement;
  private readonly lobbyBtn: HTMLButtonElement;

  private visible = false;
  private disposed = false;

  constructor(options: MatchEndOverlayOptions) {
    const container = options.container ?? document.body;

    this.root = document.createElement('div');
    this.root.id = 'match-end-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Maç Sonucu');
    this.root.innerHTML = `
      <div class="match-end-card">
        <span id="match-end-map" class="match-end-map">KUMKALE · MR12</span>
        <h2 id="match-end-title" class="match-end-title">ZAFER</h2>
        <div id="match-end-score" class="match-end-score">
          <span class="me-t">T 13</span>
          <span class="me-sep">:</span>
          <span class="me-ct">CT 0</span>
        </div>
        <div class="match-end-stats">
          <div class="me-stat">
            <span class="me-stat-label">K / D</span>
            <strong id="match-end-kd" class="me-stat-val">0 / 0</strong>
          </div>
          <div class="me-stat">
            <span class="me-stat-label">SKOR</span>
            <strong id="match-end-points" class="me-stat-val">0</strong>
          </div>
        </div>
        <div class="match-end-actions">
          <button id="match-end-btn-replay" type="button" class="match-end-btn primary">Tekrar Oyna</button>
          <button id="match-end-btn-lobby" type="button" class="match-end-btn secondary">Lobiye Dön</button>
        </div>
      </div>
    `;
    container.appendChild(this.root);

    this.titleEl = this.requireElement('match-end-title');
    this.scoreEl = this.requireElement('match-end-score');
    this.mapEl = this.requireElement('match-end-map');
    this.kdEl = this.requireElement('match-end-kd');
    this.scorePointsEl = this.requireElement('match-end-points');
    this.playAgainBtn = this.requireElement('match-end-btn-replay') as HTMLButtonElement;
    this.lobbyBtn = this.requireElement('match-end-btn-lobby') as HTMLButtonElement;

    this.playAgainBtn.addEventListener('click', () => {
      if (!this.disposed) {
        this.hide();
        options.onPlayAgain();
      }
    });

    this.lobbyBtn.addEventListener('click', () => {
      if (!this.disposed) {
        this.hide();
        options.onReturnToLobby();
      }
    });
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public show(summary: MatchEndSummary): void {
    if (this.disposed) {
      return;
    }
    this.visible = true;
    this.mapEl.textContent = `${summary.mapName.toUpperCase()} · MR12`;
    this.titleEl.textContent = summary.playerWon ? 'ZAFER' : 'YENİLGİ';
    this.titleEl.className = summary.playerWon
      ? 'match-end-title victory'
      : 'match-end-title defeat';
    this.scoreEl.innerHTML = `<span class="me-t">T ${summary.scoreT}</span><span class="me-sep">:</span><span class="me-ct">CT ${summary.scoreCT}</span>`;
    this.kdEl.textContent = `${summary.kills} / ${summary.deaths}`;
    this.scorePointsEl.textContent = String(summary.score);
    this.root.classList.add('visible');
  }

  public hide(): void {
    if (this.disposed) {
      return;
    }
    this.visible = false;
    this.root.classList.remove('visible');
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
      throw new Error(`Maç sonu öğesi bulunamadı: #${id}`);
    }
    return el;
  }
}
