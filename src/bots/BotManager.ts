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
  clampBotCount,
} from '../data/botConfig.data';
import { HitZone } from '../data/weapons';
import {
  BOT_COLLISION_RADIUS,
  BOT_RESPAWN_DELAY_SEC,
  BotBrainState,
  KUMKALE_BOT_WAYPOINTS,
  Point2D,
  computeBotHitProbability,
  createInitialBotBrain,
  isPointClearOfColliders,
  selectSafeRespawnPoint,
  stepBotBrain,
} from './BotAI';

export interface BotRosterEntry {
  readonly id: string;
  readonly name: string;
}

export interface BotManagerOptions {
  scene: Scene;
  audio: AudioManager;
  onBotEliminated?: (botId: string, botName: string, isHeadshot: boolean) => void;
  onPlayerDamaged?: (botId: string, botName: string, damage: number) => void;
}

interface BotInstance {
  readonly id: string;
  readonly name: string;
  readonly root: TransformNode;
  readonly hitboxes: Mesh[];
  readonly visuals: Mesh[];
  readonly muzzleFlash: Mesh;
  readonly vestMat: PBRMaterial;
  readonly helmetMat: PBRMaterial;
  readonly brain: BotBrainState;
  flashTimer: number;
  muzzleFlashTimer: number;
}

/**
 * Mobil dostu, prosedürel PBR/Canvas dokulu taktik düşman bot yöneticisi.
 * - Kafa (kask), gövde (yelek), kollar, bacaklar ve tüfek silüetiyle haritadan net ayrılır.
 * - Mevcut WeaponSystem hasar/headshot çarpanlarıyla uyumlu hitbox metadata kullanır.
 * - Raycast görüş hattı (LoS) kontrolüyle duvar arkasından görmez ve ateş etmez.
 */
export class BotManager {
  private readonly scene: Scene;
  private readonly audio: AudioManager;
  private readonly onBotEliminated?: (botId: string, botName: string, isHeadshot: boolean) => void;
  private readonly onPlayerDamaged?: (botId: string, botName: string, damage: number) => void;

  private readonly bots = new Map<string, BotInstance>();
  private readonly vestTexture: DynamicTexture;
  private readonly darkGearMat: PBRMaterial;
  private readonly accentMat: PBRMaterial;
  private readonly rifleMat: PBRMaterial;
  private readonly muzzleMat: PBRMaterial;

  // Render döngüsünde yeniden kullanılan (zero-allocation) vektörler ve ışın
  private readonly losOrigin = new Vector3();
  private readonly losDir = new Vector3();
  private readonly reusableRay = new Ray(Vector3.Zero(), Vector3.Forward(), 60);

  private active = false;
  private difficulty: BotDifficultyId = 'medium';
  private disposed = false;

  constructor(options: BotManagerOptions) {
    this.scene = options.scene;
    this.audio = options.audio;
    this.onBotEliminated = options.onBotEliminated;
    this.onPlayerDamaged = options.onPlayerDamaged;

    this.vestTexture = this.createTacticalVestTexture(this.scene);

    this.darkGearMat = this.createPbrMat('bot-dark-gear-mat', new Color3(0.14, 0.16, 0.19), 0.78, 0.08);
    this.accentMat = this.createPbrMat('bot-accent-mat', new Color3(0.86, 0.22, 0.18), 0.42, 0.15);
    this.accentMat.emissiveColor = new Color3(0.28, 0.05, 0.04);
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
    botCount: number,
    difficulty: BotDifficultyId,
    playerX: number,
    playerZ: number,
  ): BotRosterEntry[] {
    this.clearBots();
    this.difficulty = difficulty;
    this.active = true;

    const count = clampBotCount(botCount);
    const roster: BotRosterEntry[] = [];
    const occupied: Point2D[] = [];

    for (let i = 0; i < count; i += 1) {
      const id = `bot-${i + 1}`;
      const name = `Bot ${i + 1}`;
      const spawn = selectSafeRespawnPoint(KUMKALE_BOT_WAYPOINTS, playerX, playerZ, occupied, 14);
      occupied.push({ x: spawn.x, z: spawn.z });

      const wpIdx = Math.max(
        0,
        KUMKALE_BOT_WAYPOINTS.findIndex((wp) => wp.id === spawn.id),
      );
      const nextWpIdx = (wpIdx + 1) % KUMKALE_BOT_WAYPOINTS.length;
      const bot = this.createBotInstance(id, name, spawn.x, spawn.z, nextWpIdx);
      this.bots.set(id, bot);
      roster.push({ id, name });
    }

    return roster;
  }

  public stopMatch(): void {
    this.active = false;
    this.clearBots();
  }

  public applyDamage(botId: string, hitZone: HitZone, damage: number): TargetHitOutcome | null {
    if (!this.active || this.disposed) {
      return null;
    }
    const bot = this.bots.get(botId);
    if (!bot || bot.brain.state === 'dead' || bot.brain.hp <= 0) {
      return null;
    }

    bot.brain.hp = Math.max(0, bot.brain.hp - damage);
    const eliminated = bot.brain.hp === 0;

    if (eliminated) {
      bot.brain.state = 'dead';
      bot.brain.respawnTimer = BOT_RESPAWN_DELAY_SEC;
      bot.brain.deathAnimProgress = 0;
      bot.muzzleFlash.isVisible = false;
      bot.vestMat.emissiveColor.set(0, 0, 0);
      bot.helmetMat.emissiveColor.set(0, 0, 0);
      for (const hb of bot.hitboxes) {
        hb.isPickable = false;
      }
      this.onBotEliminated?.(bot.id, bot.name, hitZone === 'head');
    } else {
      bot.flashTimer = 0.12;
      bot.vestMat.emissiveColor.set(0.55, 0.1, 0.08);
      bot.helmetMat.emissiveColor.set(0.68, 0.14, 0.1);
    }

    return {
      dummyId: botId,
      hitZone,
      damage,
      remainingHp: bot.brain.hp,
      eliminated,
    };
  }

  public update(deltaSeconds: number, playerEyePos: Vector3, playerAlive: boolean): void {
    if (!this.active || this.disposed || deltaSeconds <= 0) {
      return;
    }

    const dt = Math.min(0.05, deltaSeconds);
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];

    for (const bot of this.bots.values()) {
      // Hasar flaşı sönümleme
      if (bot.flashTimer > 0) {
        bot.flashTimer -= dt;
        if (bot.flashTimer <= 0) {
          bot.vestMat.emissiveColor.set(0, 0, 0);
          bot.helmetMat.emissiveColor.set(0, 0, 0);
        }
      }

      // Namlu alevi sönümleme
      if (bot.muzzleFlashTimer > 0) {
        bot.muzzleFlashTimer -= dt;
        if (bot.muzzleFlashTimer <= 0) {
          bot.muzzleFlash.isVisible = false;
        }
      }

      const dxToPlayer = playerEyePos.x - bot.brain.x;
      const dzToPlayer = playerEyePos.z - bot.brain.z;
      const distToPlayer = Math.hypot(dxToPlayer, dzToPlayer);

      const hasLoS =
        playerAlive &&
        bot.brain.state !== 'dead' &&
        distToPlayer <= profile.sightRange &&
        this.hasLineOfSight(bot.brain.x, bot.brain.z, playerEyePos);

      const step = stepBotBrain(bot.brain, {
        deltaSeconds: dt,
        hasLineOfSight: hasLoS,
        distanceToPlayer: distToPlayer,
        difficulty: this.difficulty,
      });

      if (bot.brain.state === 'dead') {
        // Ölüm düşüş animasyonu
        const p = bot.brain.deathAnimProgress;
        bot.root.rotation.x = p * (Math.PI * 0.48);
        bot.root.position.y = p * 0.22;

        if (step.shouldRespawn) {
          this.respawnBot(bot, playerEyePos.x, playerEyePos.z);
        }
        continue;
      }

      if (step.state === 'combat') {
        // Oyuncuya dön ve kısa yan adım (strafe) yap
        const targetYaw = Math.atan2(dxToPlayer, dzToPlayer);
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

        if (step.shouldFire && playerAlive) {
          this.fireBotShot(bot, distToPlayer);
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
            // Önünde duvar/engel varsa bir sonraki güvenli noktaya geç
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
    this.vestTexture.dispose();
    this.darkGearMat.dispose();
    this.accentMat.dispose();
    this.rifleMat.dispose();
    this.muzzleMat.dispose();
  }

  private fireBotShot(bot: BotInstance, distanceToPlayer: number): void {
    this.audio.playWeaponFire('rifle_ak');
    bot.muzzleFlash.isVisible = true;
    bot.muzzleFlashTimer = 0.06;

    const hitProb = computeBotHitProbability(this.difficulty, distanceToPlayer);
    if (Math.random() <= hitProb) {
      const damage = BOT_DIFFICULTY_PROFILES[this.difficulty].damagePerHit;
      this.onPlayerDamaged?.(bot.id, bot.name, damage);
    }
  }

  private respawnBot(bot: BotInstance, playerX: number, playerZ: number): void {
    const occupied: Point2D[] = [];
    for (const other of this.bots.values()) {
      if (other.id !== bot.id && other.brain.state !== 'dead') {
        occupied.push({ x: other.brain.x, z: other.brain.z });
      }
    }

    const spawn = selectSafeRespawnPoint(KUMKALE_BOT_WAYPOINTS, playerX, playerZ, occupied, 14);
    const wpIdx = Math.max(
      0,
      KUMKALE_BOT_WAYPOINTS.findIndex((wp) => wp.id === spawn.id),
    );
    const profile = BOT_DIFFICULTY_PROFILES[this.difficulty];

    bot.brain.state = 'patrol';
    bot.brain.hp = bot.brain.maxHp;
    bot.brain.x = spawn.x;
    bot.brain.z = spawn.z;
    bot.brain.waypointIndex = (wpIdx + 1) % KUMKALE_BOT_WAYPOINTS.length;
    bot.brain.reactionTimer = profile.reactionTimeSec;
    bot.brain.burstShotsRemaining = 0;
    bot.brain.burstCooldownTimer = 0;
    bot.brain.respawnTimer = 0;
    bot.brain.deathAnimProgress = 0;

    bot.root.rotation.x = 0;
    bot.root.position.set(spawn.x, 0, spawn.z);
    bot.vestMat.emissiveColor.set(0, 0, 0);
    bot.helmetMat.emissiveColor.set(0, 0, 0);
    for (const hb of bot.hitboxes) {
      hb.isPickable = true;
    }
  }

  private hasLineOfSight(botX: number, botZ: number, playerEyePos: Vector3): boolean {
    this.losOrigin.set(botX, 1.55, botZ);
    this.losDir.set(
      playerEyePos.x - this.losOrigin.x,
      playerEyePos.y - this.losOrigin.y,
      playerEyePos.z - this.losOrigin.z,
    );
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
        // Yalnızca gerçek harita duvar/siper/kasa collider'ları görüş hattını keser
        return mesh.checkCollisions === true && !mesh.metadata;
      },
      true,
    );

    return !(pick && pick.hit);
  }

  private createBotInstance(
    id: string,
    name: string,
    x: number,
    z: number,
    waypointIndex: number,
  ): BotInstance {
    const root = new TransformNode(id, this.scene);
    root.position.set(x, 0, z);

    const vestMat = this.createPbrMat(`${id}-vest-mat`, new Color3(0.24, 0.28, 0.33), 0.72, 0.12);
    vestMat.albedoTexture = this.vestTexture;
    const helmetMat = this.createPbrMat(`${id}-helmet-mat`, new Color3(0.16, 0.19, 0.22), 0.56, 0.22);

    const hitboxes: Mesh[] = [];
    const visuals: Mesh[] = [];

    // 1) WeaponSystem uyumlu görünmez hitbox'lar (head / body / legs)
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

    // 2) Haritadan kontrastla net ayrılan düşük poligonlu taktik bot modeli
    // Bacaklar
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

    // Gövde (taktik yelek)
    const torso = MeshBuilder.CreateBox(
      `${id}-torso`,
      { width: 0.48, height: 0.64, depth: 0.28 },
      this.scene,
    );
    this.attachVisual(torso, root, 0, 1.12, 0, vestMat, visuals);

    // Omuz kontrast şeritleri (düşman tanınabilirliği için kırmızı/turuncu)
    for (const [tag, sx] of [
      ['l', -0.25],
      ['r', 0.25],
    ] as const) {
      const pad = MeshBuilder.CreateBox(
        `${id}-pad-${tag}`,
        { width: 0.08, height: 0.14, depth: 0.24 },
        this.scene,
      );
      this.attachVisual(pad, root, sx, 1.35, 0, this.accentMat, visuals);
    }

    // Kollar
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

    // Kafa ve kask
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
    this.attachVisual(visor, root, 0, 1.63, 0.13, this.accentMat, visuals);

    // Basit tüfek silüeti (+Z ileri yön)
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

    const brain = createInitialBotBrain(
      { id, x, y: 0, z, zone: 'Kumkale' },
      waypointIndex,
      this.difficulty,
    );

    return {
      id,
      name,
      root,
      hitboxes,
      visuals,
      muzzleFlash,
      vestMat,
      helmetMat,
      brain,
      flashTimer: 0,
      muzzleFlashTimer: 0,
    };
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

  private createTacticalVestTexture(scene: Scene): DynamicTexture {
    const tex = new DynamicTexture('bot-vest-tex', { width: 128, height: 128 }, scene, false);
    const ctx = tex.getContext();
    ctx.fillStyle = '#252b34';
    ctx.fillRect(0, 0, 128, 128);

    // Taktik molle şeritleri ve zırh plakası hatları
    ctx.fillStyle = '#1b2028';
    ctx.fillRect(14, 14, 100, 100);
    ctx.strokeStyle = '#3b4452';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, 100, 100);

    ctx.fillStyle = '#313946';
    for (let y = 26; y <= 94; y += 16) {
      ctx.fillRect(22, y, 84, 7);
    }

    // Göğüs kontrast şeridi
    ctx.fillStyle = '#d93829';
    ctx.fillRect(22, 18, 84, 5);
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
