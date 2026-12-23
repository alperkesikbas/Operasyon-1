export type WeaponId = 'rifle_ak' | 'pistol_9mm';
export type FireMode = 'auto' | 'semi';
export type HitZone = 'head' | 'body' | 'legs';

export interface RecoilStep {
  /** Yatay sapma (radyan; + sağ, - sol) */
  yaw: number;
  /** Dikey yükselme (radyan; + yukarı) */
  pitch: number;
}

export interface RangeFalloffConfig {
  /** Her 10 metrede hasardan düşülen oran (ör. 0.04 = %4) */
  dropPer10Meters: number;
  /** Uzak mesafede hasarın düşebileceği en düşük çarpan */
  minMultiplier: number;
  /** Işının (raycast) ulaşabileceği maksimum menzil (metre) */
  maxRange: number;
}

export interface WeaponDefinition {
  id: WeaponId;
  slot: 1 | 2;
  name: string;
  shortLabel: string;
  fireMode: FireMode;
  baseDamage: number;
  hitboxMultipliers: Record<HitZone, number>;
  rangeFalloff: RangeFalloffConfig;
  /** Dakikadaki atış sayısı (Rounds Per Minute) */
  rpm: number;
  magSize: number;
  reserveAmmo: number;
  reloadDurationSeconds: number;
  /** Dururken ilk mermi temel sapması (radyan) */
  baseSpread: number;
  /** Çömelirken sapma çarpanı (< 1 daha isabetli) */
  crouchSpreadMultiplier: number;
  /** Hareket ederken (yürüme/koşma) eklenen sapma (radyan) */
  moveSpreadPenalty: number;
  /** Havadayken/zıplarken eklenen sapma (radyan) */
  airSpreadPenalty: number;
  /** Her ardışık atışta artan yayılma */
  shotSpreadIncrement: number;
  /** Maksimum dinamik yayılma (radyan) */
  maxSpread: number;
  /** Saniyede geri tepme/sprey toparlanma adımı */
  recoilRecoveryRate: number;
  /** Tekrarlanabilir CS tarzı sekme deseni */
  recoilPattern: RecoilStep[];
}

/**
 * OPERASYON 1 — Veri Tabanlı Silah Tanımları.
 * Tüm hasar, bölge çarpanları, mesafe düşüşü, şarjör ve sekme desenleri
 * tek merkezden yönetilir.
 */
export const WEAPONS: Record<WeaponId, WeaponDefinition> = {
  rifle_ak: {
    id: 'rifle_ak',
    slot: 1,
    name: 'AK-47M Taarruz Tüfeği',
    shortLabel: 'AK-47M',
    fireMode: 'auto',
    baseDamage: 36,
    hitboxMultipliers: {
      head: 4.0,
      body: 1.0,
      legs: 0.75,
    },
    rangeFalloff: {
      dropPer10Meters: 0.05,
      minMultiplier: 0.55,
      maxRange: 140,
    },
    rpm: 600,
    magSize: 30,
    reserveAmmo: 90,
    reloadDurationSeconds: 2.2,
    baseSpread: 0.0025,
    crouchSpreadMultiplier: 0.55,
    moveSpreadPenalty: 0.042,
    airSpreadPenalty: 0.085,
    shotSpreadIncrement: 0.0055,
    maxSpread: 0.095,
    recoilRecoveryRate: 9.0,
    recoilPattern: [
      { yaw: 0.0, pitch: 0.008 },
      { yaw: 0.002, pitch: 0.014 },
      { yaw: -0.002, pitch: 0.018 },
      { yaw: 0.004, pitch: 0.021 },
      { yaw: 0.008, pitch: 0.022 },
      { yaw: 0.011, pitch: 0.018 },
      { yaw: 0.009, pitch: 0.014 },
      { yaw: -0.004, pitch: 0.011 },
      { yaw: -0.012, pitch: 0.009 },
      { yaw: -0.015, pitch: 0.008 },
      { yaw: -0.011, pitch: 0.007 },
      { yaw: 0.005, pitch: 0.007 },
      { yaw: 0.013, pitch: 0.006 },
      { yaw: 0.01, pitch: 0.006 },
    ],
  },

  pistol_9mm: {
    id: 'pistol_9mm',
    slot: 2,
    name: 'Taktik 9mm Tabanca',
    shortLabel: '9MM',
    fireMode: 'semi',
    baseDamage: 26,
    hitboxMultipliers: {
      head: 3.5,
      body: 1.0,
      legs: 0.75,
    },
    rangeFalloff: {
      dropPer10Meters: 0.1,
      minMultiplier: 0.4,
      maxRange: 90,
    },
    rpm: 380,
    magSize: 12,
    reserveAmmo: 48,
    reloadDurationSeconds: 1.5,
    baseSpread: 0.003,
    crouchSpreadMultiplier: 0.6,
    moveSpreadPenalty: 0.024,
    airSpreadPenalty: 0.06,
    shotSpreadIncrement: 0.007,
    maxSpread: 0.065,
    recoilRecoveryRate: 11.0,
    recoilPattern: [
      { yaw: 0.0, pitch: 0.006 },
      { yaw: 0.0015, pitch: 0.009 },
      { yaw: -0.0015, pitch: 0.011 },
      { yaw: 0.0025, pitch: 0.012 },
      { yaw: -0.002, pitch: 0.01 },
    ],
  },
};

export const WEAPON_LOADOUT: readonly WeaponId[] = ['rifle_ak', 'pistol_9mm'];
