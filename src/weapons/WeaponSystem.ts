import {
  HitZone,
  RecoilStep,
  ScopeLevel,
  WEAPONS,
  WEAPON_LOADOUT,
  WeaponDefinition,
  WeaponId,
  WeaponSlot,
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
  wasScoped: boolean;
}

export interface WeaponHudSnapshot {
  weaponId: WeaponId;
  name: string;
  shortLabel: string;
  slot: WeaponSlot;
  ammoInMag: number;
  reserveAmmo: number;
  magSize: number;
  isMelee: boolean;
  hasScope: boolean;
  scopeLevel: ScopeLevel;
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
 * - Dururken ve çömelirken ilk mermi yüksek isabetlidir; hareket/zıplama ve seri atış dağılmayı artırır.
 * - Dürbünlü silahlarda (AWP-M) dürbün kapalıyken sapma yüksektir; dürbün açık ve sabit dururken nokta atışı verir.
 */
export function computeDynamicSpread(
  weapon: WeaponDefinition,
  movement: MovementAccuracyContext,
  consecutiveShots: number,
  scopeLevel: ScopeLevel = 0,
): number {
  if (weapon.fireMode === 'melee') {
    return 0;
  }

  const isScoped = scopeLevel > 0 && weapon.scope !== undefined;
  const rawBase = isScoped && weapon.scope ? weapon.scope.scopedSpread : weapon.baseSpread;
  const base = movement.crouching ? rawBase * weapon.crouchSpreadMultiplier : rawBase;

  const clampedMove = Math.max(0, Math.min(1, movement.moveRatio));
  const movePenalty = clampedMove * weapon.moveSpreadPenalty;
  const airPenalty = movement.grounded ? 0 : weapon.airSpreadPenalty;
  const sprayPenalty = Math.max(0, consecutiveShots) * weapon.shotSpreadIncrement;

  return Math.min(weapon.maxSpread, base + movePenalty + airPenalty + sprayPenalty);
}

/**
 * Babylon.js'ten bağımsız saf silah mantığı:
 * 4 slotlu envanter, Q ile önceki silaha dönüş, çift kademeli AWP dürbünü,
 * yakın dövüş bıçağı, RPM atış zamanlayıcısı, şarjör/yedek mermi ve silaha göre hız çarpanı.
 */
export class WeaponSystem {
  private readonly inventory = new Map<WeaponId, WeaponRuntimeState>();
  private readonly loadout: readonly WeaponId[];
  private activeWeaponId: WeaponId;
  private previousWeaponId: WeaponId;

  private fireCooldown = 0;
  private isReloading = false;
  private reloadElapsed = 0;
  private recoilProgress = 0;
  private triggerWasHeld = false;
  private lastComputedSpread = 0;
  private scopeLevel: ScopeLevel = 0;

  constructor(loadout: readonly WeaponId[] = WEAPON_LOADOUT) {
    this.loadout = loadout;
    for (const id of loadout) {
      const def = WEAPONS[id];
      this.inventory.set(id, {
        ammoInMag: def.magSize,
        reserveAmmo: def.reserveAmmo,
      });
    }
    this.activeWeaponId = loadout[0] ?? 'rifle_ak';
    this.previousWeaponId = loadout[1] ?? this.activeWeaponId;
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

  public getScopeLevel(): ScopeLevel {
    return this.scopeLevel;
  }

  public selectSlot(slot: WeaponSlot): boolean {
    const targetId = this.loadout[slot - 1];
    if (!targetId || targetId === this.activeWeaponId || !this.inventory.has(targetId)) {
      return false;
    }
    this.previousWeaponId = this.activeWeaponId;
    this.activeWeaponId = targetId;
    this.cancelReload();
    this.scopeLevel = 0;
    this.fireCooldown = 0.18;
    this.recoilProgress = 0;
    this.triggerWasHeld = false;
    return true;
  }

  public selectPreviousWeapon(): boolean {
    if (this.previousWeaponId === this.activeWeaponId) {
      return false;
    }
    const targetSlot = WEAPONS[this.previousWeaponId].slot;
    return this.selectSlot(targetSlot);
  }

  public cycleWeapon(): boolean {
    const currentIdx = this.loadout.indexOf(this.activeWeaponId);
    const nextIdx = (currentIdx + 1) % this.loadout.length;
    const nextId = this.loadout[nextIdx];
    if (!nextId) {
      return false;
    }
    return this.selectSlot(WEAPONS[nextId].slot);
  }

  /**
   * Dürbün kademesini döndürür: 0 (kapalı) -> 1 (1. kademe) -> 2 (2. kademe) -> 0.
   * Kurma gecikmesi (fireCooldown) veya şarjör değiştirme sırasında dürbün açılmaz.
   */
  public toggleScope(): ScopeLevel | null {
    const weapon = this.getActiveWeapon();
    if (!weapon.scope || this.isReloading) {
      return null;
    }
    if (this.scopeLevel === 0 && this.fireCooldown > 0) {
      return null;
    }
    if (this.scopeLevel === 0) {
      this.scopeLevel = 1;
    } else if (this.scopeLevel === 1) {
      this.scopeLevel = 2;
    } else {
      this.scopeLevel = 0;
    }
    return this.scopeLevel;
  }

  public getMovementSpeedMultiplier(): number {
    const weapon = this.getActiveWeapon();
    if (this.scopeLevel > 0 && weapon.scope) {
      return weapon.moveSpeedMultiplier * weapon.scope.scopedMoveSpeedMultiplier;
    }
    return weapon.moveSpeedMultiplier;
  }

  public getTargetFovRadians(defaultFov: number): number {
    const weapon = this.getActiveWeapon();
    if (this.scopeLevel > 0 && weapon.scope) {
      return weapon.scope.fovLevels[this.scopeLevel - 1] ?? defaultFov;
    }
    return defaultFov;
  }

  public getLookSensitivityMultiplier(): number {
    const weapon = this.getActiveWeapon();
    if (this.scopeLevel > 0 && weapon.scope) {
      return weapon.scope.lookSensitivityMultipliers[this.scopeLevel - 1] ?? 1;
    }
    return 1;
  }

  public startReload(): boolean {
    if (this.isReloading) {
      return false;
    }
    const weapon = this.getActiveWeapon();
    if (weapon.infiniteAmmo || weapon.magSize <= 0) {
      return false;
    }
    const state = this.inventory.get(this.activeWeaponId);
    if (!state || state.ammoInMag >= weapon.magSize || state.reserveAmmo <= 0) {
      return false;
    }
    this.scopeLevel = 0;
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
   * Tetik basılıysa ve ateş/savurma uygunsa ShotResult döndürür.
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
    if (!fireHeld || this.isReloading || (!weapon.infiniteAmmo && state.ammoInMag === 0)) {
      this.recoilProgress = Math.max(0, this.recoilProgress - weapon.recoilRecoveryRate * dt);
    }

    const canTrigger =
      fireHeld && (weapon.fireMode === 'auto' || weapon.fireMode === 'melee' || !this.triggerWasHeld);
    this.triggerWasHeld = fireHeld;

    let shot: ShotResult | null = null;

    if (canTrigger && !this.isReloading && this.fireCooldown <= 0) {
      if (weapon.infiniteAmmo) {
        const spreadRadians = computeDynamicSpread(weapon, movement, 0, 0);
        this.fireCooldown = 60 / weapon.rpm;
        shot = {
          weapon,
          recoil: weapon.recoilPattern[0] ?? { yaw: 0, pitch: 0 },
          spreadRadians,
          shotIndex: 0,
          ammoRemaining: 0,
          wasScoped: false,
        };
      } else if (state.ammoInMag > 0) {
        const shotIndex = Math.floor(this.recoilProgress);
        const patternIdx = Math.min(shotIndex, weapon.recoilPattern.length - 1);
        const recoil = weapon.recoilPattern[patternIdx] ?? { yaw: 0, pitch: 0.008 };
        const wasScoped = this.scopeLevel > 0;
        const spreadRadians = computeDynamicSpread(weapon, movement, shotIndex, this.scopeLevel);

        state.ammoInMag -= 1;
        this.fireCooldown = 60 / weapon.rpm;
        this.recoilProgress = Math.min(
          weapon.recoilPattern.length,
          this.recoilProgress + 1,
        );

        // Kurmalı keskin nişancı ateş edince dürbünden çıkar (kurma süresi sonunda tekrar açılabilir)
        if (weapon.scope?.unscopeAfterShot && this.scopeLevel > 0) {
          this.scopeLevel = 0;
        }

        shot = {
          weapon,
          recoil,
          spreadRadians,
          shotIndex,
          ammoRemaining: state.ammoInMag,
          wasScoped,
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
      this.scopeLevel,
    );

    return shot;
  }

  public getHudSnapshot(): WeaponHudSnapshot {
    const weapon = this.getActiveWeapon();
    const state = this.inventory.get(this.activeWeaponId)!;
    const isMelee = weapon.fireMode === 'melee';
    const reloadProgress =
      this.isReloading && weapon.reloadDurationSeconds > 0
        ? Math.min(1, this.reloadElapsed / weapon.reloadDurationSeconds)
        : 0;
    const crosshairSpreadFactor = isMelee
      ? 0.08
      : Math.min(1, this.lastComputedSpread / Math.max(0.001, weapon.maxSpread));

    return {
      weaponId: weapon.id,
      name: weapon.name,
      shortLabel: weapon.shortLabel,
      slot: weapon.slot,
      ammoInMag: state.ammoInMag,
      reserveAmmo: state.reserveAmmo,
      magSize: weapon.magSize,
      isMelee,
      hasScope: weapon.scope !== undefined,
      scopeLevel: this.scopeLevel,
      isReloading: this.isReloading,
      reloadProgress,
      crosshairSpreadFactor,
    };
  }
}
