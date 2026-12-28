import {
  BOT_DIFFICULTY_PROFILES,
  BotDifficultyId,
  BotDifficultyProfile,
} from '../data/botConfig.data';
import { BoxBlockData, DESERT_MAP_DATA } from '../data/desertMap.data';

export type BotState = 'patrol' | 'combat' | 'dead';

export interface BotWaypoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly zone: string;
}

export interface Point2D {
  readonly x: number;
  readonly z: number;
}

export interface PlayerDamageResult {
  readonly nextHp: number;
  readonly nextArmor: number;
  readonly hpLost: number;
  readonly armorLost: number;
  readonly eliminated: boolean;
}

export interface BotBrainState {
  state: BotState;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  yaw: number;
  waypointIndex: number;
  reactionTimer: number;
  burstShotsRemaining: number;
  burstShotTimer: number;
  burstCooldownTimer: number;
  strafeDirection: 1 | -1;
  strafeTimer: number;
  respawnTimer: number;
  deathAnimProgress: number;
}

export interface BotStepInput {
  deltaSeconds: number;
  hasLineOfSight: boolean;
  distanceToPlayer: number;
  difficulty: BotDifficultyId;
}

export interface BotStepResult {
  shouldFire: boolean;
  shouldRespawn: boolean;
  state: BotState;
}

export const BOT_MAX_HP = 100;
export const BOT_RESPAWN_DELAY_SEC = 3.5;
export const BOT_COLLISION_RADIUS = 0.55;

/**
 * Kumkale (DESERT_MAP_DATA) açık koridor ve bölgelerine yerleştirilmiş güvenli bot devriye/spawn noktaları.
 * Tüm noktalar harita collider'larından uzak, zemin seviyesinde (y=0) olacak şekilde seçilmiştir.
 */
export const KUMKALE_BOT_WAYPOINTS: readonly BotWaypoint[] = [
  { id: 'mid-south', x: 0, y: 0, z: -5, zone: 'Mid' },
  { id: 'mid-center', x: -3.5, y: 0, z: 5, zone: 'Mid' },
  { id: 'mid-north', x: 0, y: 0, z: 14, zone: 'Mid' },
  { id: 'north-conn', x: 0, y: 0, z: 24, zone: 'Mid' },
  { id: 'a-long-south', x: 24, y: 0, z: -10, zone: 'A Long' },
  { id: 'a-long-mid', x: 24, y: 0, z: 4, zone: 'A Long' },
  { id: 'a-long-north', x: 22, y: 0, z: 12, zone: 'A Long' },
  { id: 'b-tunnels-south', x: -22, y: 0, z: -10, zone: 'B Tunnels' },
  { id: 'b-tunnels-north', x: -22, y: 0, z: 6, zone: 'B Tunnels' },
  { id: 'b-site-center', x: -16, y: 0, z: 21, zone: 'B Site' },
];

/**
 * Verilen (x, z) noktasının haritadaki zemin seviyesi çarpışmalı bloklardan (duvar, kasa, siper)
 * en az `radius` kadar uzakta olup olmadığını 2D AABB + dönüş destekli olarak kontrol eder.
 */
export function isPointClearOfColliders(
  x: number,
  z: number,
  radius: number = BOT_COLLISION_RADIUS,
  blocks: readonly BoxBlockData[] = DESERT_MAP_DATA.blocks,
): boolean {
  for (const block of blocks) {
    if (block.collidable === false) {
      continue;
    }
    const bottomY = block.position.y - block.size.height * 0.5;
    const topY = block.position.y + block.size.height * 0.5;
    // Zemin üstündeki yüksek tavan/kemer üstü bloklar (ör. y >= 2.1m) yürümeyi engellemez
    if (bottomY >= 2.0 || topY <= 0.1) {
      continue;
    }

    const dx = x - block.position.x;
    const dz = z - block.position.z;
    const rotY = block.rotationY ?? 0;

    let localX = dx;
    let localZ = dz;
    if (rotY !== 0) {
      const cos = Math.cos(-rotY);
      const sin = Math.sin(-rotY);
      localX = dx * cos - dz * sin;
      localZ = dx * sin + dz * cos;
    }

    const halfW = block.size.width * 0.5 + radius;
    const halfD = block.size.depth * 0.5 + radius;

    if (Math.abs(localX) < halfW && Math.abs(localZ) < halfD) {
      return false;
    }
  }
  return true;
}

/**
 * Oyuncudan mümkün olduğunca uzak ve diğer canlı botlarla çakışmayan güvenli spawn noktasını seçer.
 */
export function selectSafeRespawnPoint(
  waypoints: readonly BotWaypoint[],
  playerX: number,
  playerZ: number,
  occupied: readonly Point2D[] = [],
  minPlayerDist: number = 14,
): BotWaypoint {
  const first = waypoints[0];
  if (!first) {
    return { id: 'fallback', x: 0, y: 0, z: 14, zone: 'Mid' };
  }

  let bestWaypoint: BotWaypoint = first;
  let bestScore = -Infinity;

  for (const wp of waypoints) {
    const distToPlayer = Math.hypot(wp.x - playerX, wp.z - playerZ);
    let minBotDist = Infinity;
    for (const occ of occupied) {
      const d = Math.hypot(wp.x - occ.x, wp.z - occ.z);
      if (d < minBotDist) {
        minBotDist = d;
      }
    }

    const clearOfBots = minBotDist >= 3.2;
    const farEnoughFromPlayer = distToPlayer >= minPlayerDist;
    const score =
      distToPlayer +
      (farEnoughFromPlayer ? 40 : 0) +
      (clearOfBots ? 25 : -30) +
      Math.min(minBotDist, 12) * 0.6;

    if (score > bestScore) {
      bestScore = score;
      bestWaypoint = wp;
    }
  }

  return bestWaypoint;
}

/**
 * CS tarzı zırh emilimi ile oyuncu hasarını hesaplar.
 * Zırh varken ham hasarın %40'ı zırhtan emilir, kalanı candan düşer.
 */
export function computePlayerDamage(
  rawDamage: number,
  currentHp: number,
  currentArmor: number,
): PlayerDamageResult {
  const safeDamage = Math.max(0, Math.round(rawDamage));
  const safeHp = Math.max(0, Math.round(currentHp));
  const safeArmor = Math.max(0, Math.round(currentArmor));

  if (safeDamage === 0 || safeHp === 0) {
    return {
      nextHp: safeHp,
      nextArmor: safeArmor,
      hpLost: 0,
      armorLost: 0,
      eliminated: safeHp === 0,
    };
  }

  let hpLost = safeDamage;
  let armorLost = 0;

  if (safeArmor > 0) {
    const absorbed = Math.min(safeArmor, Math.round(safeDamage * 0.4));
    armorLost = absorbed;
    hpLost = Math.max(1, safeDamage - absorbed);
  }

  const nextArmor = Math.max(0, safeArmor - armorLost);
  const nextHp = Math.max(0, safeHp - hpLost);

  return {
    nextHp,
    nextArmor,
    hpLost: safeHp - nextHp,
    armorLost: safeArmor - nextArmor,
    eliminated: nextHp === 0,
  };
}

/**
 * Mesafeye ve zorluk profiline göre bot atışının oyuncuya isabet etme olasılığını döndürür.
 */
export function computeBotHitProbability(
  difficulty: BotDifficultyId,
  distanceMeters: number,
): number {
  const profile: BotDifficultyProfile = BOT_DIFFICULTY_PROFILES[difficulty];
  const distFactor = Math.max(0.35, 1 - Math.max(0, distanceMeters - 10) * 0.015);
  return Math.max(0.08, Math.min(0.88, profile.hitChance * distFactor));
}

export function createInitialBotBrain(
  spawn: BotWaypoint,
  waypointIndex: number,
  difficulty: BotDifficultyId,
): BotBrainState {
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  return {
    state: 'patrol',
    hp: BOT_MAX_HP,
    maxHp: BOT_MAX_HP,
    x: spawn.x,
    z: spawn.z,
    yaw: 0,
    waypointIndex,
    reactionTimer: profile.reactionTimeSec,
    burstShotsRemaining: 0,
    burstShotTimer: 0,
    burstCooldownTimer: 0,
    strafeDirection: waypointIndex % 2 === 0 ? 1 : -1,
    strafeTimer: 1.1,
    respawnTimer: 0,
    deathAnimProgress: 0,
  };
}

/**
 * Saf bot durum makinesi adımı (Devriye -> Çatışma / Burst Ateş -> Ölüm -> Respawn).
 */
export function stepBotBrain(brain: BotBrainState, input: BotStepInput): BotStepResult {
  const dt = Math.max(0, Math.min(0.1, input.deltaSeconds));
  const profile = BOT_DIFFICULTY_PROFILES[input.difficulty];

  if (brain.state === 'dead') {
    brain.deathAnimProgress = Math.min(1, brain.deathAnimProgress + dt / 0.35);
    brain.respawnTimer -= dt;
    if (brain.respawnTimer <= 0) {
      return { shouldFire: false, shouldRespawn: true, state: 'dead' };
    }
    return { shouldFire: false, shouldRespawn: false, state: 'dead' };
  }

  const canEngage = input.hasLineOfSight && input.distanceToPlayer <= profile.sightRange;

  if (!canEngage) {
    brain.state = 'patrol';
    brain.reactionTimer = profile.reactionTimeSec;
    brain.burstShotsRemaining = 0;
    brain.burstShotTimer = 0;
    if (brain.burstCooldownTimer > 0) {
      brain.burstCooldownTimer = Math.max(0, brain.burstCooldownTimer - dt);
    }
    return { shouldFire: false, shouldRespawn: false, state: 'patrol' };
  }

  // Görüş hattı var -> Çatışma durumu
  if (brain.state !== 'combat') {
    brain.state = 'combat';
    brain.reactionTimer = profile.reactionTimeSec;
    brain.burstShotsRemaining = 0;
    brain.burstShotTimer = 0;
  }

  brain.strafeTimer -= dt;
  if (brain.strafeTimer <= 0) {
    brain.strafeDirection = brain.strafeDirection === 1 ? -1 : 1;
    brain.strafeTimer = 0.85 + (brain.waypointIndex % 3) * 0.2;
  }

  if (brain.reactionTimer > 0) {
    brain.reactionTimer = Math.max(0, brain.reactionTimer - dt);
    return { shouldFire: false, shouldRespawn: false, state: 'combat' };
  }

  let shouldFire = false;
  if (brain.burstShotsRemaining > 0) {
    brain.burstShotTimer -= dt;
    if (brain.burstShotTimer <= 0) {
      shouldFire = true;
      brain.burstShotsRemaining -= 1;
      brain.burstShotTimer = profile.burstIntervalSec;
      if (brain.burstShotsRemaining === 0) {
        brain.burstCooldownTimer = profile.burstCooldownSec;
      }
    }
  } else if (brain.burstCooldownTimer > 0) {
    brain.burstCooldownTimer = Math.max(0, brain.burstCooldownTimer - dt);
  } else {
    brain.burstShotsRemaining = profile.burstCount - 1;
    brain.burstShotTimer = profile.burstIntervalSec;
    shouldFire = true;
    if (brain.burstShotsRemaining === 0) {
      brain.burstCooldownTimer = profile.burstCooldownSec;
    }
  }

  return { shouldFire, shouldRespawn: false, state: 'combat' };
}
