export type WeaponId = 'rifle_ak' | 'pistol_9mm' | 'sniper_awp' | 'knife_tactical';
export type WeaponSlot = 1 | 2 | 3 | 4;
export type FireMode = 'auto' | 'semi' | 'melee';
export type HitZone = 'head' | 'body' | 'legs';
export type ScopeLevel = 0 | 1 | 2;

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

export interface WeaponScopeConfig {
  /** 1. ve 2. kademe zoom için kamera görüş açıları (radyan) */
  fovLevels: readonly [number, number];
  /** Dürbün açık ve sabit dururken nokta atışı sapma (radyan) */
  scopedSpread: number;
  /** Dürbün açıkken ek hareket hızı çarpanı */
  scopedMoveSpeedMultiplier: number;
  /** 1. ve 2. kademe zoom için bakış hassasiyeti çarpanları */
  lookSensitivityMultipliers: readonly [number, number];
  /** Ateş sonrası dürbünden çıkıp kurma gecikmesi süresi (saniye) */
  unscopeAfterShot: boolean;
}

export interface WeaponDefinition {
  id: WeaponId;
  slot: WeaponSlot;
  name: string;
  shortLabel: string;
  fireMode: FireMode;
  /** Yakın dövüş / sınırsız kullanım (bıçak gibi) */
  infiniteAmmo?: boolean;
  /** Silah eldeyken temel oyuncu hareket hızı çarpanı */
  moveSpeedMultiplier: number;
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
  /** Dürbünlü silahlar için çift kademeli zoom ayarları */
  scope?: WeaponScopeConfig;
}

/**
 * OPERASYON 1 — Veri Tabanlı Silah Tanımları.
 * 4 Slot: 1: AK-47M, 2: 9mm Tabanca, 3: AWP-M Keskin Nişancı, 4: Taktik Bıçak.
 * Hız sırası: Bıçak (1.12) > Tabanca (1.04) > AK-47M (0.94) > AWP-M (0.82) > AWP Dürbünlü (~0.48).
 */
export const WEAPONS: Record<WeaponId, WeaponDefinition> = {
  rifle_ak: {
    id: 'rifle_ak',
    slot: 1,
    name: 'AK-47M Taarruz Tüfeği',
    shortLabel: 'AK-47M',
    fireMode: 'auto',
    moveSpeedMultiplier: 0.94,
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
    moveSpeedMultiplier: 1.04,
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

  sniper_awp: {
    id: 'sniper_awp',
    slot: 3,
    name: 'AWP-M Keskin Nişancı',
    shortLabel: 'AWP-M',
    fireMode: 'semi',
    moveSpeedMultiplier: 0.82,
    baseDamage: 115,
    hitboxMultipliers: {
      head: 400 / 115, // 400 hasar
      body: 1.0, // 115 hasar
      legs: 85 / 115, // 85 hasar
    },
    rangeFalloff: {
      dropPer10Meters: 0.01,
      minMultiplier: 0.88,
      maxRange: 220,
    },
    rpm: 41, // ~1.46 saniye kurmalı (bolt-action) atış gecikmesi
    magSize: 5,
    reserveAmmo: 30,
    reloadDurationSeconds: 3.1,
    baseSpread: 0.072, // Dürbünsüz yüksek mermi dağılması
    crouchSpreadMultiplier: 0.72,
    moveSpreadPenalty: 0.085,
    airSpreadPenalty: 0.14,
    shotSpreadIncrement: 0.02,
    maxSpread: 0.18,
    recoilRecoveryRate: 4.5,
    recoilPattern: [{ yaw: 0.0, pitch: 0.042 }],
    scope: {
      fovLevels: [0.42, 0.19], // 1. kademe (~2.5x) ve 2. kademe (~5.5x) zoom
      scopedSpread: 0.0004, // Dürbün açık ve sabit dururken nokta atışı
      scopedMoveSpeedMultiplier: 0.58, // Dürbün açıkken ekstra yavaş hareket
      lookSensitivityMultipliers: [0.55, 0.28],
      unscopeAfterShot: true,
    },
  },

  knife_tactical: {
    id: 'knife_tactical',
    slot: 4,
    name: 'Taktik Bıçak',
    shortLabel: 'BIÇAK',
    fireMode: 'melee',
    infiniteAmmo: true,
    moveSpeedMultiplier: 1.12,
    baseDamage: 55,
    hitboxMultipliers: {
      head: 2.0, // 110 hasar
      body: 1.0, // 55 hasar
      legs: 0.8, // 44 hasar
    },
    rangeFalloff: {
      dropPer10Meters: 0,
      minMultiplier: 1.0,
      maxRange: 2.6, // Kısa menzilli yakın saldırı
    },
    rpm: 150, // Hızlı 0.4 sn savurma
    magSize: 0,
    reserveAmmo: 0,
    reloadDurationSeconds: 0,
    baseSpread: 0,
    crouchSpreadMultiplier: 1,
    moveSpreadPenalty: 0,
    airSpreadPenalty: 0,
    shotSpreadIncrement: 0,
    maxSpread: 0.01,
    recoilRecoveryRate: 20,
    recoilPattern: [{ yaw: 0, pitch: 0 }],
  },
};

export const WEAPON_LOADOUT: readonly WeaponId[] = [
  'rifle_ak',
  'pistol_9mm',
  'sniper_awp',
  'knife_tactical',
];
