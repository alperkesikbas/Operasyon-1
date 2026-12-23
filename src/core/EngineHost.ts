import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import {
  DEFAULT_MAX_PIXEL_RATIO,
  clampDevicePixelRatio,
  computeHardwareScalingLevel,
} from './DeviceScaling';
import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';

export interface EngineHostOptions {
  canvas: HTMLCanvasElement;
  eventBus: EventBus;
  maxPixelRatio?: number;
}

/**
 * Babylon.js motorunu, mobil piksel ölçeklemesini, pencere yeniden boyutlandırmasını
 * ve kaynak temizliğini yöneten çekirdek katman.
 */
export class EngineHost {
  public readonly engine: Engine;
  public readonly scene: Scene;
  public readonly loop: GameLoop;

  private readonly canvas: HTMLCanvasElement;
  private readonly eventBus: EventBus;
  private readonly maxPixelRatio: number;
  private disposed = false;

  private readonly handleResizeBound: () => void;
  private readonly handleContextLostBound: (event: Event) => void;
  private readonly handleContextRestoredBound: () => void;

  constructor(options: EngineHostOptions) {
    this.canvas = options.canvas;
    this.eventBus = options.eventBus;
    this.maxPixelRatio = options.maxPixelRatio ?? DEFAULT_MAX_PIXEL_RATIO;

    if (!Engine.IsSupported) {
      throw new Error('Bu tarayıcıda WebGL desteği bulunamadı.');
    }

    this.engine = new Engine(
      this.canvas,
      true,
      {
        preserveDrawingBuffer: false,
        stencil: false,
        powerPreference: 'high-performance',
        antialias: true,
        failIfMajorPerformanceCaveat: false,
      },
      false,
    );

    this.applyPixelRatioLimit();
    this.scene = new Scene(this.engine);
    this.loop = new GameLoop();

    this.handleResizeBound = () => this.resize();
    this.handleContextLostBound = (event: Event) => {
      event.preventDefault();
      this.loop.stop();
      this.eventBus.emit('engine:error', {
        title: 'Grafik Bağlantısı Kesildi',
        message: 'Cihazın grafik bağlamı (WebGL) geçici olarak kaybedildi.',
        detail: 'Sayfayı yenileyerek sahneyi tekrar başlatabilirsiniz.',
      });
    };
    this.handleContextRestoredBound = () => {
      this.applyPixelRatioLimit();
      this.resize();
      this.loop.start();
    };

    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('orientationchange', this.handleResizeBound);
    this.canvas.addEventListener('webglcontextlost', this.handleContextLostBound);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestoredBound);

    this.eventBus.emit('engine:ready', {
      width: this.engine.getRenderWidth(),
      height: this.engine.getRenderHeight(),
      pixelRatio: this.getEffectivePixelRatio(),
    });
  }

  public start(): void {
    if (this.disposed) {
      return;
    }

    this.loop.start();
    this.engine.runRenderLoop(() => {
      if (this.disposed) {
        return;
      }
      const deltaSeconds = this.engine.getDeltaTime() / 1000;
      this.loop.step(deltaSeconds);
      this.scene.render();
    });
  }

  public resize(): void {
    if (this.disposed) {
      return;
    }
    this.applyPixelRatioLimit();
    this.engine.resize();
    this.eventBus.emit('engine:resized', {
      width: this.engine.getRenderWidth(),
      height: this.engine.getRenderHeight(),
      pixelRatio: this.getEffectivePixelRatio(),
    });
  }

  public getEffectivePixelRatio(): number {
    return clampDevicePixelRatio(window.devicePixelRatio || 1, this.maxPixelRatio);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('orientationchange', this.handleResizeBound);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestoredBound);

    this.engine.stopRenderLoop();
    this.loop.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }

  private applyPixelRatioLimit(): void {
    const dpr = window.devicePixelRatio || 1;
    const scalingLevel = computeHardwareScalingLevel(dpr, this.maxPixelRatio);
    this.engine.setHardwareScalingLevel(scalingLevel);
  }
}
