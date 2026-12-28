import { AudioManager } from './audio/AudioManager';
import { TargetDummyManager } from './combat/TargetDummyManager';
import { EngineHost } from './core/EngineHost';
import { ErrorDisplay } from './core/ErrorDisplay';
import { EventBus } from './core/EventBus';
import { GyroController } from './input/GyroController';
import { InputManager } from './input/InputManager';
import { KeyboardMouseProvider } from './input/KeyboardMouseProvider';
import { TouchInputProvider } from './input/TouchInputProvider';
import { PlayerController } from './player/PlayerController';
import { GameSettings, SettingsStore } from './settings/settingsStore';
import { HudLayoutEditor } from './ui/HudLayoutEditor';
import { LandscapeGuardOverlay, requestLandscapeFullscreen } from './ui/LandscapeGuardOverlay';
import { MobileControlsOverlay } from './ui/MobileControlsOverlay';
import { SettingsOverlay } from './ui/SettingsOverlay';
import { ShootingController } from './weapons/ShootingController';
import { DesertMapBuilder } from './world/DesertMapBuilder';

function formatErrorDetail(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function detectTouchDevice(): boolean {
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0 || coarsePointer;
}

function bootstrap(): void {
  const errorDisplay = new ErrorDisplay(document);
  const eventBus = new EventBus();

  const canvasElement = document.getElementById('game-canvas');
  if (!(canvasElement instanceof HTMLCanvasElement)) {
    errorDisplay.show(
      'Oyun Ekranı Bulunamadı',
      '3D sahneyi çizecek HTML canvas öğesi sayfada bulunamadı.',
      '#game-canvas öğesi eksik.',
    );
    return;
  }

  eventBus.on('engine:error', ({ title, message, detail }) => {
    errorDisplay.show(title, message, detail);
  });

  let host: EngineHost | null = null;
  let desertMap: DesertMapBuilder | null = null;
  let dummies: TargetDummyManager | null = null;
  let audio: AudioManager | null = null;
  let controlsOverlay: MobileControlsOverlay | null = null;
  let settingsOverlay: SettingsOverlay | null = null;
  let hudLayoutEditor: HudLayoutEditor | null = null;
  let landscapeGuard: LandscapeGuardOverlay | null = null;
  let unsubscribeSettings: (() => void) | null = null;
  let inputManager: InputManager | null = null;
  let gyroController: GyroController | null = null;
  let unsubscribeGyroStatus: (() => void) | null = null;
  let unsubscribeAudioStatus: (() => void) | null = null;
  let player: PlayerController | null = null;
  let shooting: ShootingController | null = null;
  let unsubscribeLoop: (() => void) | null = null;

  const cleanup = (): void => {
    unsubscribeLoop?.();
    unsubscribeLoop = null;
    unsubscribeSettings?.();
    unsubscribeSettings = null;
    unsubscribeGyroStatus?.();
    unsubscribeGyroStatus = null;
    unsubscribeAudioStatus?.();
    unsubscribeAudioStatus = null;
    gyroController?.dispose();
    gyroController = null;
    hudLayoutEditor?.dispose();
    hudLayoutEditor = null;
    landscapeGuard?.dispose();
    landscapeGuard = null;
    settingsOverlay?.dispose();
    settingsOverlay = null;
    shooting?.dispose();
    shooting = null;
    player?.dispose();
    player = null;
    inputManager?.dispose();
    inputManager = null;
    controlsOverlay?.dispose();
    controlsOverlay = null;
    audio?.dispose();
    audio = null;
    dummies?.dispose();
    dummies = null;
    desertMap?.dispose();
    desertMap = null;
    host?.dispose();
    host = null;
    eventBus.clear();
  };

  try {
    const isTouchDevice = detectTouchDevice();
    const settingsStore = new SettingsStore({ isTouchDevice });

    host = new EngineHost({
      canvas: canvasElement,
      eventBus,
      maxPixelRatio: settingsStore.get().graphics.resolutionScale,
    });
    desertMap = new DesertMapBuilder(host.scene, undefined, false);
    dummies = new TargetDummyManager(host.scene);
    audio = new AudioManager();

    controlsOverlay = new MobileControlsOverlay({
      container: document.body,
      onToggleAudio: () => {
        const nextMuted = !settingsStore.get().audio.muted;
        settingsStore.update({ audio: { muted: nextMuted } });
        return nextMuted;
      },
      onToggleSettings: () => {
        settingsOverlay?.toggle();
      },
      onRequestFullscreen: () => {
        void requestLandscapeFullscreen();
      },
    });

    const keyboardMouse = new KeyboardMouseProvider({
      canvas: canvasElement,
      onPointerLockChange: (locked) => {
        controlsOverlay?.setPointerLocked(locked);
      },
    });
    const touchProvider = new TouchInputProvider(controlsOverlay.elements);
    inputManager = new InputManager([keyboardMouse, touchProvider]);
    gyroController = new GyroController({
      isTouchDevice,
      initialSettings: settingsStore.get().gyro,
    });

    player = new PlayerController({
      scene: host.scene,
      inputManager,
      isTouchDevice,
    });

    shooting = new ShootingController({
      scene: host.scene,
      player,
      inputManager,
      overlay: controlsOverlay,
      dummies,
      audio,
    });

    let lastAppliedResolutionScale = -1;
    const applyAllSettings = (settings: Readonly<GameSettings>): void => {
      controlsOverlay?.applyCrosshairSettings(settings.crosshair);
      controlsOverlay?.applyTouchHudLayout(settings.hudLayout);
      controlsOverlay?.setShowFps(settings.graphics.showFps);
      controlsOverlay?.setAudioMuted(settings.audio.muted);

      player?.applyControlSettings(settings.controls);
      gyroController?.applySettings(settings.gyro);
      shooting?.setScopeSensitivityMultiplier(settings.controls.scopeSensitivityMultiplier);
      shooting?.setEffectDensity(settings.graphics.effectDensity);

      desertMap?.setShadowsEnabled(settings.graphics.shadowsEnabled);
      desertMap?.setPostProcessingEnabled(settings.graphics.postProcessingEnabled);
      desertMap?.setSharpenEnabled(settings.graphics.sharpenEnabled);
      if (settings.graphics.resolutionScale !== lastAppliedResolutionScale) {
        lastAppliedResolutionScale = settings.graphics.resolutionScale;
        host?.setResolutionScale(settings.graphics.resolutionScale);
      }

      audio?.applyAudioSettings(settings.audio);
    };

    applyAllSettings(settingsStore.get());
    unsubscribeSettings = settingsStore.subscribe(applyAllSettings);

    const syncGameplayPaused = (): void => {
      const paused = Boolean(
        settingsOverlay?.isOpen() ||
          hudLayoutEditor?.isActive() ||
          landscapeGuard?.isBlocking(),
      );
      keyboardMouse.setPaused(paused);
      touchProvider.setPaused(paused);
      gyroController?.setPaused(paused);
    };

    landscapeGuard = new LandscapeGuardOverlay({
      isTouchDevice,
      container: document.body,
      onBlockingChange: () => {
        syncGameplayPaused();
      },
      onLandscapeReady: () => {
        host?.resize();
      },
    });
    syncGameplayPaused();

    hudLayoutEditor = new HudLayoutEditor({
      store: settingsStore,
      overlay: controlsOverlay,
      container: document.body,
      onActiveChange: () => {
        syncGameplayPaused();
      },
    });

    settingsOverlay = new SettingsOverlay({
      store: settingsStore,
      container: document.body,
      onOpenChange: (isOpen) => {
        if (isOpen && hudLayoutEditor?.isActive()) {
          hudLayoutEditor.cancelAndClose();
        }
        controlsOverlay?.setSettingsOpen(isOpen);
        syncGameplayPaused();
      },
      onResume: () => {
        if (!isTouchDevice && !hudLayoutEditor?.isActive()) {
          keyboardMouse.requestPointerLock();
        }
      },
      onOpenHudEditor: () => {
        hudLayoutEditor?.open();
      },
      onRequestGyroPermission: () => {
        return gyroController ? gyroController.requestPermissionAndActivate() : 'unsupported';
      },
      onTestAudio: (weapon) => {
        audio?.playTestSound(weapon ?? 'ak47');
      },
    });
    settingsOverlay.setGyroDiagnostics(gyroController.getDiagnostics());
    unsubscribeGyroStatus = gyroController.subscribeDiagnostics((diag) => {
      settingsOverlay?.setGyroDiagnostics(diag);
    });
    settingsOverlay.setAudioStatus(audio.getSourceStatusSummary());
    unsubscribeAudioStatus = audio.subscribeStatus((summary) => {
      settingsOverlay?.setAudioStatus(summary);
    });

    unsubscribeLoop = host.loop.subscribe((deltaSeconds) => {
      controlsOverlay?.updateFps(deltaSeconds);
      if (
        settingsOverlay?.isOpen() ||
        hudLayoutEditor?.isActive() ||
        landscapeGuard?.isBlocking()
      ) {
        inputManager?.endFrame();
        return;
      }
      player?.update(deltaSeconds);
      if (gyroController && shooting) {
        const isScoped = shooting.weaponSystem.getScopeLevel() > 0;
        const gyroDelta = gyroController.consumeLookDelta(isScoped);
        if (gyroDelta.yawRad !== 0 || gyroDelta.pitchRad !== 0) {
          player?.applyExternalLookDeltaRadians(gyroDelta.yawRad, gyroDelta.pitchRad);
        }
      }
      shooting?.update(deltaSeconds);
      inputManager?.endFrame();
    });

    host.start();
  } catch (error: unknown) {
    cleanup();
    errorDisplay.show(
      '3D Motor Başlatılamadı',
      'Babylon.js grafik motoru bu tarayıcıda başlatılırken bir hata oluştu.',
      formatErrorDetail(error),
    );
    return;
  }

  window.addEventListener('pagehide', (event: PageTransitionEvent) => {
    if (!event.persisted) {
      cleanup();
    }
  });
  window.addEventListener('pageshow', (event: PageTransitionEvent) => {
    if (event.persisted && !host) {
      window.location.reload();
    } else {
      host?.resize();
    }
  });
  window.addEventListener('beforeunload', cleanup);
}

bootstrap();
