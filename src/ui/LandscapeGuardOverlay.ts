export interface LandscapeGuardOptions {
  isTouchDevice: boolean;
  container?: HTMLElement;
  onBlockingChange?: (blocking: boolean) => void;
  onLandscapeReady?: () => void;
}

type FullscreenDocElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'landscape-primary' | 'landscape-secondary') => Promise<void>;
};

const ROTATE_PHONE_SVG = `<svg viewBox="0 0 64 64" width="68" height="68" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect class="rotate-phone-body" x="20" y="10" width="24" height="42" rx="4.5"/><circle cx="32" cy="46" r="1.8" fill="currentColor" stroke="none"/><path d="M49 20a18 18 0 0 1 2 21"/><path d="M54 36l-3 5-5-2"/><path d="M15 44a18 18 0 0 1-2-21"/><path d="M10 28l3-5 5 2"/></svg>`;
const FULLSCREEN_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;

type StandaloneNavigator = Navigator & {
  standalone?: boolean;
};

/**
 * Uygulamanın ana ekrandan (PWA standalone/fullscreen) açılıp açılmadığını güvenli biçimde denetler.
 */
export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    if ((window.navigator as StandaloneNavigator).standalone === true) {
      return true;
    }
    if (typeof window.matchMedia === 'function') {
      return (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches
      );
    }
  } catch {
    // Desteklenmeyen ortamlarda tarayıcı modu varsayılır
  }
  return false;
}

/**
 * Destekleyen mobil tarayıcılarda kullanıcı etkileşimi içinde tam ekran + yatay yön kilidi ister.
 * iOS Safari veya kısıtlı PWA ortamlarında hata fırlatmadan sessizce geçer.
 */
export async function requestLandscapeFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  try {
    const docEl = document.documentElement as FullscreenDocElement;
    if (!document.fullscreenElement) {
      if (typeof docEl.requestFullscreen === 'function') {
        await Promise.resolve(docEl.requestFullscreen());
      } else if (typeof docEl.webkitRequestFullscreen === 'function') {
        await Promise.resolve(docEl.webkitRequestFullscreen());
      }
    }
  } catch {
    // Desteklenmeyen veya engellenen tarayıcılarda sessizce devam et
  }

  try {
    const orientation = window.screen?.orientation as LockableScreenOrientation | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      await Promise.resolve(orientation.lock('landscape'));
    }
  } catch {
    // iOS Safari veya masaüstü tarayıcılarda orientation.lock desteklenmeyebilir
  }
}

/**
 * Mobil/dar dikey (portrait) ekranlarda oyunu duraklatıp "Lütfen telefonu yan çevirin"
 * uyarısı gösteren yatay ekran koruyucusu. Telefon yan döndüğünde otomatik kapanır.
 */
export class LandscapeGuardOverlay {
  private readonly isTouchDevice: boolean;
  private readonly onBlockingChange?: (blocking: boolean) => void;
  private readonly onLandscapeReady?: () => void;
  private readonly root: HTMLDivElement;

  private readonly onViewportChangeBound: () => void;
  private readonly onFirstInteractionBound: () => void;
  private blocking = false;
  private firstInteractionHandled = false;
  private disposed = false;

  constructor(options: LandscapeGuardOptions) {
    this.isTouchDevice = options.isTouchDevice;
    this.onBlockingChange = options.onBlockingChange;
    this.onLandscapeReady = options.onLandscapeReady;

    const container = options.container ?? document.body;
    this.root = document.createElement('div');
    this.root.id = 'landscape-guard-overlay';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Yatay ekran gerekli');
    this.root.innerHTML = `
      <div class="landscape-card">
        <div class="landscape-icon">${ROTATE_PHONE_SVG}</div>
        <h2 class="landscape-title">Lütfen telefonu yan çevirin</h2>
        <p class="landscape-desc">OPERASYON 1 yalnızca yatay (landscape) ekranda oynanır. Telefonu yan çevirdiğinizde oyun otomatik devam eder.</p>
        <button id="btn-landscape-fullscreen" type="button" class="landscape-btn">
          ${FULLSCREEN_SVG}
          <span>Tam Ekran &amp; Yatay Aç</span>
        </button>
      </div>
    `;
    container.appendChild(this.root);

    const fsBtn = this.root.querySelector('#btn-landscape-fullscreen');
    if (fsBtn instanceof HTMLElement) {
      fsBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        void requestLandscapeFullscreen().finally(() => {
          this.evaluate();
        });
      });
    }

    this.onViewportChangeBound = () => {
      this.evaluate();
    };
    this.onFirstInteractionBound = () => {
      if (this.firstInteractionHandled || this.disposed || !this.isTouchDevice) {
        return;
      }
      this.firstInteractionHandled = true;
      window.removeEventListener('pointerdown', this.onFirstInteractionBound);
      // Ana ekrandan standalone PWA olarak açıldıysa ilk dokunuşta tekrar fullscreen zorlama
      if (!this.blocking && !isStandaloneDisplayMode()) {
        void requestLandscapeFullscreen();
      }
    };

    window.addEventListener('resize', this.onViewportChangeBound);
    window.addEventListener('orientationchange', this.onViewportChangeBound);
    if (this.isTouchDevice && !isStandaloneDisplayMode()) {
      window.addEventListener('pointerdown', this.onFirstInteractionBound, { passive: true });
    }

    this.evaluate();
  }

  public isBlocking(): boolean {
    return this.blocking;
  }

  public evaluate(): void {
    if (this.disposed) {
      return;
    }
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const isPortrait = h > w;
    // Masaüstü geniş pencereleri engelleme; dokunmatik cihazlar veya dar mobil dikey görünümlerde kilitle
    const shouldBlock = isPortrait && (this.isTouchDevice || w < 760);

    if (shouldBlock === this.blocking) {
      return;
    }
    this.blocking = shouldBlock;
    this.root.classList.toggle('visible', shouldBlock);
    this.onBlockingChange?.(shouldBlock);
    if (!shouldBlock) {
      this.onLandscapeReady?.();
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener('resize', this.onViewportChangeBound);
    window.removeEventListener('orientationchange', this.onViewportChangeBound);
    window.removeEventListener('pointerdown', this.onFirstInteractionBound);
    this.root.remove();
  }
}
