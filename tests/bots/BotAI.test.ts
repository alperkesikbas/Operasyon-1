import { describe, expect, it } from 'vitest';
import {
  BOT_COLLISION_RADIUS,
  BOT_RESPAWN_DELAY_SEC,
  KUMKALE_BOT_WAYPOINTS,
  computeBotHitProbability,
  computePlayerDamage,
  createInitialBotBrain,
  isPointClearOfColliders,
  selectSafeRespawnPoint,
  stepBotBrain,
} from '../../src/bots/BotAI';
import {
  BOT_DIFFICULTY_PROFILES,
  DEFAULT_BOT_COUNT,
  MAX_BOT_COUNT,
  MIN_BOT_COUNT,
  clampBotCount,
  normalizeMatchSetup,
} from '../../src/data/botConfig.data';
import { DESERT_MAP_DATA } from '../../src/data/desertMap.data';

describe('BotConfig & MatchSetup', () => {
  it('clamps bot count to 1..5 and normalizes invalid setup values', () => {
    expect(clampBotCount(0)).toBe(MIN_BOT_COUNT);
    expect(clampBotCount(9)).toBe(MAX_BOT_COUNT);
    expect(clampBotCount(Number.NaN)).toBe(DEFAULT_BOT_COUNT);

    expect(normalizeMatchSetup({ mode: 'range', botCount: 4, difficulty: 'hard' })).toEqual({
      mode: 'range',
      botCount: 4,
      difficulty: 'hard',
    });

    expect(normalizeMatchSetup(null)).toEqual({
      mode: 'bots',
      botCount: DEFAULT_BOT_COUNT,
      difficulty: 'medium',
    });
  });

  it('scales difficulty profiles monotonically from easy -> medium -> hard', () => {
    const { easy, medium, hard } = BOT_DIFFICULTY_PROFILES;
    expect(easy.damagePerHit).toBeLessThan(medium.damagePerHit);
    expect(medium.damagePerHit).toBeLessThan(hard.damagePerHit);
    expect(easy.reactionTimeSec).toBeGreaterThan(medium.reactionTimeSec);
    expect(medium.reactionTimeSec).toBeGreaterThan(hard.reactionTimeSec);

    expect(computeBotHitProbability('easy', 15)).toBeLessThan(
      computeBotHitProbability('medium', 15),
    );
    expect(computeBotHitProbability('medium', 15)).toBeLessThan(
      computeBotHitProbability('hard', 15),
    );
    expect(computeBotHitProbability('medium', 35)).toBeLessThan(
      computeBotHitProbability('medium', 10),
    );
  });
});

describe('BotAI safe spawn & collider checks', () => {
  it('ensures every Kumkale bot waypoint is clear of map wall/crate colliders', () => {
    expect(KUMKALE_BOT_WAYPOINTS.length).toBeGreaterThanOrEqual(8);
    for (const wp of KUMKALE_BOT_WAYPOINTS) {
      const clear = isPointClearOfColliders(
        wp.x,
        wp.z,
        BOT_COLLISION_RADIUS,
        DESERT_MAP_DATA.blocks,
      );
      expect(clear, `Waypoint ${wp.id} (${wp.x}, ${wp.z}) overlaps a collider`).toBe(true);
    }
  });

  it('selects a safe respawn point far from the player and avoiding occupied bots', () => {
    const playerX = 0;
    const playerZ = -20;
    const chosen = selectSafeRespawnPoint(
      KUMKALE_BOT_WAYPOINTS,
      playerX,
      playerZ,
      [{ x: 24, z: 14 }],
      14,
    );
    const distToPlayer = Math.hypot(chosen.x - playerX, chosen.z - playerZ);
    expect(distToPlayer).toBeGreaterThanOrEqual(14);
    expect(chosen.x === 24 && chosen.z === 14).toBe(false);
  });
});

describe('BotAI state machine & player damage', () => {
  it('transitions patrol -> combat (with reaction delay + burst) -> dead -> respawn', () => {
    const spawn = KUMKALE_BOT_WAYPOINTS[0]!;
    const brain = createInitialBotBrain(spawn, 0, 'medium');

    // No line of sight -> stays in patrol and never fires
    const patrolStep = stepBotBrain(brain, {
      deltaSeconds: 0.1,
      hasLineOfSight: false,
      distanceToPlayer: 12,
      difficulty: 'medium',
    });
    expect(patrolStep.state).toBe('patrol');
    expect(patrolStep.shouldFire).toBe(false);

    // Line of sight acquired -> enters combat, waits reactionTime before firing
    const firstSight = stepBotBrain(brain, {
      deltaSeconds: 0.1,
      hasLineOfSight: true,
      distanceToPlayer: 15,
      difficulty: 'medium',
    });
    expect(firstSight.state).toBe('combat');
    expect(firstSight.shouldFire).toBe(false);

    // Advance past reaction time -> fires burst
    let firedCount = 0;
    for (let i = 0; i < 12; i += 1) {
      const step = stepBotBrain(brain, {
        deltaSeconds: 0.1,
        hasLineOfSight: true,
        distanceToPlayer: 15,
        difficulty: 'medium',
      });
      if (step.shouldFire) {
        firedCount += 1;
      }
    }
    expect(firedCount).toBeGreaterThanOrEqual(2);

    // Simulate death -> waits respawn delay -> triggers respawn
    brain.state = 'dead';
    brain.hp = 0;
    brain.respawnTimer = BOT_RESPAWN_DELAY_SEC;
    brain.deathAnimProgress = 0;

    let respawned = false;
    for (let i = 0; i < 40; i += 1) {
      const step = stepBotBrain(brain, {
        deltaSeconds: 0.1,
        hasLineOfSight: false,
        distanceToPlayer: 20,
        difficulty: 'medium',
      });
      if (step.shouldRespawn) {
        respawned = true;
        break;
      }
    }
    expect(respawned).toBe(true);
    expect(brain.deathAnimProgress).toBe(1);
  });

  it('computes player damage with armor absorption and elimination', () => {
    const hit1 = computePlayerDamage(20, 100, 100);
    expect(hit1.armorLost).toBe(8);
    expect(hit1.hpLost).toBe(12);
    expect(hit1.nextArmor).toBe(92);
    expect(hit1.nextHp).toBe(88);
    expect(hit1.eliminated).toBe(false);

    const lethal = computePlayerDamage(50, 15, 0);
    expect(lethal.nextHp).toBe(0);
    expect(lethal.eliminated).toBe(true);
  });
});
