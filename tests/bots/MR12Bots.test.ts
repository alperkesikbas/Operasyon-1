import { describe, expect, it } from 'vitest';
import {
  BOT_COLLISION_RADIUS,
  KUMKALE_BOT_WAYPOINTS,
  KUMKALE_CT_SPAWNS,
  KUMKALE_T_SPAWNS,
  canDamageTargetSide,
  computeBotHitProbability,
  computePlayerDamage,
  createInitialBotBrain,
  isPointClearOfColliders,
  stepBotBrain,
} from '../../src/bots/BotAI';
import {
  BOT_DIFFICULTY_PROFILES,
  DEFAULT_TEAM_SIZE,
  normalizeMatchSetup,
  normalizeTeamSize,
} from '../../src/data/botConfig.data';
import { DESERT_MAP_DATA } from '../../src/data/desertMap.data';
import {
  MR12MatchState,
  MR12StepEvent,
  MR12_FREEZE_SEC,
  MR12_HALFTIME_SEC,
  MR12_ROUND_END_SEC,
  MR12_ROUND_SEC,
  MR12_WIN_SCORE,
} from '../../src/match/MR12MatchState';

function advanceSeconds(
  match: MR12MatchState,
  totalSec: number,
  alive: { aliveT: number; aliveCT: number },
): MR12StepEvent {
  let lastEvent: MR12StepEvent = {};
  const steps = Math.ceil(totalSec / 0.2);
  const dt = totalSec / steps;
  for (let i = 0; i < steps; i += 1) {
    const ev = match.update(dt, alive);
    if (Object.keys(ev).length > 0) {
      lastEvent = ev;
    }
  }
  return lastEvent;
}

describe('BotConfig & MR12 Setup', () => {
  it('normalizes team size (3v3..5v5), side (T/CT), difficulty, and mode', () => {
    expect(normalizeTeamSize(2)).toBe(3);
    expect(normalizeTeamSize(4)).toBe(4);
    expect(normalizeTeamSize(9)).toBe(5);
    expect(normalizeMatchSetup(null)).toEqual({
      mode: 'bots_mr12',
      difficulty: 'medium',
      startingSide: 'CT',
      teamSize: DEFAULT_TEAM_SIZE,
    });
    expect(
      normalizeMatchSetup({
        mode: 'range',
        difficulty: 'hard',
        startingSide: 'T',
        teamSize: 3,
      }),
    ).toEqual({
      mode: 'range',
      difficulty: 'hard',
      startingSide: 'T',
      teamSize: 3,
    });
  });

  it('scales difficulty profiles and hit probability monotonically', () => {
    const { easy, medium, hard } = BOT_DIFFICULTY_PROFILES;
    expect(easy.damagePerHit).toBeLessThan(medium.damagePerHit);
    expect(medium.damagePerHit).toBeLessThan(hard.damagePerHit);
    expect(easy.reactionTimeSec).toBeGreaterThan(medium.reactionTimeSec);
    expect(medium.reactionTimeSec).toBeGreaterThan(hard.reactionTimeSec);

    expect(computeBotHitProbability('easy', 16)).toBeLessThan(
      computeBotHitProbability('medium', 16),
    );
    expect(computeBotHitProbability('medium', 16)).toBeLessThan(
      computeBotHitProbability('hard', 16),
    );
  });
});

describe('BotAI safe spawns, friendly fire & state transitions', () => {
  it('verifies all T spawns, CT spawns, and patrol waypoints are clear of Kumkale colliders', () => {
    expect(KUMKALE_T_SPAWNS).toHaveLength(5);
    expect(KUMKALE_CT_SPAWNS).toHaveLength(5);

    for (const wp of [...KUMKALE_T_SPAWNS, ...KUMKALE_CT_SPAWNS, ...KUMKALE_BOT_WAYPOINTS]) {
      const clear = isPointClearOfColliders(
        wp.x,
        wp.z,
        BOT_COLLISION_RADIUS,
        DESERT_MAP_DATA.blocks,
      );
      expect(clear, `Spawn/Waypoint ${wp.id} (${wp.x}, ${wp.z}) collides with map`).toBe(true);
    }
  });

  it('disables friendly fire and computes player armor/HP damage', () => {
    expect(canDamageTargetSide('CT', 'CT')).toBe(false);
    expect(canDamageTargetSide('T', 'T')).toBe(false);
    expect(canDamageTargetSide('CT', 'T')).toBe(true);
    expect(canDamageTargetSide('T', 'CT')).toBe(true);

    const hit = computePlayerDamage(20, 100, 100);
    expect(hit.armorLost).toBe(8);
    expect(hit.hpLost).toBe(12);
    expect(hit.nextHp).toBe(88);
    expect(hit.nextArmor).toBe(92);
    expect(hit.eliminated).toBe(false);

    const lethal = computePlayerDamage(40, 10, 0);
    expect(lethal.nextHp).toBe(0);
    expect(lethal.eliminated).toBe(true);
  });

  it('transitions freeze -> patrol -> combat (burst after reaction) -> dead', () => {
    const brain = createInitialBotBrain(KUMKALE_CT_SPAWNS[0]!, 0, 'medium');

    const freezeStep = stepBotBrain(brain, {
      deltaSeconds: 0.1,
      isFreezeTime: true,
      hasLineOfSight: true,
      distanceToTarget: 10,
      difficulty: 'medium',
    });
    expect(freezeStep.state).toBe('freeze');
    expect(freezeStep.shouldFire).toBe(false);

    const patrolStep = stepBotBrain(brain, {
      deltaSeconds: 0.1,
      isFreezeTime: false,
      hasLineOfSight: false,
      distanceToTarget: 15,
      difficulty: 'medium',
    });
    expect(patrolStep.state).toBe('patrol');
    expect(patrolStep.shouldFire).toBe(false);

    let fired = 0;
    for (let i = 0; i < 12; i += 1) {
      const step = stepBotBrain(brain, {
        deltaSeconds: 0.1,
        isFreezeTime: false,
        hasLineOfSight: true,
        distanceToTarget: 14,
        difficulty: 'medium',
      });
      expect(step.state).toBe('combat');
      if (step.shouldFire) {
        fired += 1;
      }
    }
    expect(fired).toBeGreaterThanOrEqual(2);

    brain.state = 'dead';
    brain.hp = 0;
    for (let i = 0; i < 5; i += 1) {
      const deadStep = stepBotBrain(brain, {
        deltaSeconds: 0.1,
        isFreezeTime: false,
        hasLineOfSight: true,
        distanceToTarget: 5,
        difficulty: 'medium',
      });
      expect(deadStep.state).toBe('dead');
      expect(deadStep.shouldFire).toBe(false);
    }
    expect(brain.deathAnimProgress).toBe(1);
  });
});

describe('MR12MatchState (12-round side swap & 13-round win)', () => {
  it('swaps T/CT sides automatically after 12 rounds and preserves squad scores', () => {
    const match = new MR12MatchState('CT');

    // Player starts as CT: win 8 rounds, lose 4 rounds -> total 12 rounds (CT 8 : 4 T)
    for (let r = 1; r <= 12; r += 1) {
      advanceSeconds(match, MR12_FREEZE_SEC + 0.05, { aliveT: 5, aliveCT: 5 });
      expect(match.getSnapshot().phase).toBe('live');

      const ctWins = r <= 8;
      const endEv = match.update(0.1, ctWins ? { aliveT: 0, aliveCT: 3 } : { aliveT: 2, aliveCT: 0 });
      expect(endEv.roundEnded?.winnerSide).toBe(ctWins ? 'CT' : 'T');

      const postEnd = advanceSeconds(match, MR12_ROUND_END_SEC + 0.05, { aliveT: 0, aliveCT: 0 });
      if (r === 12) {
        expect(postEnd.halftimeStarted).toBe(true);
        expect(match.getSnapshot().phase).toBe('halftime');
      }
    }

    const beforeSwap = match.getSnapshot();
    expect(beforeSwap.playerSide).toBe('CT');
    expect(beforeSwap.scoreCT).toBe(8);
    expect(beforeSwap.scoreT).toBe(4);

    // Finish halftime -> sides swap: Player becomes T with 8 points, Enemy becomes CT with 4 points
    const swapEvent = advanceSeconds(match, MR12_HALFTIME_SEC + 0.05, { aliveT: 5, aliveCT: 5 });
    expect(swapEvent.sidesSwapped).toBe(true);
    expect(swapEvent.roundStarted).toBe(true);

    const afterSwap = match.getSnapshot();
    expect(afterSwap.halftimeSwapped).toBe(true);
    expect(afterSwap.roundNumber).toBe(13);
    expect(afterSwap.playerSide).toBe('T');
    expect(afterSwap.scoreT).toBe(8);
    expect(afterSwap.scoreCT).toBe(4);
  });

  it('ends the match immediately when a team reaches 13 rounds', () => {
    const match = new MR12MatchState('T');

    // Win 12 rounds as T (12-0), swap to CT, win 1 more round as CT (13-0)
    for (let r = 1; r <= 12; r += 1) {
      advanceSeconds(match, MR12_FREEZE_SEC + 0.05, { aliveT: 5, aliveCT: 5 });
      match.update(0.1, { aliveT: 4, aliveCT: 0 });
      advanceSeconds(match, MR12_ROUND_END_SEC + 0.05, { aliveT: 4, aliveCT: 0 });
    }
    advanceSeconds(match, MR12_HALFTIME_SEC + 0.05, { aliveT: 5, aliveCT: 5 });
    expect(match.getSnapshot().playerSide).toBe('CT');
    expect(match.getSnapshot().scoreCT).toBe(12);

    // Round 13: Player (now CT) wins by timeout -> 13-0 match victory
    advanceSeconds(match, MR12_FREEZE_SEC + 0.05, { aliveT: 5, aliveCT: 5 });
    const winEv = advanceSeconds(match, MR12_ROUND_SEC + 0.1, { aliveT: 2, aliveCT: 2 });
    expect(winEv.matchEnded?.playerWon).toBe(true);
    expect(winEv.matchEnded?.winnerSide).toBe('CT');
    expect(match.getSnapshot().phase).toBe('match_end');
    expect(match.getSnapshot().scoreCT).toBe(MR12_WIN_SCORE);
  });
});
