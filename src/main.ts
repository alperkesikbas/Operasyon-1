import { AudioManager } from './audio/AudioManager';
import { computePlayerDamage } from './bots/BotAI';
import { BotManager } from './bots/BotManager';
import { TargetDummyManager } from './combat/TargetDummyManager';
import { EngineHost } from './core/EngineHost';
import { ErrorDisplay } from './core/ErrorDisplay';
import { EventBus } from './core/EventBus';
import { MatchSetupConfig } from './data/botConfig.data';
import { DEFAULT_MAP_ID, MapId, getMapById, isMapPlayable } from './data/maps.data';
import { DEFAULT_PLAYER_CONFIG } from './data/player.data';
import { GyroController } from './input/GyroController';
import { InputManager } from './input/InputManager';
import { KeyboardMouseProvider } from './input/KeyboardMouseProvider';
import { TouchInputProvider } from './input/TouchInputProvider';
import { LobbySceneController } from './lobby/LobbySceneController';
import { LOCAL_PLAYER_ID, ScoreboardState } from './match/ScoreboardState';
import { PlayerController } from './player/PlayerController';
import { GameSettings, SettingsStore } from './settings/settingsStore';
import { HudLayoutEditor } from './ui/HudLayoutEditor';
import { LandscapeGuardOverlay, requestLandscapeFullscreen } from './ui/LandscapeGuardOverlay';
import { LobbyOverlay } from './ui/LobbyOverlay';
import { MobileControlsOverlay } from './ui/MobileControlsOverlay';
import { ScoreboardOverlay } from './ui/ScoreboardOverlay';
import { SettingsOverlay } from './ui/SettingsOverlay';
import { ShootingController } from './weapons/ShootingController';
import { DesertMapBuilder } from './world/DesertMapBuilder';

type AppMode = 'lobby' | 'playing';

function formatErrorDetail(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function detectTouchDevice(): boolean {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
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
  let botManager: BotManager | null = null;
  let audio: AudioManager | null = null;
  let lobbyScene: LobbySceneController | null = null;
  let lobbyOverlay: LobbyOverlay | null = null;
  let scoreboardOverlay: ScoreboardOverlay | null = null;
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
    scoreboardOverlay?.dispose();
    scoreboardOverlay = null;
    lobbyOverlay?.dispose();
    lobbyOverlay = null;
    lobbyScene?.dispose();
    lobbyScene = null;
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
    botManager?.dispose();
    botManager = null;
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
    const scoreboardState = new ScoreboardState('Operatör', 'Kumkale');
    let appMode: AppMode = 'lobby';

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
      onToggleScoreboard: () => {
        if (appMode === 'playing') {
          scoreboardOverlay?.toggle();
        }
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

    lobbyScene = new LobbySceneController(host.scene);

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

    let playerHp = 100;
    let playerArmor = 100;
    let playerRespawnTimer = 0;
    let activeBotIds: string[] = [];

    const syncGameplayPaused = (): void => {
      const paused = Boolean(
        appMode !== 'playing' ||
          playerRespawnTimer > 0 ||
          settingsOverlay?.isOpen() ||
          hudLayoutEditor?.isActive() ||
          landscapeGuard?.isBlocking(),
      );
      keyboardMouse.setPaused(paused);
      touchProvider.setPaused(paused);
      gyroController?.setPaused(paused);
    };

    const respawnPlayer = (): void => {
      playerHp = 100;
      playerArmor = 100;
      playerRespawnTimer = 0;
      const spawn = DEFAULT_PLAYER_CONFIG.spawnPosition;
      const target = DEFAULT_PLAYER_CONFIG.spawnTarget;
      player?.camera.position.set(spawn.x, spawn.y, spawn.z);
      player?.camera.setTarget(player.camera.position.clone().set(target.x, target.y, target.z));
      controlsOverlay?.updatePlayerVitals(playerHp, playerArmor);
      controlsOverlay?.setDeathBanner(false);
      syncGameplayPaused();
    };

    botManager = new BotManager({
      scene: host.scene,
      audio,
      onBotEliminated: (botId, _botName, isHeadshot) => {
        scoreboardState.recordKill(LOCAL_PLAYER_ID, botId, isHeadshot ? 150 : 100);
      },
      onPlayerDamaged: (botId, botName, damage) => {
        if (appMode !== 'playing' || playerHp <= 0 || playerRespawnTimer > 0) {
          return;
        }
        const dmgResult = computePlayerDamage(damage, playerHp, playerArmor);
        playerHp = dmgResult.nextHp;
        playerArmor = dmgResult.nextArmor;
        controlsOverlay?.updatePlayerVitals(playerHp, playerArmor);
        controlsOverlay?.triggerDamageFlash();
        audio?.playHit(false);

        if (dmgResult.eliminated) {
          scoreboardState.recordKill(botId, LOCAL_PLAYER_ID, 100);
          playerRespawnTimer = 2.2;
          controlsOverlay?.setDeathBanner(true, botName);
          syncGameplayPaused();
        }
      },
    });

    dummies.setExternalTargetHandler((targetId, hitZone, damage) =>
      botManager ? botManager.applyDamage(targetId, hitZone, damage) : null,
    );

    const clearScoreboardBots = (): void => {
      for (const id of activeBotIds) {
        scoreboardState.removeParticipant(id);
      }
      activeBotIds = [];
    };

    const enterLobby = (): void => {
      appMode = 'lobby';
      playerRespawnTimer = 0;
      botManager?.stopMatch();
      dummies?.setVisible(true);
      scoreboardOverlay?.close();
      controlsOverlay?.setDeathBanner(false);
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        try {
          document.exitPointerLock?.();
        } catch {
          // Desteklenmeyen ortamlarda sessizce geç
        }
      }
      controlsOverlay?.setVisible(false);
      settingsOverlay?.setInMatch(false);
      lobbyScene?.setActive(true);
      lobbyOverlay?.setVisible(true);
      syncGameplayPaused();
    };

    const startSelectedMap = (mapId: MapId, matchSetup: MatchSetupConfig): void => {
      if (!isMapPlayable(mapId)) {
        return;
      }
      const mapEntry = getMapById(mapId);
      if (mapEntry) {
        scoreboardState.setMapName(mapEntry.name);
      }
      clearScoreboardBots();
      scoreboardState.resetMatch();
      respawnPlayer();

      if (matchSetup.mode === 'bots' && botManager) {
        dummies?.setVisible(false);
        const spawn = DEFAULT_PLAYER_CONFIG.spawnPosition;
        const roster = botManager.startMatch(
          matchSetup.botCount,
          matchSetup.difficulty,
          spawn.x,
          spawn.z,
        );
        activeBotIds = roster.map((b) => b.id);
        for (const bot of roster) {
          scoreboardState.addParticipant({
            id: bot.id,
            name: bot.name,
            team: 'bravo',
            isBot: true,
          });
        }
      } else {
        botManager?.stopMatch();
        dummies?.setVisible(true);
      }

      appMode = 'playing';
      lobbyOverlay?.setVisible(false);
      lobbyScene?.setActive(false, player?.camera);
      controlsOverlay?.setVisible(true);
      settingsOverlay?.setInMatch(true);
      syncGameplayPaused();
    };

    scoreboardOverlay = new ScoreboardOverlay({
      state: scoreboardState,
      container: document.body,
      canOpenWithTab: () =>
        appMode === 'playing' &&
        !settingsOverlay?.isOpen() &&
        !hudLayoutEditor?.isActive() &&
        !landscapeGuard?.isBlocking(),
    });

    lobbyOverlay = new LobbyOverlay({
      container: document.body,
      initialMapId: DEFAULT_MAP_ID,
      onPlay: (mapId, matchSetup) => {
        startSelectedMap(mapId, matchSetup);
      },
      onOpenSettings: () => {
        settingsOverlay?.setOpen(true);
      },
    });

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
        if (isOpen) {
          scoreboardOverlay?.close();
        }
        if (isOpen && hudLayoutEditor?.isActive()) {
          hudLayoutEditor.cancelAndClose();
        }
        controlsOverlay?.setSettingsOpen(isOpen);
        syncGameplayPaused();
      },
      onResume: () => {
        if (appMode === 'playing' && !isTouchDevice && !hudLayoutEditor?.isActive()) {
          keyboardMouse.requestPointerLock();
        }
      },
      onReturnToLobby: () => {
        enterLobby();
      },
      onOpenHudEditor: () => {
        if (appMode !== 'playing' && lobbyOverlay) {
          startSelectedMap(lobbyOverlay.getSelectedMapId(), lobbyOverlay.getMatchSetup());
        }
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

    // Açılışta doğrudan Lobi ekranı ve arka planda dönen 3D sahne başlar
    enterLobby();

    unsubscribeLoop = host.loop.subscribe((deltaSeconds) => {
      if (appMode === 'lobby') {
        lobbyScene?.update(deltaSeconds);
        inputManager?.endFrame();
        return;
      }

      controlsOverlay?.updateFps(deltaSeconds);
      if (
        settingsOverlay?.isOpen() ||
        hudLayoutEditor?.isActive() ||
        landscapeGuard?.isBlocking()
      ) {
        inputManager?.endFrame();
        return;
      }

      if (playerRespawnTimer > 0) {
        playerRespawnTimer -= deltaSeconds;
        controlsOverlay?.update(deltaSeconds);
        if (playerRespawnTimer <= 0) {
          respawnPlayer();
        }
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
      if (botManager?.isActive() && player) {
        botManager.update(deltaSeconds, player.camera.position, playerHp > 0);
      }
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

  window.addEventListener('pagehide', cleanup);
  window.addEventListener('beforeunload', cleanup);
}

bootstrap();
