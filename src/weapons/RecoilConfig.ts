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
 * CS2 tarzı sekme, öğrenilebilir AK-47M sprey deseni, 9MM kızak tepmesi, AWP sürgü döngüsü,
 * bıçak savurma yayı, duruş/hareket isabet cezaları, yaylı viewmodel tepmesi,
 * kamera aim-punch ve dinamik nişangâh katsayıları.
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
    // 1-2: Nişangâha yakın ilk iki mermi (CS2 tapping/burst hassasiyeti)
    { yaw: 0.0, pitch: 0.0066 },
    { yaw: 0.001, pitch: 0.0118 },
    // 3-7: Sert dikey yükseliş + hafif sağa çekiş
    { yaw: -0.0018, pitch: 0.0195 },
    { yaw: 0.0028, pitch: 0.0242 },
    { yaw: 0.0056, pitch: 0.0265 },
    { yaw: 0.0088, pitch: 0.0235 },
    { yaw: 0.0118, pitch: 0.0185 },
    // 8-12: Sağa doğru belirgin çekiş (CS2 T-deseninin sağ kolu)
    { yaw: 0.0162, pitch: 0.0135 },
    { yaw: 0.0196, pitch: 0.0104 },
    { yaw: 0.0168, pitch: 0.0082 },
    { yaw: 0.0114, pitch: 0.0068 },
    { yaw: 0.0032, pitch: 0.0058 },
    // 13-21: Sola doğru uzun yatay salınım
    { yaw: -0.0104, pitch: 0.0052 },
    { yaw: -0.0188, pitch: 0.0048 },
    { yaw: -0.0228, pitch: 0.0046 },
    { yaw: -0.0244, pitch: 0.0042 },
    { yaw: -0.022, pitch: 0.0038 },
    { yaw: -0.0172, pitch: 0.0036 },
    { yaw: -0.0108, pitch: 0.0034 },
    { yaw: -0.0042, pitch: 0.0032 },
    { yaw: 0.0036, pitch: 0.003 },
    // 22-30: Tekrar sağa doğru salınım
    { yaw: 0.0126, pitch: 0.0032 },
    { yaw: 0.0186, pitch: 0.0034 },
    { yaw: 0.0214, pitch: 0.0034 },
    { yaw: 0.0196, pitch: 0.0032 },
    { yaw: 0.015, pitch: 0.0029 },
    { yaw: 0.009, pitch: 0.0026 },
    { yaw: 0.0024, pitch: 0.0024 },
    { yaw: -0.0048, pitch: 0.0024 },
    { yaw: -0.009, pitch: 0.0024 },
  ] as readonly RecoilStep[],

  /** 9MM tabanca için kısa keskin dikey tepme deseni (hızlı toparlanır) */
  pistolRecoilPattern: [
    { yaw: 0.0, pitch: 0.011 },
    { yaw: 0.0015, pitch: 0.0152 },
    { yaw: -0.0018, pitch: 0.0178 },
    { yaw: 0.0022, pitch: 0.0186 },
    { yaw: -0.002, pitch: 0.0162 },
  ] as readonly RecoilStep[],

  /** 9MM her atışta kısa kızak geri gitme (blowback) animasyonu */
  pistolBlowback: {
    travelZ: 0.044,
    snapOutSeconds: 0.026,
    returnSeconds: 0.072,
  },

  /** AWP tek atış sonrası kurma gecikmesine (~1.46s) uyumlu kısa sürgü çekme döngüsü */
  awpBoltCycle: {
    delaySeconds: 0.22,
    durationSeconds: 0.84,
    pullBackZ: 0.082,
    liftAngleRad: 0.78,
    bodyTiltZ: 0.085,
    bodyDipY: 0.026,
  },

  /** Bıçak hızlı savurma yayı */
  knifeSlash: {
    durationSeconds: 0.24,
    swingX: 0.23,
    swingY: 0.052,
    swingZ: 0.16,
    rotX: 0.46,
    rotY: -1.0,
    rotZ: 0.78,
  },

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
    aimPitchWeight: 0.94,
    /** Birikmiş yatay sprey açısının mermi yoluna yansıma ağırlığı */
    aimYawWeight: 1.0,
    /** Anlık adım sekmesinin mermi yoluna yansıma ağırlığı */
    stepPitchWeight: 0.38,
    stepYawWeight: 0.44,
    /** Birikmiş sprey açısının dikey tavanı (radyan) */
    maxAccumulatedPitch: 0.21,
    /** Birikmiş sprey açısının yatay tavanı (radyan) */
    maxAccumulatedYaw: 0.12,
  },

  /** Yaylı (spring-damper) viewmodel geri tepme katsayıları */
  viewmodelSpring: {
    rifle_ak: {
      kickBackZ: 1.24,
      kickPitchX: 2.68,
      kickYawY: 0.96,
      kickRollZ: 1.32,
      stiffness: 220,
      damping: 22,
    },
    pistol_9mm: {
      kickBackZ: 0.78,
      kickPitchX: 2.04,
      kickYawY: 0.32,
      kickRollZ: 0.46,
      stiffness: 315,
      damping: 29,
    },
    sniper_awp: {
      kickBackZ: 1.92,
      kickPitchX: 3.45,
      kickYawY: 0.56,
      kickRollZ: 1.08,
      stiffness: 155,
      damping: 18,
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
      cameraKickPitchScale: 0.9,
      cameraKickYawScale: 0.76,
      aimPunchPitch: 0.023,
      aimPunchYaw: 0.0082,
      fovKickRadians: 0.028,
      punchStiffness: 260,
      punchDamping: 24,
      fovRecoveryRate: 13.5,
    },
    pistol_9mm: {
      cameraKickPitchScale: 0.74,
      cameraKickYawScale: 0.45,
      aimPunchPitch: 0.0155,
      aimPunchYaw: 0.0032,
      fovKickRadians: 0.014,
      punchStiffness: 345,
      punchDamping: 31,
      fovRecoveryRate: 19,
    },
    sniper_awp: {
      cameraKickPitchScale: 1.05,
      cameraKickYawScale: 0.48,
      aimPunchPitch: 0.054,
      aimPunchYaw: 0.011,
      fovKickRadians: 0.054,
      punchStiffness: 170,
      punchDamping: 19,
      fovRecoveryRate: 9.5,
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
