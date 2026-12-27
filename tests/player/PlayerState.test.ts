import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAYER_CONFIG } from '../../src/data/player.data';
import {
  clampPitch,
  resolveMoveSpeed,
  resolveTargetEyeHeight,
} from '../../src/player/PlayerState';

describe('PlayerState', () => {
  it('CS2 hareket kurallarını uygular (hızlı koşu yok; çömelme < sessiz yürüme < normal hareket)', () => {
    expect(
      resolveMoveSpeed({ sprint: false, walkSlow: false, crouch: false }, DEFAULT_PLAYER_CONFIG),
    ).toBe(DEFAULT_PLAYER_CONFIG.walkSpeed);

    // CS2 mantığı: sprint bayrağı hızı walkSpeed üstüne çıkarmaz
    expect(
      resolveMoveSpeed({ sprint: true, walkSlow: false, crouch: false }, DEFAULT_PLAYER_CONFIG),
    ).toBe(DEFAULT_PLAYER_CONFIG.walkSpeed);

    expect(
      resolveMoveSpeed({ sprint: true, walkSlow: true, crouch: false }, DEFAULT_PLAYER_CONFIG),
    ).toBe(DEFAULT_PLAYER_CONFIG.slowWalkSpeed);

    expect(
      resolveMoveSpeed({ sprint: true, walkSlow: false, crouch: true }, DEFAULT_PLAYER_CONFIG),
    ).toBe(DEFAULT_PLAYER_CONFIG.crouchSpeed);

    expect(DEFAULT_PLAYER_CONFIG.crouchSpeed).toBeLessThan(DEFAULT_PLAYER_CONFIG.slowWalkSpeed);
    expect(DEFAULT_PLAYER_CONFIG.slowWalkSpeed).toBeLessThan(DEFAULT_PLAYER_CONFIG.walkSpeed);

    expect(
      resolveMoveSpeed({ sprint: false, walkSlow: false, crouch: false }, DEFAULT_PLAYER_CONFIG, 1.12),
    ).toBeCloseTo(DEFAULT_PLAYER_CONFIG.walkSpeed * 1.12);

    expect(
      resolveMoveSpeed({ sprint: false, walkSlow: false, crouch: false }, DEFAULT_PLAYER_CONFIG, 0.5),
    ).toBeCloseTo(DEFAULT_PLAYER_CONFIG.walkSpeed * 0.5);
  });

  it('çömelme durumuna göre hedef göz hizasını döndürür', () => {
    expect(resolveTargetEyeHeight(false, DEFAULT_PLAYER_CONFIG)).toBe(
      DEFAULT_PLAYER_CONFIG.standingEyeHeight,
    );
    expect(resolveTargetEyeHeight(true, DEFAULT_PLAYER_CONFIG)).toBe(
      DEFAULT_PLAYER_CONFIG.crouchEyeHeight,
    );
  });

  it('kamera dikey açısını (pitch) güvenli aralıkta sınırlar', () => {
    const limit = DEFAULT_PLAYER_CONFIG.maxPitchRadians;
    expect(clampPitch(Math.PI, limit)).toBeCloseTo(limit);
    expect(clampPitch(-Math.PI, limit)).toBeCloseTo(-limit);
    expect(clampPitch(0.4, limit)).toBeCloseTo(0.4);
    expect(clampPitch(Number.NaN, limit)).toBe(0);
  });
});
