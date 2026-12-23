import { PlayerConfig } from '../data/player.data';
import { InputState } from '../input/InputTypes';

export type MovementPosture = 'standing' | 'crouching';

/**
 * Oyuncu hareket kurallarının Babylon.js'ten bağımsız saf mantık hesapları.
 * Birim testlerle (Vitest) doğrudan doğrulanabilir.
 */
export function resolveMoveSpeed(
  input: Pick<InputState, 'sprint' | 'walkSlow' | 'crouch'>,
  config: Pick<PlayerConfig, 'walkSpeed' | 'sprintSpeed' | 'slowWalkSpeed' | 'crouchSpeed'>,
): number {
  if (input.crouch) {
    return config.crouchSpeed;
  }
  if (input.walkSlow) {
    return config.slowWalkSpeed;
  }
  if (input.sprint) {
    return config.sprintSpeed;
  }
  return config.walkSpeed;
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
