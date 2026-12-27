import type { RecoilStep, WeaponId } from '../data/weapons';

export interface ViewmodelSpringProfile {
  /** Ateşte silahın geriye çekilme (Z) darbesi */
  kickBackZ: number;
  /** Ateşte namlunun yukarı kalkma (pitch) darbesi */
  kickPitchX: number;
  /** Yanal salınım (yaw) darbesi */
  kickYawY: number;
  /** Hafif eksenel yuvarlanma (roll) darbesi */
  kickRollZ: number;
  /** Yay sertliği (stiffness) */
  stiffness: number;
  /** Yay sönümleme (damping) */
  damping: number;
}

export interface CameraPunchProfile {
  /** Kalıcı kamera yükselme çarpanı (spray deseninin kameraya yansıma oranı) */
  cameraKickPitchScale: number;
  /** Kalıcı kamera yatay sapma çarpanı */
  cameraKickYawScale: number;
  /** Kısa süreli aim-punch dikey darbesi (radyan) */
  aimPunchPitch: number;
  /** Kısa süreli aim-punch yatay darbesi (radyan) */
  aimPunchYaw: number;
  /** Mikro FOV genişleme darbesi (radyan) */
  fovKickRadians: number;
  /** Aim-punch yay sertliği */
  punchStiffness: number;
  /** Aim-punch yay sönümlemesi */
  punchDamping: number;
  /** Mikro FOV eksponansiyel toparlanma hızı */
  fovRecoveryRate: number;
}

/**
 * CS2 tarzı sekme, öğrenilebilir AK-47M sprey deseni, duruş/hareket isabet cezaları,
 * yaylı viewmodel tepmesi, kamera aim-punch ve dinamik nişangâh katsayıları.
 */
export const RECOIL_CONFIG = {
  /**
   * Öğrenilebilir 30 mermilik CS2 tarzı AK-47M sprey deseni (sprayIndex 0..29):
   * - 0..1: İlk 2 mermi nişangâha yakın ve kontrollü
   * - 2..6: Belirgin dikey yükseliş
   * - 7..11: Tepeye ulaşıp sağa çekme
   * - 12..20: Üst yatayda sola uzun salınım
   * - 21..29: Tekrar sağa dönüş salınımı
   */
  akSprayPattern: [
    // 1-2: Nişangâha yakın ilk iki mermi
    { yaw: 0.0, pitch: 0.0052 },
    { yaw: 0.0008, pitch: 0.0092 },
    // 3-7: Yukarı belirgin kalkış + hafif sağa eğilim
    { yaw: -0.0014, pitch: 0.0155 },
    { yaw: 0.0022, pitch: 0.0195 },
    { yaw: 0.0046, pitch: 0.0215 },
    { yaw: 0.0072, pitch: 0.019 },
    { yaw: 0.0098, pitch: 0.015 },
    // 8-12: Sağa doğru sert çekiş (T şeklinin sağ kolu)
    { yaw: 0.0135, pitch: 0.011 },
    { yaw: 0.0165, pitch: 0.0085 },
    { yaw: 0.014, pitch: 0.0068 },
    { yaw: 0.0095, pitch: 0.0055 },
    { yaw: 0.0025, pitch: 0.0048 },
    // 13-21: Sola doğru uzun yatay salınım
    { yaw: -0.0085, pitch: 0.0042 },
    { yaw: -0.0155, pitch: 0.004 },
    { yaw: -0.019, pitch: 0.0038 },
    { yaw: -0.0205, pitch: 0.0035 },
    { yaw: -0.0185, pitch: 0.0032 },
    { yaw: -0.0145, pitch: 0.003 },
    { yaw: -0.009, pitch: 0.0028 },
    { yaw: -0.0035, pitch: 0.0026 },
    { yaw: 0.003, pitch: 0.0025 },
    // 22-30: Tekrar sağa doğru salınım
    { yaw: 0.0105, pitch: 0.0026 },
    { yaw: 0.0155, pitch: 0.0028 },
    { yaw: 0.018, pitch: 0.0028 },
    { yaw: 0.0165, pitch: 0.0026 },
    { yaw: 0.0125, pitch: 0.0024 },
    { yaw: 0.0075, pitch: 0.0022 },
    { yaw: 0.002, pitch: 0.002 },
    { yaw: -0.004, pitch: 0.002 },
    { yaw: -0.0075, pitch: 0.002 },
  ] as readonly RecoilStep[],

  /** Ateş kesilince eksponansiyel (yumuşak sönümlemeli) sekme toparlanma ayarları */
  recovery: {
    /** Saniyedeki eksponansiyel sprey indeksi sönüm katsayısı (exp(-rate * dt)) */
    exponentialSprayDecay: 6.2,
    /** Saniyedeki eksponansiyel birikmiş nişan sapması sönüm katsayısı */
    exponentialAimDecay: 7.4,
    /** Yarı-otomatik veya ateş bırakıldığında toparlanma başlamadan önceki kısa eşik (sn) */
    idleGraceSeconds: 0.05,
    /** Bu eşiğin altındaki artık sapmalar temizce sıfırlanır */
    zeroSnapEpsilon: 0.0004,
  },

  /** Duruş ve hareket isabet/sekme çarpanları */
  stance: {
    /** Çömelirken ekstra temel isabet sıkılaştırması */
    crouchSpreadBonus: 0.85,
    /** Çömelirken seri atış dağılma çarpanı */
    crouchSpraySpreadMultiplier: 0.72,
    /** Çömelirken sprey sekme şiddeti çarpanı */
    crouchRecoilMultiplier: 0.78,
    /** Koşarken hareket cezası ölçeği */
    movePenaltyScale: 1.18,
    /** Havadayken/zıplarken dağılma cezası ölçeği */
    airPenaltyScale: 1.25,
    /** İlk 2 mermide sprey rastgele sapmasını daraltan çarpan */
    firstTwoShotsSpreadScale: 0.55,
  },

  /** Mermi ışınına (raycast) uygulanan gerçek sprey sapması ağırlıkları */
  bulletDeviation: {
    /** Birikmiş dikey sprey açısının mermi yoluna yansıma ağırlığı */
    aimPitchWeight: 0.72,
    /** Birikmiş yatay sprey açısının mermi yoluna yansıma ağırlığı */
    aimYawWeight: 0.82,
    /** Anlık adım sekmesinin mermi yoluna yansıma ağırlığı */
    stepPitchWeight: 0.28,
    stepYawWeight: 0.35,
    /** Birikmiş sprey açısının dikey tavanı (radyan) */
    maxAccumulatedPitch: 0.145,
    /** Birikmiş sprey açısının yatay tavanı (radyan) */
    maxAccumulatedYaw: 0.085,
  },

  /** Yaylı (spring-damper) viewmodel geri tepme katsayıları */
  viewmodelSpring: {
    rifle_ak: {
      kickBackZ: 0.78,
      kickPitchX: 1.65,
      kickYawY: 0.58,
      kickRollZ: 0.85,
      stiffness: 230,
      damping: 24,
    },
    pistol_9mm: {
      kickBackZ: 0.54,
      kickPitchX: 1.28,
      kickYawY: 0.32,
      kickRollZ: 0.45,
      stiffness: 260,
      damping: 26,
    },
    sniper_awp: {
      kickBackZ: 1.32,
      kickPitchX: 2.55,
      kickYawY: 0.38,
      kickRollZ: 0.72,
      stiffness: 170,
      damping: 20,
    },
    knife_tactical: {
      kickBackZ: 0,
      kickPitchX: 0,
      kickYawY: 0,
      kickRollZ: 0,
      stiffness: 200,
      damping: 24,
    },
  } as Record<WeaponId, ViewmodelSpringProfile>,

  /** Kısa kamera aim-punch ve mikro FOV tepki katsayıları */
  cameraPunch: {
    rifle_ak: {
      cameraKickPitchScale: 0.56,
      cameraKickYawScale: 0.48,
      aimPunchPitch: 0.013,
      aimPunchYaw: 0.0045,
      fovKickRadians: 0.018,
      punchStiffness: 280,
      punchDamping: 27,
      fovRecoveryRate: 15,
    },
    pistol_9mm: {
      cameraKickPitchScale: 0.52,
      cameraKickYawScale: 0.42,
      aimPunchPitch: 0.0085,
      aimPunchYaw: 0.0025,
      fovKickRadians: 0.01,
      punchStiffness: 310,
      punchDamping: 29,
      fovRecoveryRate: 17,
    },
    sniper_awp: {
      cameraKickPitchScale: 0.75,
      cameraKickYawScale: 0.35,
      aimPunchPitch: 0.032,
      aimPunchYaw: 0.006,
      fovKickRadians: 0.036,
      punchStiffness: 190,
      punchDamping: 22,
      fovRecoveryRate: 11,
    },
    knife_tactical: {
      cameraKickPitchScale: 0,
      cameraKickYawScale: 0,
      aimPunchPitch: 0,
      aimPunchYaw: 0,
      fovKickRadians: 0,
      punchStiffness: 200,
      punchDamping: 24,
      fovRecoveryRate: 16,
    },
  } as Record<WeaponId, CameraPunchProfile>,

  /** Dinamik nişangâh (crosshair) genişleme ve yumuşatma katsayıları */
  crosshair: {
    baseGapPx: 4,
    maxExtraGapPx: 22,
    recoilVisualWeight: 0.45,
    smoothLerpRate: 18,
  },
} as const;
