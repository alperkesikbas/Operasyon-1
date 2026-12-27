import { WeaponSlot } from '../data/weapons';

/**
 * Mobil ve PC kontrollerinin ortak çıktı sözleşmesi.
 * Oyuncu kontrolcüsü girdinin dokunmatikten mi klavyeden mi geldiğini bilmez.
 */
export interface InputState {
  moveX: number; // -1 (sol) .. +1 (sağ)
  moveY: number; // -1 (geri) .. +1 (ileri)
  lookDeltaX: number; // Yatay bakış değişimi (piksel)
  lookDeltaY: number; // Dikey bakış değişimi (piksel)
  sprint: boolean;
  walkSlow: boolean;
  crouch: boolean;
  jump: boolean;
  fire: boolean;
  reload: boolean;
  weaponSlot: WeaponSlot | null;
  switchWeapon: boolean;
  previousWeapon: boolean;
  scopeToggle: boolean;
  inspect?: boolean;
}

export interface IInputProvider {
  sample(out: InputState): void;
  resetFrameDeltas(): void;
  dispose(): void;
}

export function createEmptyInputState(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    sprint: false,
    walkSlow: false,
    crouch: false,
    jump: false,
    fire: false,
    reload: false,
    weaponSlot: null,
    switchWeapon: false,
    previousWeapon: false,
    scopeToggle: false,
    inspect: false,
  };
}
