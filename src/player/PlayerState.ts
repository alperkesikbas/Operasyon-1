import { PlayerConfig } from '../data/player.data';
import { InputState } from '../input/InputTypes';

export type MovementPosture = 'standing' | 'crouching';

/**
 * CS2 hareket kurallarının Babylon.js'ten bağımsız saf mantık hesapları.
 * Hızlı koşu (sprint) yoktur: normal hareket silah ağırlığına göre ölçeklenir,
 * Shift (walkSlow) sessiz yürüyüş, Ctrl/C (crouch) çömelme hızı uygular.
 */
export function resolveMoveSpeed(
  input: Pick<InputState, 'sprint' | 'walkSlow' | 'crouch'>,
  config: Pick<PlayerConfig, 'walkSpeed' | 'sprintSpeed' | 'slowWalkSpeed' | 'crouchSpeed'>,
  speedMultiplier: number = 1,
): number {
  const safeMult = Number.isFinite(speedMultiplier) ? Math.max(0.1, speedMultiplier) : 1;
  let baseSpeed = config.walkSpeed;
  if (input.crouch) {
    baseSpeed = config.crouchSpeed;
  } else if (input.walkSlow) {
    baseSpeed = config.slowWalkSpeed;
  }
  return baseSpeed * safeMult;
}

export function resolveTargetEyeHeight(
  crouch: boolean,
  config: Pick<PlayerConfig, 'standingEyeHeight' | 'crouchEyeHeight'>,
): number {
  return crouch ? config.crouchEyeHeight : config.standingEyeHeight;
}

export function clampPitch(pitchRadians: number, maxPitchRadians: number): number {
  if (!Number.isFinite(pitchRadians)) {
    return 0;
  }
  return Math.max(-maxPitchRadians, Math.min(maxPitchRadians, pitchRadians));
}
