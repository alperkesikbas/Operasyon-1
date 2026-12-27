export interface PlayerConfig {
  spawnPosition: { x: number; y: number; z: number };
  spawnTarget: { x: number; y: number; z: number };
  walkSpeed: number;
  sprintSpeed: number;
  slowWalkSpeed: number;
  crouchSpeed: number;
  standingEyeHeight: number;
  crouchEyeHeight: number;
  crouchTransitionSpeed: number;
  ellipsoid: { x: number; y: number; z: number };
  gravityPerFrame: number;
  jumpImpulse: number;
  mouseSensitivity: number;
  touchLookSensitivity: number;
  maxPitchRadians: number;
  fovRadians: number;
}

/**
 * Kum Hisarı haritası ölçeğine (68m x 68m, 3.6m-4.6m kemerler) uygun FPS oyuncu ayarları.
 */
export const DEFAULT_PLAYER_CONFIG: PlayerConfig = {
  // Mid avlusunun güneyinde, önünde engel bulunmayan açık başlangıç noktası
  spawnPosition: { x: 0, y: 1.75, z: -10.5 },
  spawnTarget: { x: 0, y: 1.65, z: 10 },
  // CS2 hareket mantığı: hızlı koşu (sprint) yok; normal hareket silah ağırlığına göre ölçeklenir
  walkSpeed: 5.6,
  sprintSpeed: 5.6,
  slowWalkSpeed: 2.75,
  crouchSpeed: 2.05,
  standingEyeHeight: 1.7,
  crouchEyeHeight: 1.12,
  crouchTransitionSpeed: 10,
  ellipsoid: { x: 0.42, y: 0.85, z: 0.42 },
  gravityPerFrame: -0.38,
  jumpImpulse: 6.4,
  mouseSensitivity: 0.0022,
  touchLookSensitivity: 0.0042,
  maxPitchRadians: (80 * Math.PI) / 180,
  fovRadians: 1.05,
};
