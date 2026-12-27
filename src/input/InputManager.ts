import { IInputProvider, InputState, createEmptyInputState } from './InputTypes';

/**
 * Birden fazla giriş sağlayıcısını (PC klavye/fare + Mobil dokunmatik)
 * tek bir InputState nesnesinde birleştirir. Render döngüsünde yeni nesne üretmez.
 */
export class InputManager {
  private readonly providers: IInputProvider[];
  private readonly combinedState: InputState = createEmptyInputState();
  private readonly scratchState: InputState = createEmptyInputState();
  private disposed = false;

  constructor(providers: IInputProvider[]) {
    this.providers = providers;
  }

  public getState(): Readonly<InputState> {
    this.combinedState.moveX = 0;
    this.combinedState.moveY = 0;
    this.combinedState.lookDeltaX = 0;
    this.combinedState.lookDeltaY = 0;
    this.combinedState.sprint = false;
    this.combinedState.walkSlow = false;
    this.combinedState.crouch = false;
    this.combinedState.jump = false;
    this.combinedState.fire = false;
    this.combinedState.reload = false;
    this.combinedState.weaponSlot = null;
    this.combinedState.switchWeapon = false;
    this.combinedState.previousWeapon = false;
    this.combinedState.scopeToggle = false;
    this.combinedState.inspect = false;

    for (const provider of this.providers) {
      this.scratchState.moveX = 0;
      this.scratchState.moveY = 0;
      this.scratchState.lookDeltaX = 0;
      this.scratchState.lookDeltaY = 0;
      this.scratchState.sprint = false;
      this.scratchState.walkSlow = false;
      this.scratchState.crouch = false;
      this.scratchState.jump = false;
      this.scratchState.fire = false;
      this.scratchState.reload = false;
      this.scratchState.weaponSlot = null;
      this.scratchState.switchWeapon = false;
      this.scratchState.previousWeapon = false;
      this.scratchState.scopeToggle = false;
      this.scratchState.inspect = false;

      provider.sample(this.scratchState);

      this.combinedState.moveX += this.scratchState.moveX;
      this.combinedState.moveY += this.scratchState.moveY;
      this.combinedState.lookDeltaX += this.scratchState.lookDeltaX;
      this.combinedState.lookDeltaY += this.scratchState.lookDeltaY;
      this.combinedState.sprint = this.combinedState.sprint || this.scratchState.sprint;
      this.combinedState.walkSlow = this.combinedState.walkSlow || this.scratchState.walkSlow;
      this.combinedState.crouch = this.combinedState.crouch || this.scratchState.crouch;
      this.combinedState.jump = this.combinedState.jump || this.scratchState.jump;
      this.combinedState.fire = this.combinedState.fire || this.scratchState.fire;
      this.combinedState.reload = this.combinedState.reload || this.scratchState.reload;
      this.combinedState.switchWeapon =
        this.combinedState.switchWeapon || this.scratchState.switchWeapon;
      this.combinedState.previousWeapon =
        this.combinedState.previousWeapon || this.scratchState.previousWeapon;
      this.combinedState.scopeToggle =
        this.combinedState.scopeToggle || this.scratchState.scopeToggle;
      this.combinedState.inspect =
        Boolean(this.combinedState.inspect) || Boolean(this.scratchState.inspect);
      if (this.scratchState.weaponSlot !== null) {
        this.combinedState.weaponSlot = this.scratchState.weaponSlot;
      }
    }

    // Toplam hareket vektörünü birim çemberde sınırla
    const magSq =
      this.combinedState.moveX * this.combinedState.moveX +
      this.combinedState.moveY * this.combinedState.moveY;
    if (magSq > 1) {
      const mag = Math.sqrt(magSq);
      this.combinedState.moveX /= mag;
      this.combinedState.moveY /= mag;
    }

    return this.combinedState;
  }

  public endFrame(): void {
    for (const provider of this.providers) {
      provider.resetFrameDeltas();
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const provider of this.providers) {
      provider.dispose();
    }
  }
}
