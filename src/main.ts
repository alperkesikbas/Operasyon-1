import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AudioManager } from './audio/AudioManager';
import { LobbyMusicPlayer } from './audio/LobbyMusicPlayer';
import {
  computePlayerDamage,
  getSpawnLookTargetForSide,
  getSpawnPointsForSide,
} from './bots/BotAI';
import { BotManager } from './bots/BotManager';
import { TargetDummyManager } from './combat/TargetDummyManager';
import { EngineHost } from './core/EngineHost';
import { ErrorDisplay } from './core/ErrorDisplay';
import { EventBus } from './core/EventBus';
import { DEFAULT_MATCH_SETUP, MatchSetupConfig, SideId } from './data/botConfig.data';
import { DEFAULT_MAP_ID, MapId, getMapById, isMapPlayable } from './data/maps.data';
import { DEFAULT_PLAYER_CONFIG } from './data/player.data';
import { GyroController } from './input/GyroController';
import { InputManager } from './input/InputManager';
import { KeyboardMouseProvider } from './input/KeyboardMouseProvider';
import { TouchInputProvider } from './input/TouchInputProvider';
import { LobbySceneController } from './lobby/LobbySceneController';
import { MR12MatchState } from './match/MR12MatchState';
import { LOCAL_PLAYER_ID, ScoreboardState, TeamId } from './match/ScoreboardState';
import { PlayerController } from './player/PlayerController';
import { GameSettings, SettingsStore } from './settings/settingsStore';
import { HudLayoutEditor } from './ui/HudLayoutEditor';
import { LandscapeGuardOverlay, requestLandscapeFullscreen } from './ui/LandscapeGuardOverlay';
import { LobbyOverlay } from './ui/LobbyOverlay';
import { MatchEndOverlay } from './ui/MatchEndOverlay';
import { MobileControlsOverlay } from './ui/MobileControlsOverlay';
import { ScoreboardOverlay } from './ui/ScoreboardOverlay';
import { SettingsOverlay } from './ui/SettingsOverlay';
import { ShootingController } from './weapons/ShootingController';
import { DesertMapBuilder } from './world/DesertMapBuilder';

type AppMode = 'lobby' | 'playing';

function sideToScoreboardTeam(side: SideId): TeamId {
  return side === 'CT' ? 'alpha' : 'bravo';
}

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
  let lobbyMusic: LobbyMusicPlayer | null = null;
  let lobbyScene: LobbySceneController | null = null;
  let lobbyOverlay: LobbyOverlay | null = null;
  let matchEndOverlay: MatchEndOverlay | null = null;
  let scoreboardOverlay: ScoreboardOverlay | null = null;
  let controlsOverlay: MobileControlsOverlay | null = null;
  let settingsOverlay: SettingsOverlay | null = null;
  let hudLayoutEditor: HudLayoutEditor | null = null;
  let landscapeGuard: LandscapeGuardOverlay | null = null;
  let spectatorCamera: FreeCamera | null = null;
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
    matchEndOverlay?.dispose();
    matchEndOverlay = null;
    scoreboardOverlay?.dispose();
    scoreboardOverlay = null;
    lobbyOverlay?.dispose();
    lobbyOverlay = null;
    lobbyScene?.dispose();
    lobbyScene = null;
    spectatorCamera?.dispose();
    spectatorCamera = null;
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
    lobbyMusic?.dispose();
    lobbyMusic = null;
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
    lobbyMusic = new LobbyMusicPlayer();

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
      lobbyMusic?.applyAudioSettings(
        settings.audio.muted,
        settings.audio.masterVolume,
        settings.audio.lobbyMusicEnabled,
      );
      lobbyOverlay?.setMusicEnabled(settings.audio.lobbyMusicEnabled && !settings.audio.muted);
    };

    applyAllSettings(settingsStore.get());
    unsubscribeSettings = settingsStore.subscribe(applyAllSettings);

    const mr12Match = new MR12MatchState('CT');
    let activeMapId: MapId = DEFAULT_MAP_ID;
    let activeMatchSetup: MatchSetupConfig = { ...DEFAULT_MATCH_SETUP };
    let mr12Active = false;
    let playerHp = 100;
    let playerArmor = 100;
    let spectating = false;
    let spectatedBotId: string | null = null;
    let activeBotIds: string[] = [];

    spectatorCamera = new FreeCamera('mr12-spectator-camera', new Vector3(0, 4, 0), host.scene);
    spectatorCamera.inputs.clear();
    spectatorCamera.minZ = 0.1;
    spectatorCamera.maxZ = 380;
    const spectatorLookVec = new Vector3();

    const exitPointerLockSafe = (): void => {
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        try {
          document.exitPointerLock?.();
        } catch {
          // Desteklenmeyen ortamlarda sessizce geç
        }
      }
    };

    const syncGameplayPaused = (): void => {
      const mr12Snap = mr12Match.getSnapshot();
      const mr12BlocksInput =
        mr12Active &&
        (mr12Snap.phase === 'freeze' ||
          mr12Snap.phase === 'halftime' ||
          mr12Snap.phase === 'match_end' ||
          playerHp <= 0);
      const paused = Boolean(
        appMode !== 'playing' ||
          mr12BlocksInput ||
          matchEndOverlay?.isVisible() ||
          settingsOverlay?.isOpen() ||
          hudLayoutEditor?.isActive() ||
          landscapeGuard?.isBlocking(),
      );
      keyboardMouse.setPaused(paused);
      touchProvider.setPaused(paused);
      gyroController?.setPaused(paused);
    };

    const spawnPlayerAtSide = (side: SideId | null): void => {
      playerHp = 100;
      playerArmor = 100;
      spectating = false;
      spectatedBotId = null;
      controlsOverlay?.setSpectatorLabel(null);
      controlsOverlay?.updatePlayerVitals(playerHp, playerArmor);
      scoreboardState.setParticipantAlive(LOCAL_PLAYER_ID, true);

      if (host && player) {
        host.scene.activeCamera = player.camera;
      }

      if (side) {
        const spawns = getSpawnPointsForSide(side);
        const pSpawn = spawns[0]!;
        const look = getSpawnLookTargetForSide(side);
        player?.camera.position.set(pSpawn.x, DEFAULT_PLAYER_CONFIG.standingEyeHeight, pSpawn.z);
        player?.camera.setTarget(new Vector3(look.x, look.y, look.z));
      } else {
        const sp = DEFAULT_PLAYER_CONFIG.spawnPosition;
        const tgt = DEFAULT_PLAYER_CONFIG.spawnTarget;
        player?.camera.position.set(sp.x, sp.y, sp.z);
        player?.camera.setTarget(new Vector3(tgt.x, tgt.y, tgt.z));
      }
    };

    const syncScoreboardMr12Meta = (): void => {
      if (!mr12Active) {
        scoreboardState.resetTeamMeta();
        return;
      }
      const snap = mr12Match.getSnapshot();
      scoreboardState.setTeamMeta(
        {
          alpha: 'CT · ANTİ-TERÖRİST',
          bravo: 'T · TERÖRİST',
        },
        {
          alpha: snap.scoreCT,
          bravo: snap.scoreT,
        },
      );
    };

    const beginMr12Round = (sidesSwapped: boolean): void => {
      const snap = mr12Match.getSnapshot();
      spawnPlayerAtSide(snap.playerSide);
      scoreboardState.setParticipantTeam(LOCAL_PLAYER_ID, sideToScoreboardTeam(snap.playerSide));

      if (botManager) {
        const roster = botManager.resetForNewRound(snap.playerSide);
        for (const bot of roster) {
          scoreboardState.setParticipantTeam(bot.id, sideToScoreboardTeam(bot.side));
          scoreboardState.setParticipantAlive(bot.id, true);
        }
      }

      syncScoreboardMr12Meta();
      controlsOverlay?.updateMr12TopHud(snap.scoreT, snap.scoreCT, snap.phaseTimer);
      controlsOverlay?.showRoundBanner(
        sidesSwapped ? `TARAF DEĞİŞİMİ · ROUND ${snap.roundNumber}` : `ROUND ${snap.roundNumber}`,
        `Tarafın: ${snap.playerSide} · Hazırlan`,
        sidesSwapped ? 'halftime' : snap.playerSide === 'CT' ? 'ct' : 't',
      );
      syncGameplayPaused();
    };

    botManager = new BotManager({
      scene: host.scene,
      audio,
      onKill: (killerId, victimId, isHeadshot) => {
        scoreboardState.recordKill(killerId, victimId, isHeadshot ? 150 : 100);
      },
      onBotAliveChanged: (botId, alive) => {
        scoreboardState.setParticipantAlive(botId, alive);
      },
      onPlayerDamaged: (attackerBotId, _attackerBotName, damage) => {
        if (!mr12Active || appMode !== 'playing' || playerHp <= 0) {
          return;
        }
        const snap = mr12Match.getSnapshot();
        if (snap.phase !== 'live') {
          return;
        }
        const dmgResult = computePlayerDamage(damage, playerHp, playerArmor);
        playerHp = dmgResult.nextHp;
        playerArmor = dmgResult.nextArmor;
        controlsOverlay?.updatePlayerVitals(playerHp, playerArmor);
        controlsOverlay?.triggerDamageFlash();
        audio?.playHit(false);

        if (dmgResult.eliminated) {
          scoreboardState.recordKill(attackerBotId, LOCAL_PLAYER_ID, 100);
          scoreboardState.setParticipantAlive(LOCAL_PLAYER_ID, false);
          spectating = true;
          spectatedBotId = null;
          syncGameplayPaused();
        }
      },
    });

    dummies.setExternalTargetHandler((targetId, hitZone, damage) =>
      botManager
        ? botManager.applyPlayerShotDamage(targetId, hitZone, damage, LOCAL_PLAYER_ID)
        : null,
    );

    const clearScoreboardBots = (): void => {
      for (const id of activeBotIds) {
        scoreboardState.removeParticipant(id);
      }
      activeBotIds = [];
    };

    const enterLobby = (): void => {
      appMode = 'lobby';
      mr12Active = false;
      spectating = false;
      spectatedBotId = null;
      botManager?.stopMatch();
      clearScoreboardBots();
      scoreboardState.resetTeamMeta();
      dummies?.setVisible(true);
      matchEndOverlay?.hide();
      scoreboardOverlay?.close();
      controlsOverlay?.setMr12HudActive(false);
      exitPointerLockSafe();
      controlsOverlay?.setVisible(false);
      settingsOverlay?.setInMatch(false);
      lobbyScene?.setActive(true);
      lobbyOverlay?.setVisible(true);
      lobbyMusic?.setLobbyActive(true);
      syncGameplayPaused();
    };

    const startSelectedMap = (mapId: MapId, matchSetup: MatchSetupConfig): void => {
      if (!isMapPlayable(mapId)) {
        return;
      }
      activeMapId = mapId;
      activeMatchSetup = { ...matchSetup };
      const mapEntry = getMapById(mapId);
      if (mapEntry) {
        scoreboardState.setMapName(mapEntry.name);
      }

      matchEndOverlay?.hide();
      clearScoreboardBots();
      scoreboardState.resetMatch();

      appMode = 'playing';
      lobbyMusic?.setLobbyActive(false);
      audio?.unlock();
      lobbyOverlay?.setVisible(false);
      lobbyScene?.setActive(false, player?.camera);
      controlsOverlay?.setVisible(true);
      settingsOverlay?.setInMatch(true);

      if (matchSetup.mode === 'bots_mr12' && botManager) {
        mr12Active = true;
        dummies?.setVisible(false);
        controlsOverlay?.setMr12HudActive(true);
        mr12Match.reset(matchSetup.startingSide);

        const roster = botManager.startMatch(
          matchSetup.teamSize,
          matchSetup.difficulty,
          matchSetup.startingSide,
        );
        activeBotIds = roster.map((b) => b.id);
        for (const bot of roster) {
          scoreboardState.addParticipant({
            id: bot.id,
            name: bot.name,
            team: sideToScoreboardTeam(bot.side),
            isBot: true,
          });
        }
        beginMr12Round(false);
      } else {
        mr12Active = false;
        botManager?.stopMatch();
        dummies?.setVisible(true);
        scoreboardState.setParticipantTeam(LOCAL_PLAYER_ID, 'alpha');
        scoreboardState.resetTeamMeta();
        controlsOverlay?.setMr12HudActive(false);
        spawnPlayerAtSide(null);
        syncGameplayPaused();
      }
    };

    matchEndOverlay = new MatchEndOverlay({
      container: document.body,
      onPlayAgain: () => {
        startSelectedMap(activeMapId, activeMatchSetup);
      },
      onReturnToLobby: () => {
        enterLobby();
      },
    });

    scoreboardOverlay = new ScoreboardOverlay({
      state: scoreboardState,
      container: document.body,
      canOpenWithTab: () =>
        appMode === 'playing' &&
        !matchEndOverlay?.isVisible() &&
        !settingsOverlay?.isOpen() &&
        !hudLayoutEditor?.isActive() &&
        !landscapeGuard?.isBlocking(),
    });

    lobbyOverlay = new LobbyOverlay({
      container: document.body,
      initialMapId: DEFAULT_MAP_ID,
      initialMusicEnabled:
        settingsStore.get().audio.lobbyMusicEnabled && !settingsStore.get().audio.muted,
      onPlay: (mapId, matchSetup) => {
        startSelectedMap(mapId, matchSetup);
      },
      onOpenSettings: () => {
        settingsOverlay?.setOpen(true);
      },
      onToggleMusic: () => {
        const nextEnabled = !settingsStore.get().audio.lobbyMusicEnabled;
        settingsStore.update({ audio: { lobbyMusicEnabled: nextEnabled } });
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
        if (
          appMode === 'playing' &&
          !isTouchDevice &&
          !hudLayoutEditor?.isActive() &&
          !matchEndOverlay?.isVisible()
        ) {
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
        landscapeGuard?.isBlocking() ||
        matchEndOverlay?.isVisible()
      ) {
        inputManager?.endFrame();
        return;
      }

      if (mr12Active && botManager && player && host) {
        const alive = botManager.getAliveCounts(playerHp > 0);
        const matchEvent = mr12Match.update(deltaSeconds, alive);
        const snap = mr12Match.getSnapshot();
        controlsOverlay?.updateMr12TopHud(snap.scoreT, snap.scoreCT, snap.phaseTimer);

        if (matchEvent.roundLive) {
          controlsOverlay?.hideRoundBanner();
          syncGameplayPaused();
        }
        if (matchEvent.roundEnded) {
          syncScoreboardMr12Meta();
          const winSide = matchEvent.roundEnded.winnerSide;
          const reasonLabel =
            matchEvent.roundEnded.reason === 'timeout' ? 'Süre doldu' : 'Tüm rakipler elendi';
          controlsOverlay?.showRoundBanner(
            `${winSide} KAZANDI`,
            `${reasonLabel} · T ${snap.scoreT} : ${snap.scoreCT} CT`,
            winSide === 'CT' ? 'ct' : 't',
          );
        }
        if (matchEvent.halftimeStarted) {
          controlsOverlay?.showRoundBanner(
            'DEVRE ARASI',
            'Taraf Değişimi · T ⇄ CT',
            'halftime',
          );
          syncGameplayPaused();
        }
        if (matchEvent.roundStarted) {
          beginMr12Round(Boolean(matchEvent.sidesSwapped));
        }
        if (matchEvent.matchEnded) {
          controlsOverlay?.hideRoundBanner();
          controlsOverlay?.setSpectatorLabel(null);
          exitPointerLockSafe();
          const localStats = scoreboardState.getParticipant(LOCAL_PLAYER_ID);
          matchEndOverlay?.show({
            playerWon: matchEvent.matchEnded.playerWon,
            scoreT: snap.scoreT,
            scoreCT: snap.scoreCT,
            kills: localStats?.kills ?? 0,
            deaths: localStats?.deaths ?? 0,
            score: localStats?.score ?? 0,
            mapName: scoreboardState.getMapName(),
          });
          syncGameplayPaused();
          inputManager?.endFrame();
          return;
        }

        const allowPlayerControl = snap.phase === 'live' && playerHp > 0;
        if (allowPlayerControl) {
          player.update(deltaSeconds);
          if (gyroController && shooting) {
            const isScoped = shooting.weaponSystem.getScopeLevel() > 0;
            const gyroDelta = gyroController.consumeLookDelta(isScoped);
            if (gyroDelta.yawRad !== 0 || gyroDelta.pitchRad !== 0) {
              player.applyExternalLookDeltaRadians(gyroDelta.yawRad, gyroDelta.pitchRad);
            }
          }
          shooting?.update(deltaSeconds);
        } else {
          controlsOverlay?.update(deltaSeconds);
          if (spectating && spectatorCamera) {
            const target = botManager.getSpectateTarget(spectatedBotId);
            if (target) {
              spectatedBotId = target.id;
              const backX = -Math.sin(target.yaw) * 3.1;
              const backZ = -Math.cos(target.yaw) * 3.1;
              spectatorCamera.position.set(target.x + backX, 2.55, target.z + backZ);
              spectatorLookVec.set(
                target.x + Math.sin(target.yaw) * 6,
                1.5,
                target.z + Math.cos(target.yaw) * 6,
              );
              spectatorCamera.setTarget(spectatorLookVec);
              host.scene.activeCamera = spectatorCamera;
              controlsOverlay?.setSpectatorLabel(target.name);
            } else {
              controlsOverlay?.setSpectatorLabel(null);
            }
          }
        }

        const isBotFrozen = snap.phase === 'freeze' || snap.phase === 'halftime';
        botManager.update(deltaSeconds, player.camera.position, playerHp > 0, isBotFrozen);
        inputManager?.endFrame();
        return;
      }

      // Poligon modu (mevcut akış korunur)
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

  window.addEventListener('pagehide', cleanup);
  window.addEventListener('beforeunload', cleanup);
}

bootstrap();
