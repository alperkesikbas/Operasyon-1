import { IInputProvider, InputState } from './InputTypes';

export interface KeyboardMouseOptions {
  canvas: HTMLCanvasElement;
  onPointerLockChange?: (locked: boolean) => void;
}

/**
 * Masaüstü (PC) giriş sağlayıcısı:
 * - WASD ile hareket, Shift ile koşma, Alt ile yavaş yürüme, C/Ctrl ile çömelme, Space ile zıplama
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
  private pendingWeaponSlot: 1 | 2 | null = null;
  private fireHeld = false;
  private pointerLocked = false;
  private disposed = false;

  private readonly onKeyDownBound: (event: KeyboardEvent) => void;
  private readonly onKeyUpBound: (event: KeyboardEvent) => void;
  private readonly onMouseMoveBound: (event: MouseEvent) => void;
  private readonly onMouseDownBound: (event: MouseEvent) => void;
  private readonly onMouseUpBound: (event: MouseEvent) => void;
  private readonly onCanvasClickBound: () => void;
  private readonly onPointerLockChangeBound: () => void;
  private readonly onWindowBlurBound: () => void;

  constructor(options: KeyboardMouseOptions) {
    this.canvas = options.canvas;
    this.onPointerLockChange = options.onPointerLockChange;

    this.onKeyDownBound = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !event.repeat) {
        this.pendingJump = true;
      }
      if (event.code === 'KeyR' && !event.repeat) {
        this.pendingReload = true;
      }
      if (event.code === 'Digit1' && !event.repeat) {
        this.pendingWeaponSlot = 1;
      }
      if (event.code === 'Digit2' && !event.repeat) {
        this.pendingWeaponSlot = 2;
      }
      this.pressedKeys.add(event.code);
    };

    this.onKeyUpBound = (event: KeyboardEvent) => {
      this.pressedKeys.delete(event.code);
    };

    this.onMouseMoveBound = (event: MouseEvent) => {
      if (!this.pointerLocked) {
        return;
      }
      this.pendingLookX += event.movementX;
      this.pendingLookY += event.movementY;
    };

    this.onMouseDownBound = (event: MouseEvent) => {
      if (event.button === 0 && this.pointerLocked) {
        this.fireHeld = true;
      }
    };

    this.onMouseUpBound = (event: MouseEvent) => {
      if (event.button === 0) {
        this.fireHeld = false;
      }
    };

    this.onCanvasClickBound = () => {
      if (this.disposed || this.pointerLocked) {
        return;
      }
      if (typeof this.canvas.requestPointerLock === 'function') {
        try {
          this.canvas.requestPointerLock();
        } catch {
          // Pointer Lock kullanıcı etkileşimi gerektiren bazı ortamlarda reddedilebilir
        }
      }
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
      this.fireHeld = false;
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    this.canvas.addEventListener('click', this.onCanvasClickBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public sample(out: InputState): void {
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
    out.sprint = this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
    out.walkSlow = this.pressedKeys.has('AltLeft') || this.pressedKeys.has('AltRight');
    out.crouch =
      this.pressedKeys.has('KeyC') ||
      this.pressedKeys.has('ControlLeft') ||
      this.pressedKeys.has('ControlRight');
    out.jump = this.pendingJump;
    out.fire = this.fireHeld;
    out.reload = this.pendingReload;
    out.weaponSlot = this.pendingWeaponSlot;
  }

  public resetFrameDeltas(): void {
    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingJump = false;
    this.pendingReload = false;
    this.pendingWeaponSlot = null;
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
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.pressedKeys.clear();
  }
}
