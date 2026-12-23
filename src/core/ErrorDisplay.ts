/**
 * Başlatma veya WebGL hatalarını kullanıcıya anlaşılır Türkçe ile ekranda gösterir.
 */
export class ErrorDisplay {
  private readonly overlay: HTMLElement | null;
  private readonly titleEl: HTMLElement | null;
  private readonly messageEl: HTMLElement | null;
  private readonly detailEl: HTMLElement | null;

  constructor(doc: Document = document) {
    this.overlay = doc.getElementById('error-overlay');
    this.titleEl = doc.getElementById('error-title');
    this.messageEl = doc.getElementById('error-message');
    this.detailEl = doc.getElementById('error-detail');
  }

  public show(title: string, message: string, detail?: string): void {
    if (this.titleEl) {
      this.titleEl.textContent = title;
    }
    if (this.messageEl) {
      this.messageEl.textContent = message;
    }
    if (this.detailEl) {
      this.detailEl.textContent = detail ?? '';
      this.detailEl.style.display = detail ? 'block' : 'none';
    }
    if (this.overlay) {
      this.overlay.classList.add('visible');
    }
  }

  public hide(): void {
    if (this.overlay) {
      this.overlay.classList.remove('visible');
    }
  }
}
