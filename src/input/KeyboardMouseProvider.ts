import { WeaponSlot } from '../data/weapons';
import { IInputProvider, InputState } from './InputTypes';

export interface KeyboardMouseOptions {
  canvas: HTMLCanvasElement;
  onPointerLockChange?: (locked: boolean) => void;
}

/**
 * Masaüstü (PC) giriş sağlayıcısı (CS2 tuş mantığı):
 * - WASD ile normal koşu (silah ağırlığına göre), Shift/Alt ile sessiz yürüme, C/Ctrl ile çömelme, Space ile zıplama
 * - 1-2-3-4 ile silah seçimi, Q ile önceki silaha dönüş, R ile şarjör, Sağ Tık ile dürbün
 * - Canvas tıklamasıyla Pointer Lock + fare hareketiyle birinci şahıs bakışı
 */
export class KeyboardMouseProvider implements IInputProvider {
  private readonly canvas: HTMLCanvasElement;
  private readonly onPointerLockChange?: (locked: boolean) => void;
  private readonly pressedKeys = new Set<string>();

  private pendingLookX = 0;
  private pendingLookY = 0;
  private pendingJump = false;
  private pendingReload = false;
  private pendingWeaponSlot: WeaponSlot | null = null;
  private pendingPreviousWeapon = false;
  private pendingScopeToggle = false;
  private pendingInspect = false;
  private fireHeld = false;
  private pointerLocked = false;
  private paused = false;
  private disposed = false;

  private readonly onKeyDownBound: (event: KeyboardEvent) => void;
  private readonly onKeyUpBound: (event: KeyboardEvent) => void;
  private readonly onMouseMoveBound: (event: MouseEvent) => void;
  private readonly onMouseDownBound: (event: MouseEvent) => void;
  private readonly onMouseUpBound: (event: MouseEvent) => void;
  private readonly onContextMenuBound: (event: MouseEvent) => void;
  private readonly onCanvasClickBound: () => void;
  private readonly onPointerLockChangeBound: () => void;
  private readonly onWindowBlurBound: () => void;

  constructor(options: KeyboardMouseOptions) {
    this.canvas = options.canvas;
    this.onPointerLockChange = options.onPointerLockChange;

    this.onKeyDownBound = (event: KeyboardEvent) => {
      if (this.paused) {
        return;
      }
      if (!event.repeat) {
        if (event.code === 'Space') {
          this.pendingJump = true;
        } else if (event.code === 'KeyR') {
          this.pendingReload = true;
        } else if (event.code === 'Digit1') {
          this.pendingWeaponSlot = 1;
        } else if (event.code === 'Digit2') {
          this.pendingWeaponSlot = 2;
        } else if (event.code === 'Digit3') {
          this.pendingWeaponSlot = 3;
        } else if (event.code === 'Digit4') {
          this.pendingWeaponSlot = 4;
        } else if (event.code === 'KeyQ') {
          this.pendingPreviousWeapon = true;
        } else if (event.code === 'KeyF') {
          this.pendingInspect = true;
        }
      }
      this.pressedKeys.add(event.code);
    };

    this.onKeyUpBound = (event: KeyboardEvent) => {
      this.pressedKeys.delete(event.code);
    };

    this.onMouseMoveBound = (event: MouseEvent) => {
      if (this.paused || !this.pointerLocked) {
        return;
      }
      this.pendingLookX += event.movementX;
      this.pendingLookY += event.movementY;
    };

    this.onMouseDownBound = (event: MouseEvent) => {
      if (this.paused) {
        return;
      }
      if (event.button === 0 && this.pointerLocked) {
        this.fireHeld = true;
      }
      if (event.button === 2 && (this.pointerLocked || event.target === this.canvas)) {
        event.preventDefault();
        this.pendingScopeToggle = true;
      }
    };

    this.onMouseUpBound = (event: MouseEvent) => {
      if (event.button === 0) {
        this.fireHeld = false;
      }
    };

    this.onContextMenuBound = (event: MouseEvent) => {
      event.preventDefault();
    };

    this.onCanvasClickBound = () => {
      if (this.disposed || this.paused || this.pointerLocked) {
        return;
      }
      this.requestPointerLock();
    };

    this.onPointerLockChangeBound = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (!this.pointerLocked) {
        this.fireHeld = false;
      }
      this.onPointerLockChange?.(this.pointerLocked);
    };

    this.onWindowBlurBound = () => {
      this.pressedKeys.clear();
      this.pendingLookX = 0;
      this.pendingLookY = 0;
      this.pendingJump = false;
      this.pendingReload = false;
      this.pendingWeaponSlot = null;
      this.pendingPreviousWeapon = false;
      this.pendingScopeToggle = false;
      this.pendingInspect = false;
      this.fireHeld = false;
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    this.canvas.addEventListener('click', this.onCanvasClickBound);
    this.canvas.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  /**
   * Ayarlar paneli açıkken kamera dönmesini, ateş etmeyi ve silah değişimini duraklatır.
   */
  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.onWindowBlurBound();
    }
  }

  public requestPointerLock(): void {
    if (this.disposed || this.paused || this.pointerLocked) {
      return;
    }
    if (typeof this.canvas.requestPointerLock === 'function') {
      try {
        this.canvas.requestPointerLock();
      } catch {
        // Pointer Lock kullanıcı etkileşimi gerektiren ortamlarda sessizce atlanır
      }
    }
  }

  public sample(out: InputState): void {
    if (this.paused) {
      out.moveX = 0;
      out.moveY = 0;
      out.lookDeltaX = 0;
      out.lookDeltaY = 0;
      out.sprint = false;
      out.walkSlow = false;
      out.crouch = false;
      out.jump = false;
      out.fire = false;
      out.reload = false;
      out.weaponSlot = null;
      out.previousWeapon = false;
      out.scopeToggle = false;
      out.inspect = false;
      return;
    }
    let moveX = 0;
    let moveY = 0;

    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) {
      moveY += 1;
    }
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) {
      moveY -= 1;
    }
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) {
      moveX += 1;
    }
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) {
      moveX -= 1;
    }

    out.moveX = moveX;
    out.moveY = moveY;
    out.lookDeltaX = this.pendingLookX;
    out.lookDeltaY = this.pendingLookY;
    out.sprint = false;
    out.walkSlow =
      this.pressedKeys.has('ShiftLeft') ||
      this.pressedKeys.has('ShiftRight') ||
      this.pressedKeys.has('AltLeft') ||
      this.pressedKeys.has('AltRight');
    out.crouch =
      this.pressedKeys.has('KeyC') ||
      this.pressedKeys.has('ControlLeft') ||
      this.pressedKeys.has('ControlRight');
    out.jump = this.pendingJump;
    out.fire = this.fireHeld;
    out.reload = this.pendingReload;
    out.weaponSlot = this.pendingWeaponSlot;
    out.previousWeapon = this.pendingPreviousWeapon;
    out.scopeToggle = this.pendingScopeToggle;
    out.inspect = this.pendingInspect;
  }

  public resetFrameDeltas(): void {
    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingJump = false;
    this.pendingReload = false;
    this.pendingWeaponSlot = null;
    this.pendingPreviousWeapon = false;
    this.pendingScopeToggle = false;
    this.pendingInspect = false;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    this.canvas.removeEventListener('click', this.onCanvasClickBound);
    this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.pressedKeys.clear();
  }
}
