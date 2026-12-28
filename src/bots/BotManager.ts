import { Ray } from '@babylonjs/core/Culling/ray';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { AudioManager } from '../audio/AudioManager';
import { TargetDummyMetadata, TargetHitOutcome } from '../combat/TargetDummyManager';
import {
  BOT_DIFFICULTY_PROFILES,
  BotDifficultyId,
  SideId,
  TeamSizeOption,
} from '../data/botConfig.data';
import { HitZone } from '../data/weapons';
import { SquadId, oppositeSide } from '../match/MR12MatchState';
import {
  BOT_COLLISION_RADIUS,
  BOT_MAX_HP,
  BotBrainState,
  KUMKALE_BOT_WAYPOINTS,
  canDamageTargetSide,
  computeBotHitProbability,
  createInitialBotBrain,
  getSpawnPointsForSide,
  isPointClearOfColliders,
  stepBotBrain,
} from './BotAI';

export interface BotRosterEntry {
  readonly id: string;
  readonly name: string;
  readonly squad: SquadId;
  readonly side: SideId;
}

export interface SpectateTarget {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface BotManagerOptions {
  scene: Scene;
  audio: AudioManager;
  onKill?: (killerId: string, victimId: string, isHeadshot: boolean) => void;
  onPlayerDamaged?: (attackerBotId: string, attackerBotName: string, damage: number) => void;
  onBotAliveChanged?: (botId: string, alive: boolean) => void;
}

interface BotInstance {
  readonly id: string;
  readonly name: string;
  readonly squad: SquadId;
  side: SideId;
  readonly slotIndex: number;
  readonly root: TransformNode;
  readonly hitboxes: Mesh[];
  readonly visuals: Mesh[];
  readonly accentMeshes: Mesh[];
  readonly torsoMesh: Mesh;
  readonly muzzleFlash: Mesh;
  readonly vestMat: PBRMaterial;
  readonly helmetMat: PBRMaterial;
  readonly brain: BotBrainState;
  flashTimer: number;
  muzzleFlashTimer: number;
}

const CT_BOT_NAMES: readonly string[] = ['Kaya', 'Demir', 'Atlas', 'Kuzey', 'Bora'];
const T_BOT_NAMES: readonly string[] = ['Akrep', 'Kumru', 'Şahin', 'Volkan', 'Sarp'];

/**
 * CS2 MR12 taktik bot yöneticisi (T vs CT):
 * - CT (koyu lacivert/mavi) ve T (koyu antrasit/turuncu-kırmızı) kontrastlı prosedürel PBR/Canvas modelleri.
 * - Görsel parçalarla hizalı head/body/legs hitbox'ları, mevcut WeaponSystem hasar/headshot çarpanlarını kullanır.
 * - Dost ateşi (friendly fire) kapalıdır; raycast görüş hattı (LoS) olmadan duvar arkasından görmez/vurmaz.
 * - Round başı freeze bekleme, devriye, görüş hattında strafe + burst ateş, ölüm animasyonu ve izleyici hedefi sağlar.
 */
export class BotManager {
  private readonly scene: Scene;
  private readonly audio: AudioManager;
  private readonly onKill?: (killerId: string, victimId: string, isHeadshot: boolean) => void;
  private readonly onPlayerDamaged?: (
    attackerBotId: string,
    attackerBotName: string,
    damage: number,
  ) => void;
  private readonly onBotAliveChanged?: (botId: string, alive: boolean) => void;

  private readonly bots = new Map<string, BotInstance>();
  private readonly ctVestTexture: DynamicTexture;
  private readonly tVestTexture: DynamicTexture;
  private readonly darkGearMat: PBRMaterial;
  private readonly ctAccentMat: PBRMaterial;
  private readonly tAccentMat: PBRMaterial;
  private readonly rifleMat: PBRMaterial;
  private readonly muzzleMat: PBRMaterial;

  // Render döngüsünde yeniden kullanılan (zero-allocation) vektörler ve ışın
  private readonly losOrigin = new Vector3();
  private readonly losDir = new Vector3();
  private readonly reusableRay = new Ray(Vector3.Zero(), Vector3.Forward(), 60);

  private active = false;
  private difficulty: BotDifficultyId = 'medium';
  private playerSide: SideId = 'CT';
  private disposed = false;

  constructor(options: BotManagerOptions) {
    this.scene = options.scene;
    this.audio = options.audio;
    this.onKill = options.onKill;
    this.onPlayerDamaged = options.onPlayerDamaged;
    this.onBotAliveChanged = options.onBotAliveChanged;

    this.ctVestTexture = this.createTacticalVestTexture(this.scene, 'bot-ct-vest-tex', '#1b2c44', '#2d7ff9');
    this.tVestTexture = this.createTacticalVestTexture(this.scene, 'bot-t-vest-tex', '#2d231d', '#e85d24');

    this.darkGearMat = this.createPbrMat('bot-dark-gear-mat', new Color3(0.13, 0.15, 0.18), 0.78, 0.08);
    this.ctAccentMat = this.createPbrMat('bot-ct-accent-mat', new Color3(0.22, 0.56, 0.96), 0.4, 0.18);
    this.ctAccentMat.emissiveColor = new Color3(0.06, 0.18, 0.34);

    this.tAccentMat = this.createPbrMat('bot-t-accent-mat', new Color3(0.92, 0.34, 0.14), 0.42, 0.15);
    this.tAccentMat.emissiveColor = new Color3(0.3, 0.09, 0.03);

    this.rifleMat = this.createPbrMat('bot-rifle-mat', new Color3(0.08, 0.09, 0.11), 0.38, 0.72);

    this.muzzleMat = new PBRMaterial('bot-muzzle-mat', this.scene);
    this.muzzleMat.albedoColor = new Color3(1.0, 0.82, 0.32);
    this.muzzleMat.emissiveColor = new Color3(1.0, 0.65, 0.16);
    this.muzzleMat.roughness = 0.2;
    this.muzzleMat.metallic = 0;
    this.muzzleMat.unlit = true;
  }

  public isActive(): boolean {
    return this.active;
  }

  public startMatch(
    teamSize: TeamSizeOption,
    difficulty: BotDifficultyId,
    playerSide: SideId,
  ): BotRosterEntry[] {
    this.clearBots();
    this.difficulty = difficulty;
    this.playerSide = playerSide;
    this.active = true;

    const enemySide = oppositeSide(playerSide);
    const roster: BotRosterEntry[] = [];

    // Oyuncunun takım arkadaşları (slot 1..teamSize-1; slot 0 oyuncuya ayrılır)
    const allyNames = playerSide === 'CT' ? CT_BOT_NAMES : T_BOT_NAMES;
    for (let i = 1; i < teamSize; i += 1) {
      const id = `bot-ally-${i}`;
      const name = `${allyNames[i] ?? `Dost ${i}`}`;
      const bot = this.createBotInstance(id, name, 'player_squad', playerSide, i);
      this.bots.set(id, bot);
      roster.push({ id, name, squad: 'player_squad', side: playerSide });
    }

    // Rakip takım botları (slot 0..teamSize-1)
    const enemyNames = enemySide === 'CT' ? CT_BOT_NAMES : T_BOT_NAMES;
    for (let i = 0; i < teamSize; i += 1) {
      const id = `bot-enemy-${i + 1}`;
      const name = `${enemyNames[i] ?? `Bot ${i + 1}`}`;
      const bot = this.createBotInstance(id, name, 'enemy_squad', enemySide, i);
      this.bots.set(id, bot);
      roster.push({ id, name, squad: 'enemy_squad', side: enemySide });
    }

    this.resetForNewRound(playerSide);
    return roster;
  }

  public stopMatch(): void {
    this.active = false;
    this.clearBots();
  }

  /**
   * Yeni round (veya devre arası taraf değişimi) için tüm botları yeni taraflarının güvenli spawn'larına yerleştirir.
   */
  public resetForNewRound(currentPlayerSide: SideId): BotRosterEntry[] {
    this.playerSide = currentPlayerSide;
    const enemySide = oppositeSide(currentPlayerSide);
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];
    const roster: BotRosterEntry[] = [];

    for (const bot of this.bots.values()) {
      const nextSide: SideId = bot.squad === 'player_squad' ? currentPlayerSide : enemySide;
      if (bot.side !== nextSide) {
        bot.side = nextSide;
        this.applySideVisualTheme(bot, nextSide);
      }

      const spawns = getSpawnPointsForSide(nextSide);
      const spawn = spawns[bot.slotIndex % spawns.length] ?? spawns[0]!;
      const initialYaw = nextSide === 'T' ? 0 : Math.PI;
      const startWp =
        nextSide === 'T'
          ? bot.slotIndex % KUMKALE_BOT_WAYPOINTS.length
          : (KUMKALE_BOT_WAYPOINTS.length - 1 - (bot.slotIndex % KUMKALE_BOT_WAYPOINTS.length));

      bot.brain.state = 'freeze';
      bot.brain.hp = BOT_MAX_HP;
      bot.brain.x = spawn.x;
      bot.brain.z = spawn.z;
      bot.brain.yaw = initialYaw;
      bot.brain.waypointIndex = startWp;
      bot.brain.reactionTimer = profile.reactionTimeSec;
      bot.brain.burstShotsRemaining = 0;
      bot.brain.burstShotTimer = 0;
      bot.brain.burstCooldownTimer = 0;
      bot.brain.deathAnimProgress = 0;

      bot.flashTimer = 0;
      bot.muzzleFlashTimer = 0;
      bot.muzzleFlash.isVisible = false;
      bot.vestMat.emissiveColor.set(0, 0, 0);
      bot.helmetMat.emissiveColor.set(0, 0, 0);

      bot.root.rotation.set(0, initialYaw, 0);
      bot.root.position.set(spawn.x, 0, spawn.z);

      for (const hb of bot.hitboxes) {
        hb.isPickable = true;
      }

      this.onBotAliveChanged?.(bot.id, true);
      roster.push({ id: bot.id, name: bot.name, squad: bot.squad, side: bot.side });
    }

    return roster;
  }

  public getAliveCounts(playerAlive: boolean): { aliveT: number; aliveCT: number } {
    let aliveT = playerAlive && this.playerSide === 'T' ? 1 : 0;
    let aliveCT = playerAlive && this.playerSide === 'CT' ? 1 : 0;

    for (const bot of this.bots.values()) {
      if (bot.brain.state !== 'dead' && bot.brain.hp > 0) {
        if (bot.side === 'T') {
          aliveT += 1;
        } else {
          aliveCT += 1;
        }
      }
    }
    return { aliveT, aliveCT };
  }

  public getSpectateTarget(preferredId?: string | null): SpectateTarget | null {
    if (preferredId) {
      const preferred = this.bots.get(preferredId);
      if (
        preferred &&
        preferred.squad === 'player_squad' &&
        preferred.brain.state !== 'dead' &&
        preferred.brain.hp > 0
      ) {
        return {
          id: preferred.id,
          name: preferred.name,
          x: preferred.brain.x,
          z: preferred.brain.z,
          yaw: preferred.brain.yaw,
        };
      }
    }

    for (const bot of this.bots.values()) {
      if (bot.squad === 'player_squad' && bot.brain.state !== 'dead' && bot.brain.hp > 0) {
        return {
          id: bot.id,
          name: bot.name,
          x: bot.brain.x,
          z: bot.brain.z,
          yaw: bot.brain.yaw,
        };
      }
    }
    return null;
  }

  /**
   * Oyuncunun WeaponSystem atışından gelen hasarı uygular (Friendly Fire kapalı).
   */
  public applyPlayerShotDamage(
    botId: string,
    hitZone: HitZone,
    damage: number,
    attackerId: string,
  ): TargetHitOutcome | null {
    if (!this.active || this.disposed) {
      return null;
    }
    const bot = this.bots.get(botId);
    if (!bot || bot.brain.state === 'dead' || bot.brain.hp <= 0) {
      return null;
    }
    // Dost ateşi kesinlikle kapalı
    if (!canDamageTargetSide(this.playerSide, bot.side)) {
      return null;
    }
    return this.applyDamageInternal(bot, hitZone, damage, attackerId);
  }

  public update(
    deltaSeconds: number,
    playerEyePos: Vector3,
    playerAlive: boolean,
    isFreezeTime: boolean,
  ): void {
    if (!this.active || this.disposed || deltaSeconds <= 0) {
      return;
    }

    const dt = Math.min(0.05, deltaSeconds);
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];

    for (const bot of this.bots.values()) {
      if (bot.flashTimer > 0) {
        bot.flashTimer -= dt;
        if (bot.flashTimer <= 0) {
          bot.vestMat.emissiveColor.set(0, 0, 0);
          bot.helmetMat.emissiveColor.set(0, 0, 0);
        }
      }

      if (bot.muzzleFlashTimer > 0) {
        bot.muzzleFlashTimer -= dt;
        if (bot.muzzleFlashTimer <= 0) {
          bot.muzzleFlash.isVisible = false;
        }
      }

      if (bot.brain.state === 'dead') {
        stepBotBrain(bot.brain, {
          deltaSeconds: dt,
          isFreezeTime,
          hasLineOfSight: false,
          distanceToTarget: Infinity,
          difficulty: this.difficulty,
        });
        const p = bot.brain.deathAnimProgress;
        bot.root.rotation.x = p * (Math.PI * 0.48);
        bot.root.position.y = p * 0.22;
        continue;
      }

      // En yakın görüş hattındaki düşmanı bul (oyuncu veya karşı takım botu)
      const target = isFreezeTime
        ? null
        : this.findVisibleEnemyTarget(bot, playerEyePos, playerAlive, profile.sightRange);

      const step = stepBotBrain(bot.brain, {
        deltaSeconds: dt,
        isFreezeTime,
        hasLineOfSight: target !== null,
        distanceToTarget: target ? target.distance : Infinity,
        difficulty: this.difficulty,
      });

      if (step.state === 'freeze') {
        continue;
      }

      if (step.state === 'combat' && target) {
        const dx = target.x - bot.brain.x;
        const dz = target.z - bot.brain.z;
        const targetYaw = Math.atan2(dx, dz);
        bot.brain.yaw = targetYaw;
        bot.root.rotation.y = targetYaw;

        const rightX = Math.cos(targetYaw);
        const rightZ = -Math.sin(targetYaw);
        const strafeStep = profile.strafeSpeed * dt * bot.brain.strafeDirection;
        const candX = bot.brain.x + rightX * strafeStep;
        const candZ = bot.brain.z + rightZ * strafeStep;

        if (isPointClearOfColliders(candX, candZ, BOT_COLLISION_RADIUS)) {
          bot.brain.x = candX;
          bot.brain.z = candZ;
        } else {
          bot.brain.strafeDirection = bot.brain.strafeDirection === 1 ? -1 : 1;
        }

        if (step.shouldFire) {
          this.fireBotShotAtTarget(bot, target);
        }
      } else {
        // Devriye yürüyüşü
        const wp = KUMKALE_BOT_WAYPOINTS[bot.brain.waypointIndex];
        if (!wp) {
          bot.brain.waypointIndex = 0;
          continue;
        }
        const dx = wp.x - bot.brain.x;
        const dz = wp.z - bot.brain.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 1.1) {
          bot.brain.waypointIndex = (bot.brain.waypointIndex + 1) % KUMKALE_BOT_WAYPOINTS.length;
        } else {
          const dirX = dx / dist;
          const dirZ = dz / dist;
          const moveStep = Math.min(dist, profile.moveSpeed * dt);
          const candX = bot.brain.x + dirX * moveStep;
          const candZ = bot.brain.z + dirZ * moveStep;

          if (isPointClearOfColliders(candX, candZ, BOT_COLLISION_RADIUS)) {
            bot.brain.x = candX;
            bot.brain.z = candZ;
            bot.brain.yaw = Math.atan2(dirX, dirZ);
            bot.root.rotation.y = bot.brain.yaw;
          } else {
            bot.brain.waypointIndex = (bot.brain.waypointIndex + 1) % KUMKALE_BOT_WAYPOINTS.length;
          }
        }
      }

      bot.root.position.set(bot.brain.x, 0, bot.brain.z);
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clearBots();
    this.ctVestTexture.dispose();
    this.tVestTexture.dispose();
    this.darkGearMat.dispose();
    this.ctAccentMat.dispose();
    this.tAccentMat.dispose();
    this.rifleMat.dispose();
    this.muzzleMat.dispose();
  }

  private findVisibleEnemyTarget(
    bot: BotInstance,
    playerEyePos: Vector3,
    playerAlive: boolean,
    sightRange: number,
  ): { kind: 'player' | 'bot'; botRef?: BotInstance; x: number; y: number; z: number; distance: number } | null {
    let best:
      | { kind: 'player' | 'bot'; botRef?: BotInstance; x: number; y: number; z: number; distance: number }
      | null = null;

    // 1. Oyuncu karşı takımdaysa kontrol et
    if (playerAlive && canDamageTargetSide(bot.side, this.playerSide)) {
      const dist = Math.hypot(playerEyePos.x - bot.brain.x, playerEyePos.z - bot.brain.z);
      if (
        dist <= sightRange &&
        this.hasLineOfSight(bot.brain.x, bot.brain.z, playerEyePos.x, playerEyePos.y, playerEyePos.z)
      ) {
        best = {
          kind: 'player',
          x: playerEyePos.x,
          y: playerEyePos.y,
          z: playerEyePos.z,
          distance: dist,
        };
      }
    }

    // 2. Karşı takımdaki canlı botları kontrol et
    for (const other of this.bots.values()) {
      if (
        other.id === bot.id ||
        other.brain.state === 'dead' ||
        other.brain.hp <= 0 ||
        !canDamageTargetSide(bot.side, other.side)
      ) {
        continue;
      }
      const dist = Math.hypot(other.brain.x - bot.brain.x, other.brain.z - bot.brain.z);
      if (dist > sightRange) {
        continue;
      }
      if (best && dist >= best.distance) {
        continue;
      }
      if (this.hasLineOfSight(bot.brain.x, bot.brain.z, other.brain.x, 1.45, other.brain.z)) {
        best = {
          kind: 'bot',
          botRef: other,
          x: other.brain.x,
          y: 1.45,
          z: other.brain.z,
          distance: dist,
        };
      }
    }

    return best;
  }

  private fireBotShotAtTarget(
    attacker: BotInstance,
    target: { kind: 'player' | 'bot'; botRef?: BotInstance; distance: number },
  ): void {
    this.audio.playWeaponFire('rifle_ak');
    attacker.muzzleFlash.isVisible = true;
    attacker.muzzleFlashTimer = 0.06;

    const hitProb = computeBotHitProbability(this.difficulty, target.distance);
    if (Math.random() > hitProb) {
      return;
    }

    const damage = BOT_DIFFICULTY_PROFILES[this.difficulty].damagePerHit;
    if (target.kind === 'player') {
      this.onPlayerDamaged?.(attacker.id, attacker.name, damage);
      return;
    }

    if (target.botRef && target.botRef.brain.state !== 'dead') {
      const isHead = Math.random() < 0.18;
      const zone: HitZone = isHead ? 'head' : 'body';
      const applied = isHead ? Math.round(damage * 2.1) : damage;
      this.applyDamageInternal(target.botRef, zone, applied, attacker.id);
    }
  }

  private applyDamageInternal(
    bot: BotInstance,
    hitZone: HitZone,
    damage: number,
    attackerId: string,
  ): TargetHitOutcome {
    bot.brain.hp = Math.max(0, bot.brain.hp - damage);
    const eliminated = bot.brain.hp === 0;

    if (eliminated) {
      bot.brain.state = 'dead';
      bot.brain.deathAnimProgress = 0;
      bot.muzzleFlash.isVisible = false;
      bot.vestMat.emissiveColor.set(0, 0, 0);
      bot.helmetMat.emissiveColor.set(0, 0, 0);
      for (const hb of bot.hitboxes) {
        hb.isPickable = false;
      }
      this.onBotAliveChanged?.(bot.id, false);
      this.onKill?.(attackerId, bot.id, hitZone === 'head');
    } else {
      bot.flashTimer = 0.12;
      bot.vestMat.emissiveColor.set(0.55, 0.1, 0.08);
      bot.helmetMat.emissiveColor.set(0.68, 0.14, 0.1);
    }

    return {
      dummyId: bot.id,
      hitZone,
      damage,
      remainingHp: bot.brain.hp,
      eliminated,
    };
  }

  private hasLineOfSight(
    originX: number,
    originZ: number,
    targetX: number,
    targetY: number,
    targetZ: number,
  ): boolean {
    this.losOrigin.set(originX, 1.55, originZ);
    this.losDir.set(targetX - originX, targetY - 1.55, targetZ - originZ);
    const dist = this.losDir.length();
    if (dist <= 0.4) {
      return true;
    }
    this.losDir.scaleInPlace(1 / dist);

    this.reusableRay.origin.copyFrom(this.losOrigin);
    this.reusableRay.direction.copyFrom(this.losDir);
    this.reusableRay.length = dist - 0.35;

    const pick = this.scene.pickWithRay(
      this.reusableRay,
      (mesh: AbstractMesh) => {
        if (!mesh.isEnabled() || !mesh.isVisible) {
          return false;
        }
        return mesh.checkCollisions === true && !mesh.metadata;
      },
      true,
    );

    return !(pick && pick.hit);
  }

  private applySideVisualTheme(bot: BotInstance, side: SideId): void {
    const isCT = side === 'CT';
    bot.vestMat.albedoTexture = isCT ? this.ctVestTexture : this.tVestTexture;
    bot.vestMat.albedoColor = isCT ? new Color3(0.24, 0.36, 0.56) : new Color3(0.46, 0.3, 0.22);
    bot.helmetMat.albedoColor = isCT ? new Color3(0.14, 0.22, 0.36) : new Color3(0.28, 0.18, 0.14);

    const accent = isCT ? this.ctAccentMat : this.tAccentMat;
    for (const mesh of bot.accentMeshes) {
      mesh.material = accent;
    }
  }

  private createBotInstance(
    id: string,
    name: string,
    squad: SquadId,
    side: SideId,
    slotIndex: number,
  ): BotInstance {
    const root = new TransformNode(id, this.scene);
    const vestMat = this.createPbrMat(`${id}-vest-mat`, new Color3(0.24, 0.36, 0.56), 0.72, 0.12);
    const helmetMat = this.createPbrMat(`${id}-helmet-mat`, new Color3(0.14, 0.22, 0.36), 0.55, 0.2);

    const hitboxes: Mesh[] = [];
    const visuals: Mesh[] = [];
    const accentMeshes: Mesh[] = [];

    // 1) Görsel parçalarla hizalı görünmez hitbox'lar (WeaponSystem ile birebir uyumlu)
    hitboxes.push(
      this.createHitbox(
        `${id}-hb-head`,
        root,
        { width: 0.3, height: 0.32, depth: 0.3 },
        0,
        1.64,
        0,
        { dummyId: id, hitZone: 'head' },
      ),
      this.createHitbox(
        `${id}-hb-body`,
        root,
        { width: 0.56, height: 0.68, depth: 0.32 },
        0,
        1.14,
        0,
        { dummyId: id, hitZone: 'body' },
      ),
      this.createHitbox(
        `${id}-hb-legs`,
        root,
        { width: 0.44, height: 0.78, depth: 0.28 },
        0,
        0.4,
        0,
        { dummyId: id, hitZone: 'legs' },
      ),
    );

    // 2) Düşük poligonlu taktik bot modeli (bacaklar, gövde/yelek, omuz, kollar, kask, vizör, tüfek)
    for (const [tag, lx] of [
      ['l', -0.13],
      ['r', 0.13],
    ] as const) {
      const leg = MeshBuilder.CreateBox(
        `${id}-leg-${tag}`,
        { width: 0.16, height: 0.78, depth: 0.18 },
        this.scene,
      );
      this.attachVisual(leg, root, lx, 0.39, 0, this.darkGearMat, visuals);
    }

    const torsoMesh = MeshBuilder.CreateBox(
      `${id}-torso`,
      { width: 0.48, height: 0.64, depth: 0.28 },
      this.scene,
    );
    this.attachVisual(torsoMesh, root, 0, 1.12, 0, vestMat, visuals);

    for (const [tag, sx] of [
      ['l', -0.25],
      ['r', 0.25],
    ] as const) {
      const pad = MeshBuilder.CreateBox(
        `${id}-pad-${tag}`,
        { width: 0.08, height: 0.15, depth: 0.24 },
        this.scene,
      );
      this.attachVisual(pad, root, sx, 1.35, 0, this.ctAccentMat, visuals);
      accentMeshes.push(pad);
    }

    const leftArm = MeshBuilder.CreateBox(
      `${id}-arm-l`,
      { width: 0.13, height: 0.54, depth: 0.14 },
      this.scene,
    );
    this.attachVisual(leftArm, root, -0.31, 1.12, 0.08, this.darkGearMat, visuals);

    const rightArm = MeshBuilder.CreateBox(
      `${id}-arm-r`,
      { width: 0.13, height: 0.54, depth: 0.14 },
      this.scene,
    );
    this.attachVisual(rightArm, root, 0.31, 1.12, 0.1, this.darkGearMat, visuals);

    const head = MeshBuilder.CreateBox(
      `${id}-head`,
      { width: 0.24, height: 0.26, depth: 0.25 },
      this.scene,
    );
    this.attachVisual(head, root, 0, 1.61, 0, helmetMat, visuals);

    const helmetCap = MeshBuilder.CreateBox(
      `${id}-helmet-cap`,
      { width: 0.28, height: 0.14, depth: 0.29 },
      this.scene,
    );
    this.attachVisual(helmetCap, root, 0, 1.71, -0.01, helmetMat, visuals);

    const visor = MeshBuilder.CreateBox(
      `${id}-visor`,
      { width: 0.22, height: 0.06, depth: 0.04 },
      this.scene,
    );
    this.attachVisual(visor, root, 0, 1.63, 0.13, this.ctAccentMat, visuals);
    accentMeshes.push(visor);

    const rifleBody = MeshBuilder.CreateBox(
      `${id}-rifle-body`,
      { width: 0.07, height: 0.11, depth: 0.72 },
      this.scene,
    );
    this.attachVisual(rifleBody, root, 0.2, 1.16, 0.36, this.rifleMat, visuals);

    const muzzleFlash = MeshBuilder.CreateSphere(
      `${id}-muzzle`,
      { diameter: 0.16, segments: 6 },
      this.scene,
    );
    this.attachVisual(muzzleFlash, root, 0.2, 1.17, 0.78, this.muzzleMat, visuals);
    muzzleFlash.isVisible = false;

    const spawns = getSpawnPointsForSide(side);
    const spawn = spawns[slotIndex % spawns.length] ?? spawns[0]!;
    const brain = createInitialBotBrain(spawn, slotIndex % KUMKALE_BOT_WAYPOINTS.length, this.difficulty);

    const instance: BotInstance = {
      id,
      name,
      squad,
      side,
      slotIndex,
      root,
      hitboxes,
      visuals,
      accentMeshes,
      torsoMesh,
      muzzleFlash,
      vestMat,
      helmetMat,
      brain,
      flashTimer: 0,
      muzzleFlashTimer: 0,
    };

    this.applySideVisualTheme(instance, side);
    return instance;
  }

  private createHitbox(
    name: string,
    parent: TransformNode,
    size: { width: number; height: number; depth: number },
    x: number,
    y: number,
    z: number,
    metadata: TargetDummyMetadata,
  ): Mesh {
    const box = MeshBuilder.CreateBox(name, size, this.scene);
    box.parent = parent;
    box.position.set(x, y, z);
    box.metadata = metadata;
    box.isPickable = true;
    box.checkCollisions = false;
    box.visibility = 0.001;
    return box;
  }

  private attachVisual(
    mesh: Mesh,
    parent: TransformNode,
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
    bucket: Mesh[],
  ): void {
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    bucket.push(mesh);
  }

  private createPbrMat(
    name: string,
    albedo: Color3,
    roughness: number,
    metallic: number,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoColor = albedo;
    mat.roughness = roughness;
    mat.metallic = metallic;
    return mat;
  }

  private createTacticalVestTexture(
    scene: Scene,
    name: string,
    baseHex: string,
    stripeHex: string,
  ): DynamicTexture {
    const tex = new DynamicTexture(name, { width: 128, height: 128 }, scene, false);
    const ctx = tex.getContext();
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);

    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(14, 14, 100, 100);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, 100, 100);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = 30; y <= 94; y += 16) {
      ctx.fillRect(22, y, 84, 7);
    }

    ctx.fillStyle = stripeHex;
    ctx.fillRect(18, 18, 92, 7);
    tex.update();
    return tex;
  }

  private clearBots(): void {
    for (const bot of this.bots.values()) {
      for (const hb of bot.hitboxes) {
        hb.dispose();
      }
      for (const vis of bot.visuals) {
        vis.dispose();
      }
      bot.vestMat.dispose();
      bot.helmetMat.dispose();
      bot.root.dispose();
    }
    this.bots.clear();
  }
}
