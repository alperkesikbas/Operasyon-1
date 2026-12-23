import {
  HitZone,
  RecoilStep,
  WEAPONS,
  WEAPON_LOADOUT,
  WeaponDefinition,
  WeaponId,
} from '../data/weapons';

export interface MovementAccuracyContext {
  /** Yatay hareket hızı oranı (0 = duruyor, 1 = koşuyor) */
  moveRatio: number;
  crouching: boolean;
  grounded: boolean;
}

export interface WeaponRuntimeState {
  ammoInMag: number;
  reserveAmmo: number;
}

export interface ShotResult {
  weapon: WeaponDefinition;
  recoil: RecoilStep;
  spreadRadians: number;
  shotIndex: number;
  ammoRemaining: number;
}

export interface WeaponHudSnapshot {
  weaponId: WeaponId;
  name: string;
  shortLabel: string;
  slot: 1 | 2;
  ammoInMag: number;
  reserveAmmo: number;
  magSize: number;
  isReloading: boolean;
  reloadProgress: number;
  /** Dinamik nişangah açıklığı (0..1 arası normalize değer) */
  crosshairSpreadFactor: number;
}

/**
 * Mesafe düşüşü (rangeFalloff) ve vücut bölgesi çarpanıyla nihai hasarı hesaplar.
 */
export function calculateShotDamage(
  weapon: WeaponDefinition,
  hitZone: HitZone,
  distanceMeters: number,
): number {
  const safeDistance = Math.max(0, Number.isFinite(distanceMeters) ? distanceMeters : 0);
  const { dropPer10Meters, minMultiplier } = weapon.rangeFalloff;
  const falloffSteps = safeDistance / 10;
  const falloffMultiplier = Math.max(minMultiplier, 1 - falloffSteps * dropPer10Meters);
  const zoneMultiplier = weapon.hitboxMultipliers[hitZone];
  return Math.max(1, Math.round(weapon.baseDamage * zoneMultiplier * falloffMultiplier));
}

/**
 * CS mantığı isabet/dağılma hesabı:
 * Dururken ve çömelirken ilk mermi yüksek isabetlidir; hareket/zıplama ve seri atış dağılmayı artırır.
 */
export function computeDynamicSpread(
  weapon: WeaponDefinition,
  movement: MovementAccuracyContext,
  consecutiveShots: number,
): number {
  const base = movement.crouching
    ? weapon.baseSpread * weapon.crouchSpreadMultiplier
    : weapon.baseSpread;

  const clampedMove = Math.max(0, Math.min(1, movement.moveRatio));
  const movePenalty = clampedMove * weapon.moveSpreadPenalty;
  const airPenalty = movement.grounded ? 0 : weapon.airSpreadPenalty;
  const sprayPenalty = Math.max(0, consecutiveShots) * weapon.shotSpreadIncrement;

  return Math.min(weapon.maxSpread, base + movePenalty + airPenalty + sprayPenalty);
}

/**
 * Babylon.js'ten bağımsız saf silah mantığı:
 * Envanter, RPM atış zamanlayıcısı, tekli/seri tetik, şarjör/yedek mermi ve tekrarlanabilir sekme.
 */
export class WeaponSystem {
  private readonly inventory = new Map<WeaponId, WeaponRuntimeState>();
  private activeWeaponId: WeaponId;

  private fireCooldown = 0;
  private isReloading = false;
  private reloadElapsed = 0;
  private recoilProgress = 0;
  private triggerWasHeld = false;
  private lastComputedSpread = 0;

  constructor(loadout: readonly WeaponId[] = WEAPON_LOADOUT) {
    for (const id of loadout) {
      const def = WEAPONS[id];
      this.inventory.set(id, {
        ammoInMag: def.magSize,
        reserveAmmo: def.reserveAmmo,
      });
    }
    this.activeWeaponId = loadout[0] ?? 'rifle_ak';
    this.lastComputedSpread = this.getActiveWeapon().baseSpread;
  }

  public getActiveWeapon(): WeaponDefinition {
    return WEAPONS[this.activeWeaponId];
  }

  public getRuntimeState(id: WeaponId = this.activeWeaponId): Readonly<WeaponRuntimeState> {
    const state = this.inventory.get(id);
    if (!state) {
      throw new Error(`Envanterde bulunmayan silah: ${id}`);
    }
    return state;
  }

  public selectSlot(slot: 1 | 2): boolean {
    const targetId = WEAPON_LOADOUT[slot - 1];
    if (!targetId || targetId === this.activeWeaponId || !this.inventory.has(targetId)) {
      return false;
    }
    this.activeWeaponId = targetId;
    this.cancelReload();
    this.fireCooldown = 0.18;
    this.recoilProgress = 0;
    this.triggerWasHeld = false;
    return true;
  }

  public cycleWeapon(): boolean {
    const currentSlot = this.getActiveWeapon().slot;
    return this.selectSlot(currentSlot === 1 ? 2 : 1);
  }

  public startReload(): boolean {
    if (this.isReloading) {
      return false;
    }
    const weapon = this.getActiveWeapon();
    const state = this.inventory.get(this.activeWeaponId);
    if (!state || state.ammoInMag >= weapon.magSize || state.reserveAmmo <= 0) {
      return false;
    }
    this.isReloading = true;
    this.reloadElapsed = 0;
    return true;
  }

  public cancelReload(): void {
    this.isReloading = false;
    this.reloadElapsed = 0;
  }

  /**
   * Her karede zamanlayıcıları, şarjör dolumunu ve geri tepme toparlanmasını günceller.
   * Tetik basılıysa ve ateş uygunsa ShotResult döndürür.
   */
  public update(
    deltaSeconds: number,
    fireHeld: boolean,
    reloadRequested: boolean,
    movement: MovementAccuracyContext,
  ): ShotResult | null {
    const dt = Math.max(0, Number.isFinite(deltaSeconds) ? deltaSeconds : 0);
    const weapon = this.getActiveWeapon();
    const state = this.inventory.get(this.activeWeaponId)!;

    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }

    if (reloadRequested) {
      this.startReload();
    }

    if (this.isReloading) {
      this.reloadElapsed += dt;
      if (this.reloadElapsed >= weapon.reloadDurationSeconds) {
        const needed = weapon.magSize - state.ammoInMag;
        const transferred = Math.min(needed, state.reserveAmmo);
        state.ammoInMag += transferred;
        state.reserveAmmo -= transferred;
        this.isReloading = false;
        this.reloadElapsed = 0;
      }
    }

    // Ateş edilmiyorken sekme indeksi yumuşakça sıfırlanır
    if (!fireHeld || this.isReloading || state.ammoInMag === 0) {
      this.recoilProgress = Math.max(0, this.recoilProgress - weapon.recoilRecoveryRate * dt);
    }

    const canTrigger =
      fireHeld && (weapon.fireMode === 'auto' || !this.triggerWasHeld);
    this.triggerWasHeld = fireHeld;

    let shot: ShotResult | null = null;

    if (canTrigger && !this.isReloading && this.fireCooldown <= 0) {
      if (state.ammoInMag > 0) {
        const shotIndex = Math.floor(this.recoilProgress);
        const patternIdx = Math.min(shotIndex, weapon.recoilPattern.length - 1);
        const recoil = weapon.recoilPattern[patternIdx] ?? { yaw: 0, pitch: 0.008 };
        const spreadRadians = computeDynamicSpread(weapon, movement, shotIndex);

        state.ammoInMag -= 1;
        this.fireCooldown = 60 / weapon.rpm;
        this.recoilProgress = Math.min(
          weapon.recoilPattern.length,
          this.recoilProgress + 1,
        );

        shot = {
          weapon,
          recoil,
          spreadRadians,
          shotIndex,
          ammoRemaining: state.ammoInMag,
        };

        // Son mermi atıldıysa ve yedek mermi varsa otomatik şarjör başlat
        if (state.ammoInMag === 0 && state.reserveAmmo > 0) {
          this.startReload();
        }
      } else if (state.reserveAmmo > 0) {
        this.startReload();
      }
    }

    this.lastComputedSpread = computeDynamicSpread(
      weapon,
      movement,
      Math.floor(this.recoilProgress),
    );

    return shot;
  }

  public getHudSnapshot(): WeaponHudSnapshot {
    const weapon = this.getActiveWeapon();
    const state = this.inventory.get(this.activeWeaponId)!;
    const reloadProgress = this.isReloading
      ? Math.min(1, this.reloadElapsed / weapon.reloadDurationSeconds)
      : 0;
    const crosshairSpreadFactor = Math.min(
      1,
      this.lastComputedSpread / Math.max(0.001, weapon.maxSpread),
    );

    return {
      weaponId: weapon.id,
      name: weapon.name,
      shortLabel: weapon.shortLabel,
      slot: weapon.slot,
      ammoInMag: state.ammoInMag,
      reserveAmmo: state.reserveAmmo,
      magSize: weapon.magSize,
      isReloading: this.isReloading,
      reloadProgress,
      crosshairSpreadFactor,
    };
  }
}
