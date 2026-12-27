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
import { RECOIL_CONFIG } from './RecoilConfig';

export { RECOIL_CONFIG } from './RecoilConfig';

export interface MovementAccuracyContext {
  /** Yatay hareket hızı oranı (0 = duruyor, 1 = normal koşu) */
  moveRatio: number;
  crouching: boolean;
  grounded: boolean;
  /** CS2 Shift ile sessiz yürüyüş aktif mi */
  walkingSlow?: boolean;
}

export interface WeaponRuntimeState {
  ammoInMag: number;
  reserveAmmo: number;
}

export interface ShotResult {
  weapon: WeaponDefinition;
  recoil: RecoilStep;
  /** Birikmiş CS2 sprey sapması (radyan; +yaw sağ, +pitch yukarı) */
  aimOffset: RecoilStep;
  spreadRadians: number;
  shotIndex: number;
  /** Öğrenilebilir sprey desenindeki aktif adım indeksi */
  sprayIndex: number;
  ammoRemaining: number;
  wasScoped: boolean;
  crouching: boolean;
}

export interface WeaponRecoilState {
  sprayProgress: number;
  aimPitch: number;
  aimYaw: number;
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
 * CS2 mantığı isabet/dağılma hesabı:
 * - Çömelince en sıkı, ayakta normal, koşarken ve havadayken dağılma belirgin artar.
 * - İlk 2 mermide seri atış rastgele sapması dar tutulur, devamında sprey ilerledikçe artar.
 * - Dürbünlü silahlarda (AWP-M) dürbün kapalıyken sapma yüksek; dürbün açık ve sabitken nokta atışı verir.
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

  const stance = RECOIL_CONFIG.stance;
  const isScoped = scopeLevel > 0 && weapon.scope !== undefined;
  const rawBase = isScoped && weapon.scope ? weapon.scope.scopedSpread : weapon.baseSpread;
  const base = movement.crouching
    ? rawBase * weapon.crouchSpreadMultiplier * stance.crouchSpreadBonus
    : rawBase;

  const clampedMove = Math.max(0, Math.min(1, movement.moveRatio));
  const crouchMoveFactor = movement.crouching ? 0.25 : movement.walkingSlow ? 0.72 : 1.0;
  const movePenalty =
    clampedMove * weapon.moveSpreadPenalty * stance.movePenaltyScale * crouchMoveFactor;
  const airPenalty = movement.grounded ? 0 : weapon.airSpreadPenalty * stance.airPenaltyScale;

  const shots = Math.max(0, consecutiveShots);
  const earlyShotScale = shots < 2 ? stance.firstTwoShotsSpreadScale : 1.0;
  const crouchSprayScale = movement.crouching ? stance.crouchSpraySpreadMultiplier : 1.0;
  const sprayPenalty = shots * weapon.shotSpreadIncrement * earlyShotScale * crouchSprayScale;

  return Math.min(weapon.maxSpread, base + movePenalty + airPenalty + sprayPenalty);
}

/**
 * Babylon.js'ten bağımsız saf silah mantığı:
 * 4 slotlu envanter, Q ile önceki silaha dönüş, çift kademeli AWP dürbünü,
 * yakın dövüş bıçağı, RPM atış zamanlayıcısı, öğrenilebilir CS2 sprey deseni
 * ve eksponansiyel sekme toparlanması.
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
  private accumulatedAimPitch = 0;
  private accumulatedAimYaw = 0;
  private timeSinceLastShot = 1;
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

  public getRecoilState(): WeaponRecoilState {
    return {
      sprayProgress: this.recoilProgress,
      aimPitch: this.accumulatedAimPitch,
      aimYaw: this.accumulatedAimYaw,
    };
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
    this.resetRecoilState();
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
   * Her karede zamanlayıcıları, şarjör dolumunu ve eksponansiyel geri tepme toparlanmasını günceller.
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
    this.timeSinceLastShot += dt;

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

    // Ateş kesildiğinde (veya yarı-otomatik beklemede) sprey indeksi ve nişan sapması eksponansiyel sönümlenir
    const isActivelySpraying =
      fireHeld &&
      weapon.fireMode === 'auto' &&
      !this.isReloading &&
      (weapon.infiniteAmmo || state.ammoInMag > 0);
    const shouldRecover =
      !isActivelySpraying &&
      (this.isReloading ||
        (!weapon.infiniteAmmo && state.ammoInMag === 0) ||
        !fireHeld ||
        this.timeSinceLastShot > RECOIL_CONFIG.recovery.idleGraceSeconds);

    if (shouldRecover && dt > 0) {
      this.applyExponentialRecovery(dt, weapon.recoilRecoveryRate);
    }

    const canTrigger =
      fireHeld && (weapon.fireMode === 'auto' || weapon.fireMode === 'melee' || !this.triggerWasHeld);
    this.triggerWasHeld = fireHeld;

    let shot: ShotResult | null = null;

    if (canTrigger && !this.isReloading && this.fireCooldown <= 0) {
      if (weapon.infiniteAmmo) {
        const spreadRadians = computeDynamicSpread(weapon, movement, 0, 0);
        this.fireCooldown = 60 / weapon.rpm;
        this.timeSinceLastShot = 0;
        shot = {
          weapon,
          recoil: weapon.recoilPattern[0] ?? { yaw: 0, pitch: 0 },
          aimOffset: { yaw: 0, pitch: 0 },
          spreadRadians,
          shotIndex: 0,
          sprayIndex: 0,
          ammoRemaining: 0,
          wasScoped: false,
          crouching: movement.crouching,
        };
      } else if (state.ammoInMag > 0) {
        const sprayIndex = Math.floor(this.recoilProgress);
        const patternIdx = Math.min(sprayIndex, weapon.recoilPattern.length - 1);
        const rawRecoil = weapon.recoilPattern[patternIdx] ?? { yaw: 0, pitch: 0.008 };
        const crouchRecoilScale = movement.crouching
          ? RECOIL_CONFIG.stance.crouchRecoilMultiplier
          : 1.0;
        const recoil: RecoilStep = {
          yaw: rawRecoil.yaw * crouchRecoilScale,
          pitch: rawRecoil.pitch * crouchRecoilScale,
        };

        const wasScoped = this.scopeLevel > 0;
        const spreadRadians = computeDynamicSpread(weapon, movement, sprayIndex, this.scopeLevel);

        // Gerçek mermi sapması: ilk 2 mermi nişangâha yakın kalır, seri devam ettikçe birikir
        const dev = RECOIL_CONFIG.bulletDeviation;
        const nextAimPitch = Math.min(
          dev.maxAccumulatedPitch,
          this.accumulatedAimPitch + recoil.pitch * dev.aimPitchWeight,
        );
        const nextAimYaw = Math.max(
          -dev.maxAccumulatedYaw,
          Math.min(dev.maxAccumulatedYaw, this.accumulatedAimYaw + recoil.yaw * dev.aimYawWeight),
        );

        // İlk atış (sprayIndex === 0) ve dürbünlü atışlar tam nişangâh merkezine gider (CS2 kuralı);
        // geri tepme mermi namludan çıktıktan sonra kameraya ve sonraki sprey mermilerine yansır.
        const shotAimOffset: RecoilStep =
          sprayIndex === 0 || wasScoped
            ? { yaw: 0, pitch: 0 }
            : {
                yaw: nextAimYaw * 0.65 + recoil.yaw * dev.stepYawWeight,
                pitch: nextAimPitch * 0.65 + recoil.pitch * dev.stepPitchWeight,
              };

        this.accumulatedAimPitch = nextAimPitch;
        this.accumulatedAimYaw = nextAimYaw;

        state.ammoInMag -= 1;
        this.fireCooldown = 60 / weapon.rpm;
        this.timeSinceLastShot = 0;
        this.recoilProgress = Math.min(weapon.recoilPattern.length, this.recoilProgress + 1);

        // Kurmalı keskin nişancı ateş edince dürbünden çıkar (kurma süresi sonunda tekrar açılabilir)
        if (weapon.scope?.unscopeAfterShot && this.scopeLevel > 0) {
          this.scopeLevel = 0;
        }

        shot = {
          weapon,
          recoil,
          aimOffset: shotAimOffset,
          spreadRadians,
          shotIndex: sprayIndex,
          sprayIndex,
          ammoRemaining: state.ammoInMag,
          wasScoped,
          crouching: movement.crouching,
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

    const spreadNorm = this.lastComputedSpread / Math.max(0.001, weapon.maxSpread);
    const recoilNorm =
      Math.hypot(this.accumulatedAimPitch, this.accumulatedAimYaw) /
      Math.max(0.001, RECOIL_CONFIG.bulletDeviation.maxAccumulatedPitch);
    const crosshairSpreadFactor = isMelee
      ? 0.08
      : Math.min(1, spreadNorm + recoilNorm * RECOIL_CONFIG.crosshair.recoilVisualWeight);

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

  private applyExponentialRecovery(dt: number, weaponRecoveryRate: number): void {
    const rec = RECOIL_CONFIG.recovery;
    const rateScale = Math.max(0.4, weaponRecoveryRate / 9.0);
    const sprayDecay = Math.exp(-rec.exponentialSprayDecay * rateScale * dt);
    const aimDecay = Math.exp(-rec.exponentialAimDecay * rateScale * dt);

    this.recoilProgress *= sprayDecay;
    if (this.recoilProgress < 0.01) {
      this.recoilProgress = 0;
    }

    this.accumulatedAimPitch *= aimDecay;
    this.accumulatedAimYaw *= aimDecay;
    if (Math.abs(this.accumulatedAimPitch) < rec.zeroSnapEpsilon) {
      this.accumulatedAimPitch = 0;
    }
    if (Math.abs(this.accumulatedAimYaw) < rec.zeroSnapEpsilon) {
      this.accumulatedAimYaw = 0;
    }
  }

  private resetRecoilState(): void {
    this.recoilProgress = 0;
    this.accumulatedAimPitch = 0;
    this.accumulatedAimYaw = 0;
    this.timeSinceLastShot = 1;
  }
}
