import { WeaponSlot } from '../data/weapons';
import { IInputProvider, InputState } from './InputTypes';
import { computeJoystickVector } from './TouchInputMath';

export interface TouchWeaponSlotButton {
  slot: WeaponSlot;
  element: HTMLElement;
}

export interface TouchControlElements {
  joystickZone: HTMLElement;
  joystickKnob: HTMLElement;
  lookZone: HTMLElement;
  jumpButton: HTMLElement;
  crouchButton: HTMLElement;
  fireButton: HTMLElement;
  reloadButton: HTMLElement;
  scopeButton: HTMLElement;
  weaponSlotButtons: TouchWeaponSlotButton[];
}

const JOYSTICK_MAX_RADIUS = 46;
const JOYSTICK_DEADZONE = 0.14;
const JOYSTICK_SLOW_THRESHOLD = 0.45;

/**
 * Mobil çoklu dokunma (Multi-Touch) giriş sağlayıcısı:
 * - Sol alttaki sanal joystick yalnızca kendi joystickPointerId parmağını takip eder.
 * - Sağ kamera sürükleme alanı yalnızca kendi lookPointerId parmağını takip eder.
 * - ATEŞ butonu kendi firePointerId parmağını takip eder; ateş ederken hareket ve nişan sapmaz.
 * - 4 slotlu silah seçici ve DÜRBÜN butonu bağımsız dokunuşlarla çalışır.
 */
export class TouchInputProvider implements IInputProvider {
  private readonly elements: TouchControlElements;

  private joystickPointerId: number | null = null;
  private joystickOriginX = 0;
  private joystickOriginY = 0;
  private moveX = 0;
  private moveY = 0;
  private joystickMagnitude = 0;

  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private pendingLookX = 0;
  private pendingLookY = 0;

  private firePointerId: number | null = null;
  private crouchActive = false;
  private pendingJump = false;
  private pendingReload = false;
  private pendingScopeToggle = false;
  private pendingWeaponSlot: WeaponSlot | null = null;
  private paused = false;
  private disposed = false;

  private readonly onJoystickDownBound: (e: PointerEvent) => void;
  private readonly onLookDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onJumpDownBound: (e: PointerEvent) => void;
  private readonly onCrouchDownBound: (e: PointerEvent) => void;
  private readonly onFireDownBound: (e: PointerEvent) => void;
  private readonly onReloadDownBound: (e: PointerEvent) => void;
  private readonly onScopeDownBound: (e: PointerEvent) => void;
  private readonly slotListeners: Array<{
    element: HTMLElement;
    handler: (e: PointerEvent) => void;
  }> = [];

  constructor(elements: TouchControlElements) {
    this.elements = elements;

    this.onJoystickDownBound = (event: PointerEvent) => {
      if (this.paused || this.joystickPointerId !== null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();

      this.joystickPointerId = event.pointerId;
      const rect = this.elements.joystickZone.getBoundingClientRect();
      this.joystickOriginX = rect.left + rect.width / 2;
      this.joystickOriginY = rect.top + rect.height / 2;

      if (typeof this.elements.joystickZone.setPointerCapture === 'function') {
        try {
          this.elements.joystickZone.setPointerCapture(event.pointerId);
        } catch {
          // Emülasyon ortamlarında pointer capture desteklenmeyebilir
        }
      }

      this.updateJoystick(event.clientX, event.clientY);
    };

    this.onLookDownBound = (event: PointerEvent) => {
      if (
        this.paused ||
        this.lookPointerId !== null ||
        event.pointerId === this.joystickPointerId ||
        event.pointerId === this.firePointerId
      ) {
        return;
      }
      event.preventDefault();
      this.lookPointerId = event.pointerId;
      this.lastLookX = event.clientX;
      this.lastLookY = event.clientY;

      if (typeof this.elements.lookZone.setPointerCapture === 'function') {
        try {
          this.elements.lookZone.setPointerCapture(event.pointerId);
        } catch {
          // Emülasyon ortamlarında pointer capture desteklenmeyebilir
        }
      }
    };

    this.onFireDownBound = (event: PointerEvent) => {
      if (this.paused || this.firePointerId !== null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.firePointerId = event.pointerId;
      this.elements.fireButton.classList.add('active');
    };

    this.onPointerMoveBound = (event: PointerEvent) => {
      if (this.paused) {
        return;
      }
      if (event.pointerId === this.joystickPointerId) {
        event.preventDefault();
        this.updateJoystick(event.clientX, event.clientY);
        return;
      }

      if (event.pointerId === this.lookPointerId) {
        event.preventDefault();
        const dx = event.clientX - this.lastLookX;
        const dy = event.clientY - this.lastLookY;
        this.lastLookX = event.clientX;
        this.lastLookY = event.clientY;
        this.pendingLookX += dx;
        this.pendingLookY += dy;
      }
    };

    this.onPointerUpBound = (event: PointerEvent) => {
      if (event.pointerId === this.joystickPointerId) {
        this.resetJoystick();
      }
      if (event.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
      if (event.pointerId === this.firePointerId) {
        this.firePointerId = null;
        this.elements.fireButton.classList.remove('active');
      }
    };

    this.onJumpDownBound = (event: PointerEvent) => {
      if (this.paused) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.pendingJump = true;
    };

    this.onCrouchDownBound = (event: PointerEvent) => {
      if (this.paused) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.crouchActive = !this.crouchActive;
      this.elements.crouchButton.classList.toggle('active', this.crouchActive);
    };

    this.onReloadDownBound = (event: PointerEvent) => {
      if (this.paused) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.pendingReload = true;
    };

    this.onScopeDownBound = (event: PointerEvent) => {
      if (this.paused) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.pendingScopeToggle = true;
    };

    this.elements.joystickZone.addEventListener('pointerdown', this.onJoystickDownBound);
    this.elements.lookZone.addEventListener('pointerdown', this.onLookDownBound);
    this.elements.jumpButton.addEventListener('pointerdown', this.onJumpDownBound);
    this.elements.crouchButton.addEventListener('pointerdown', this.onCrouchDownBound);
    this.elements.fireButton.addEventListener('pointerdown', this.onFireDownBound);
    this.elements.reloadButton.addEventListener('pointerdown', this.onReloadDownBound);
    this.elements.scopeButton.addEventListener('pointerdown', this.onScopeDownBound);

    for (const item of this.elements.weaponSlotButtons) {
      const handler = (event: PointerEvent) => {
        if (this.paused) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.pendingWeaponSlot = item.slot;
      };
      item.element.addEventListener('pointerdown', handler);
      this.slotListeners.push({ element: item.element, handler });
    }

    window.addEventListener('pointermove', this.onPointerMoveBound, { passive: false });
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
  }

  /**
   * Ayarlar paneli veya HUD düzenleme modu açıkken dokunmatik girişleri duraklatır.
   */
  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.resetJoystick();
      this.lookPointerId = null;
      this.firePointerId = null;
      this.elements.fireButton.classList.remove('active');
      this.resetFrameDeltas();
    }
  }

  public sample(out: InputState): void {
    if (this.paused) {
      out.moveX = 0;
      out.moveY = 0;
      out.lookDeltaX = 0;
      out.lookDeltaY = 0;
      out.walkSlow = false;
      out.sprint = false;
      out.crouch = false;
      out.jump = false;
      out.fire = false;
      out.reload = false;
      out.scopeToggle = false;
      out.weaponSlot = null;
      return;
    }
    out.moveX = this.moveX;
    out.moveY = this.moveY;
    out.lookDeltaX = this.pendingLookX;
    out.lookDeltaY = this.pendingLookY;
    out.walkSlow = this.joystickMagnitude > 0 && this.joystickMagnitude < JOYSTICK_SLOW_THRESHOLD;
    out.sprint = false;
    out.crouch = this.crouchActive;
    out.jump = this.pendingJump;
    out.fire = this.firePointerId !== null;
    out.reload = this.pendingReload;
    out.scopeToggle = this.pendingScopeToggle;
    out.weaponSlot = this.pendingWeaponSlot;
  }

  public resetFrameDeltas(): void {
    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingJump = false;
    this.pendingReload = false;
    this.pendingScopeToggle = false;
    this.pendingWeaponSlot = null;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.elements.joystickZone.removeEventListener('pointerdown', this.onJoystickDownBound);
    this.elements.lookZone.removeEventListener('pointerdown', this.onLookDownBound);
    this.elements.jumpButton.removeEventListener('pointerdown', this.onJumpDownBound);
    this.elements.crouchButton.removeEventListener('pointerdown', this.onCrouchDownBound);
    this.elements.fireButton.removeEventListener('pointerdown', this.onFireDownBound);
    this.elements.reloadButton.removeEventListener('pointerdown', this.onReloadDownBound);
    this.elements.scopeButton.removeEventListener('pointerdown', this.onScopeDownBound);
    for (const item of this.slotListeners) {
      item.element.removeEventListener('pointerdown', item.handler);
    }
    this.slotListeners.length = 0;
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.resetJoystick();
    this.lookPointerId = null;
    this.firePointerId = null;
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const sample = computeJoystickVector(
      clientX - this.joystickOriginX,
      clientY - this.joystickOriginY,
      JOYSTICK_MAX_RADIUS,
      JOYSTICK_DEADZONE,
    );
    this.moveX = sample.x;
    this.moveY = sample.y;
    this.joystickMagnitude = sample.magnitude;
    this.elements.joystickKnob.style.transform = `translate3d(${sample.knobX}px, ${sample.knobY}px, 0)`;
  }

  private resetJoystick(): void {
    this.joystickPointerId = null;
    this.moveX = 0;
    this.moveY = 0;
    this.joystickMagnitude = 0;
    this.elements.joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
  }
}
