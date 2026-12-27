import { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Axis } from '@babylonjs/core/Maths/math.axis';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { WeaponId } from '../data/weapons';
import { RECOIL_CONFIG } from './RecoilConfig';
import {
  ARMS_GLB_FILE,
  LoadedGlbAsset,
  WEAPON_GLB_FILES,
  tryLoadOptionalGlb,
} from './ViewmodelGlbLoader';

/**
 * AK-47M önkol, katlı kumaş manşet, saat/Velcro bilek bandı ve mat siyah eldiven
 * tüm ölçü/açı parametreleri tek nesnede toplanır.
 */
export const VIEWMODEL_ARM_CONFIG = {
  /** Sol kol (ekranın sol alt köşesinden el kundağı altına uzanan yassı oval kıvrımlı önkol) */
  leftArm: {
    elbow: { x: -0.44, y: -0.27, z: -0.08 },
    midControl: { x: -0.21, y: -0.155, z: 0.095 },
    wrist: { x: -0.022, y: -0.05, z: 0.218 },
    elbowRadius: 0.084,
    wristRadius: 0.039,
    /** Hafif yassı oval kesit oranı (dik/yatay) */
    ovalSquash: 0.78,
    spineSteps: 10,
    ringSegments: 16,
    /** Katlı kalın kumaş manşet aralığı ve taşma çarpanı */
    cuffStartT: 0.84,
    cuffEndT: 0.96,
    cuffRadiusScale: 1.17,
    /** Koyu Velcro / taktik saat kayışı bandı */
    strapStartT: 0.955,
    strapEndT: 1.035,
    strapRadiusScale: 1.05,
    watchSize: { w: 0.028, h: 0.011, d: 0.032 },
  },
  /** Sol eldivenli el (ahşap alt kundağı alttan ve iki yandan sıkıca kavrar) */
  leftHand: {
    palmPos: { x: -0.002, y: -0.044, z: 0.268 },
    palmSize: { w: 0.072, h: 0.038, d: 0.098 },
    palmRot: { x: 0.06, y: 0.08, z: -0.1 },
    knuckleGuardPos: { x: -0.034, y: -0.037, z: 0.272 },
    knuckleGuardSize: { w: 0.016, h: 0.024, d: 0.082 },
    knucklePodZOffsets: [-0.028, -0.009, 0.01, 0.029] as readonly number[],
    thumbBase: { x: -0.028, y: -0.028, z: 0.244 },
    thumbJoint: { x: -0.033, y: -0.002, z: 0.273 },
    thumbTip: { x: -0.027, y: 0.016, z: 0.305 },
    thumbBaseRadius: 0.0125,
    thumbTipRadius: 0.011,
    /** Kundağın altından sağ yanına kıvrılan 4 ayrı yuvarlak parmak */
    fingerZPositions: [0.304, 0.283, 0.262, 0.241] as readonly number[],
    fingerTipHeights: [0.005, 0.006, 0.003, -0.002] as readonly number[],
    fingerBaseRadius: 0.0102,
    fingerTipRadius: 0.0092,
  },
  /** Sağ kol ve kabza eldiveni (ekranın sağ alt köşesinden dengeli giriş) */
  rightArm: {
    elbow: { x: 0.26, y: -0.24, z: -0.36 },
    midControl: { x: 0.145, y: -0.175, z: -0.245 },
    wrist: { x: 0.024, y: -0.094, z: -0.145 },
    elbowRadius: 0.076,
    wristRadius: 0.037,
    ovalSquash: 0.8,
    spineSteps: 8,
    ringSegments: 14,
    cuffStartT: 0.82,
    cuffEndT: 0.96,
    cuffRadiusScale: 1.15,
    palmPos: { x: 0.01, y: -0.084, z: -0.092 },
    palmSize: { w: 0.064, h: 0.074, d: 0.082 },
    palmRot: { x: -0.24, y: 0, z: 0 },
  },
  /** 9MM tabanca çift elle alttan destekli CS2 oval kol + eldiven ölçüleri */
  pistol: {
    leftArm: {
      elbow: { x: -0.36, y: -0.25, z: -0.24 },
      midControl: { x: -0.2, y: -0.175, z: -0.13 },
      wrist: { x: -0.044, y: -0.095, z: -0.088 },
      elbowRadius: 0.076,
      wristRadius: 0.036,
      ovalSquash: 0.78,
      cuffStartT: 0.82,
      cuffEndT: 0.96,
      cuffRadiusScale: 1.16,
      strapStartT: 0.955,
      strapRadiusScale: 1.05,
    },
    rightArm: {
      elbow: { x: 0.27, y: -0.25, z: -0.29 },
      midControl: { x: 0.15, y: -0.175, z: -0.18 },
      wrist: { x: 0.032, y: -0.095, z: -0.094 },
      elbowRadius: 0.076,
      wristRadius: 0.036,
      ovalSquash: 0.78,
      cuffStartT: 0.82,
      cuffEndT: 0.96,
      cuffRadiusScale: 1.16,
      strapStartT: 0.955,
      strapRadiusScale: 1.05,
    },
  },
  /** AWP keskin nişancı CS2 oval kol + eldiven ölçüleri */
  awp: {
    leftArm: {
      elbow: { x: -0.45, y: -0.27, z: -0.1 },
      midControl: { x: -0.22, y: -0.16, z: 0.075 },
      wrist: { x: -0.026, y: -0.056, z: 0.194 },
      elbowRadius: 0.084,
      wristRadius: 0.039,
      ovalSquash: 0.78,
      cuffStartT: 0.84,
      cuffEndT: 0.96,
      cuffRadiusScale: 1.17,
      strapStartT: 0.955,
      strapRadiusScale: 1.05,
    },
    rightArm: {
      elbow: { x: 0.26, y: -0.24, z: -0.36 },
      midControl: { x: 0.145, y: -0.17, z: -0.245 },
      wrist: { x: 0.026, y: -0.088, z: -0.146 },
      elbowRadius: 0.076,
      wristRadius: 0.037,
      ovalSquash: 0.8,
      cuffStartT: 0.82,
      cuffEndT: 0.96,
      cuffRadiusScale: 1.15,
      strapStartT: 0.955,
      strapRadiusScale: 1.05,
    },
  },
  /** Kelebek bıçak kompakt sağ-alt CS2 tutuşu + alt-sol dengeli kol/eldiven ölçüleri */
  knife: {
    leftArm: {
      elbow: { x: -0.48, y: -0.32, z: -0.24 },
      midControl: { x: -0.365, y: -0.225, z: -0.125 },
      wrist: { x: -0.268, y: -0.152, z: -0.044 },
      elbowRadius: 0.076,
      wristRadius: 0.035,
      ovalSquash: 0.78,
      cuffStartT: 0.82,
      cuffEndT: 0.96,
      cuffRadiusScale: 1.15,
      strapStartT: 0.955,
      strapRadiusScale: 1.05,
    },
    rightArm: {
      elbow: { x: 0.25, y: -0.25, z: -0.34 },
      midControl: { x: 0.145, y: -0.13, z: -0.19 },
      wrist: { x: 0.064, y: -0.03, z: -0.078 },
      elbowRadius: 0.078,
      wristRadius: 0.036,
      ovalSquash: 0.78,
      cuffStartT: 0.82,
      cuffEndT: 0.96,
      cuffRadiusScale: 1.15,
      strapStartT: 0.955,
      strapRadiusScale: 1.05,
    },
  },
} as const;

export interface WeaponViewUpdate {
  deltaSeconds: number;
  moveRatio: number;
  grounded: boolean;
  isReloading: boolean;
  reloadProgress: number;
  isScoped?: boolean;
  viewportAspect?: number;
  strafeX?: number;
  lookDeltaX?: number;
  lookDeltaY?: number;
}

interface OvalArmSpec {
  elbow: { readonly x: number; readonly y: number; readonly z: number };
  midControl: { readonly x: number; readonly y: number; readonly z: number };
  wrist: { readonly x: number; readonly y: number; readonly z: number };
  elbowRadius: number;
  wristRadius: number;
  ovalSquash: number;
  cuffStartT: number;
  cuffEndT: number;
  cuffRadiusScale: number;
  strapStartT: number;
  strapRadiusScale: number;
}

const CROSSHAIR_CONVERGENCE_METERS = 20;

/**
 * CS2 tarzı dolgun kol/eldiven, özel viewmodel aydınlatması (gölgede kararma yok) ve
 * ~20 m nişangâh hizalı 4 birinci şahıs silah görünümü (AK-47M, AWP, 9MM, Karambit Bıçak).
 * Tüm dokular 100% yerel prosedürel Canvas (DynamicTexture) ile üretilir;
 * public/assets/models/ içine .glb bırakıldığında ilgili prosedürel modeli otomatik gizler.
 */
export class WeaponView {
  private readonly root: TransformNode;
  private readonly weaponGroups = new Map<WeaponId, TransformNode>();
  private readonly proceduralWeaponNodes = new Map<WeaponId, TransformNode>();
  private readonly proceduralArmsNodes = new Map<WeaponId, TransformNode>();
  private readonly loadedWeaponGlbs = new Map<WeaponId, LoadedGlbAsset>();
  private loadedArmsGlb: LoadedGlbAsset | null = null;

  private readonly muzzleFlashes = new Map<WeaponId, TransformNode>();
  private readonly muzzleLight: PointLight;
  private readonly vmFillLight: PointLight;
  private readonly vmRimLight: PointLight;
  private pistolSlideNode: TransformNode | null = null;
  private awpBoltNode: TransformNode | null = null;
  private butterflyRootNode: TransformNode | null = null;
  private butterflySafeHandlePivot: TransformNode | null = null;
  private butterflyBiteHandlePivot: TransformNode | null = null;
  private readonly meshes: Mesh[] = [];
  private readonly litMeshes: AbstractMesh[] = [];
  private readonly pbrMaterials: PBRMaterial[] = [];
  private readonly textures: Texture[] = [];
  private readonly flashMaterial: StandardMaterial;
  private readonly flashCoreMaterial: StandardMaterial;

  private activeWeapon: WeaponId = 'rifle_ak';
  private bobTimer = 0;
  // 2. derece yaylı (spring-damper) viewmodel geri tepme durumları
  private kickOffsetZ = 0;
  private kickVelZ = 0;
  private kickPitchX = 0;
  private kickVelPitch = 0;
  private kickYawY = 0;
  private kickVelYaw = 0;
  private kickRollZ = 0;
  private kickVelRoll = 0;
  // CS2 bakış ataleti (viewmodel sway), yan hareket eğimi ve iniş darbesi
  private swayX = 0;
  private swayY = 0;
  private swayRotY = 0;
  private swayRotZ = 0;
  private strafeRoll = 0;
  private wasGrounded = true;
  private landDip = 0;
  private landDipVel = 0;
  // Mekanik animasyon durumları: 9MM kızak blowback, AWP sürgü çekme, kelebek bıçak açılış/inceleme/savurma
  private pistolBlowbackElapsed = -1;
  private awpBoltElapsed = -1;
  private knifeFlipProgress = 0;
  private inspectProgress = 0;
  private equipDip = 0;
  private slashProgress = 0;
  private muzzleFlashTimer = 0;
  private muzzleFlashDuration = 0.055;
  private muzzleLightPeak = 0;
  private disposed = false;

  // CS2 tarzı dengeli alt-sağ kadraj tabanı
  private readonly baseX = 0.185;
  private readonly baseY = -0.155;
  private readonly baseZ = 0.46;

  constructor(scene: Scene, camera: Camera) {
    // CS2 duvar içi geçme (wall clipping) kesin çözümü:
    // Viewmodel mesh'leri renderingGroupId=1'de çizilir ve çizim öncesi yalnız derinlik tamponu temizlenir.
    scene.setRenderingAutoClearDepthStencil(1, true, true, false);

    this.root = new TransformNode('viewmodel-root', scene);
    this.root.parent = camera;
    this.root.position.set(this.baseX, this.baseY, this.baseZ);

    // 1) Kameraya bağlı, yalnızca viewmodel mesh'lerine etki eden özel dolgu + kenar (rim) ışıkları
    this.vmFillLight = new PointLight('vm-fill-light', new Vector3(-0.34, 0.52, 0.16), scene);
    this.vmFillLight.parent = camera;
    this.vmFillLight.diffuse = new Color3(0.94, 0.97, 1.0);
    this.vmFillLight.specular = new Color3(0.76, 0.82, 0.9);
    this.vmFillLight.range = 4.5;
    this.vmFillLight.intensity = 1.4;

    this.vmRimLight = new PointLight('vm-rim-light', new Vector3(0.56, 0.34, 0.98), scene);
    this.vmRimLight.parent = camera;
    this.vmRimLight.diffuse = new Color3(0.76, 0.88, 1.0);
    this.vmRimLight.specular = new Color3(0.85, 0.92, 1.0);
    this.vmRimLight.range = 4.8;
    this.vmRimLight.intensity = 1.1;

    // 2) Tüm silahlarda nötr-soğuk koyu gunmetal antrasit çelikler, polimer, zeytin AWP ve ortak CS2 kol/eldiven PBR'leri
    const akDustSteel = this.createAkColdSteelPbr(
      'vm-ak-dust-steel',
      scene,
      '#20252d',
      0.48,
      0.48,
      0.3,
    );
    const akDarkSteel = this.createAkColdSteelPbr(
      'vm-ak-dark-steel',
      scene,
      '#171b21',
      0.42,
      0.52,
      0.26,
    );
    const akBoltSteel = this.createAkColdSteelPbr(
      'vm-ak-bolt-steel',
      scene,
      '#2c323b',
      0.52,
      0.42,
      0.34,
    );

    // Kelebek Bıçak | Tiger Tooth — 512x512 anotlanmış altın kaplan çizgili namlu + parlak altın ağız + siyah/altın sap
    const tigerToothBlade = this.createTigerToothBladePbr('vm-butterfly-tiger-blade', scene);
    const tigerToothEdge = this.createPbr(
      'vm-butterfly-tiger-edge',
      scene,
      new Color3(1.0, 0.86, 0.36),
      0.9,
      0.12,
      0.95,
    );
    const butterflyGoldInlay = this.createPbr(
      'vm-butterfly-gold-inlay',
      scene,
      new Color3(0.92, 0.63, 0.1),
      0.78,
      0.2,
      0.86,
    );
    const butterflyHandleBlack = this.createAkColdSteelPbr(
      'vm-butterfly-handle-black',
      scene,
      '#111318',
      0.56,
      0.3,
      0.5,
    );
    const butterflyPivotSteel = this.createPbr(
      'vm-butterfly-pivot-steel',
      scene,
      new Color3(0.74, 0.78, 0.84),
      0.86,
      0.18,
      0.8,
    );
    const sightDotMat = this.createPbr(
      'vm-sight-dot',
      scene,
      new Color3(0.84, 0.88, 0.85),
      0.0,
      0.45,
      0.5,
    );
    const polymerMat = this.createStippledPolymerPbr('vm-polymer', scene, '#1d2026');
    const awpOlive = this.createStippledPolymerPbr('vm-awp-olive', scene, '#34472d');
    const scopeLens = this.createPbr(
      'vm-scope-lens',
      scene,
      new Color3(0.08, 0.22, 0.38),
      0.24,
      0.1,
      0.95,
    );
    const akWood = this.createWalnutWoodPbr('vm-ak-walnut', scene);
    const akGripBakelite = this.createStippledPolymerPbr('vm-ak-grip-bakelite', scene, '#35201e');

    // Tüm silahlarda ortak koyu zeytin-gri ripstop kumaş kol + katlı manşet + Velcro/saat bandı + mat siyah eldiven
    const akSleeveRipstop = this.createAkOliveRipstopPbr('vm-ak-olive-ripstop', scene, '#414a3f');
    const akCuffRipstop = this.createAkOliveRipstopPbr('vm-ak-olive-cuff', scene, '#363e34');
    const akStrapMat = this.createPbr(
      'vm-ak-wrist-strap',
      scene,
      new Color3(0.11, 0.12, 0.14),
      0.1,
      0.72,
      0.42,
    );
    const akWatchFaceMat = this.createPbr(
      'vm-ak-watch-face',
      scene,
      new Color3(0.05, 0.07, 0.09),
      0.2,
      0.24,
      0.7,
    );
    const akGloveBlack = this.createAkMatteBlackGlovePbr('vm-ak-glove-black', scene);
    const akGloveGuard = this.createPbr(
      'vm-ak-glove-guard',
      scene,
      new Color3(0.08, 0.09, 0.11),
      0.14,
      0.66,
      0.38,
    );

    // 3) Namlu alevi (additive starburst + sıcak çekirdek)
    const flashTex = this.createMuzzleFlashTexture(scene);
    this.flashMaterial = new StandardMaterial('vm-muzzle-flash-mat', scene);
    this.flashMaterial.emissiveTexture = flashTex;
    this.flashMaterial.opacityTexture = flashTex;
    this.flashMaterial.emissiveColor = new Color3(1.0, 0.82, 0.38);
    this.flashMaterial.diffuseColor = Color3.Black();
    this.flashMaterial.specularColor = Color3.Black();
    this.flashMaterial.disableLighting = true;
    this.flashMaterial.backFaceCulling = false;
    this.flashMaterial.alphaMode = Constants.ALPHA_ADD;

    this.flashCoreMaterial = new StandardMaterial('vm-muzzle-core-mat', scene);
    this.flashCoreMaterial.emissiveColor = new Color3(1.0, 0.96, 0.82);
    this.flashCoreMaterial.diffuseColor = Color3.Black();
    this.flashCoreMaterial.disableLighting = true;
    this.flashCoreMaterial.alphaMode = Constants.ALPHA_ADD;

    // Ateş anında çevreyi ve silahı anlık aydınlatan namlu ışığı
    this.muzzleLight = new PointLight('vm-muzzle-light', new Vector3(0, 0.02, 0.84), scene);
    this.muzzleLight.parent = this.root;
    this.muzzleLight.diffuse = new Color3(1.0, 0.8, 0.42);
    this.muzzleLight.specular = new Color3(1.0, 0.86, 0.55);
    this.muzzleLight.range = 7.5;
    this.muzzleLight.intensity = 0;

    // 4) 4 silahın CS2 oran, hiza ve kol/eldiven kurulumu
    this.buildRifleModel(
      scene,
      akDustSteel,
      akDarkSteel,
      akBoltSteel,
      akWood,
      akGripBakelite,
      akGloveBlack,
      akGloveGuard,
      akSleeveRipstop,
      akCuffRipstop,
      akStrapMat,
      akWatchFaceMat,
    );
    this.buildPistolModel(
      scene,
      akDustSteel,
      akDarkSteel,
      polymerMat,
      sightDotMat,
      akGloveBlack,
      akGloveGuard,
      akSleeveRipstop,
      akCuffRipstop,
      akStrapMat,
      akWatchFaceMat,
    );
    this.buildSniperModel(
      scene,
      akDustSteel,
      akDarkSteel,
      akBoltSteel,
      polymerMat,
      awpOlive,
      scopeLens,
      akGloveBlack,
      akGloveGuard,
      akSleeveRipstop,
      akCuffRipstop,
      akStrapMat,
      akWatchFaceMat,
    );
    this.buildKnifeModel(
      scene,
      tigerToothBlade,
      tigerToothEdge,
      butterflyHandleBlack,
      butterflyGoldInlay,
      butterflyPivotSteel,
      akGloveBlack,
      akGloveGuard,
      akSleeveRipstop,
      akCuffRipstop,
      akStrapMat,
      akWatchFaceMat,
    );

    this.syncViewmodelLights();
    this.setActiveWeapon('rifle_ak');
    void this.loadOptionalGlbModels(scene);
  }

  public setActiveWeapon(id: WeaponId): void {
    this.activeWeapon = id;
    for (const [key, node] of this.weaponGroups.entries()) {
      node.setEnabled(key === id);
    }
    this.equipDip = 1;
    this.knifeFlipProgress = id === 'knife_tactical' ? 1 : 0;
    this.inspectProgress = 0;
    this.slashProgress = 0;
    this.pistolBlowbackElapsed = -1;
    this.awpBoltElapsed = -1;
    if (this.pistolSlideNode) {
      this.pistolSlideNode.position.z = 0;
    }
    if (this.awpBoltNode) {
      this.awpBoltNode.position.set(0, 0, 0);
      this.awpBoltNode.rotation.set(0, 0, 0);
    }
    if (this.butterflyRootNode) {
      this.butterflyRootNode.rotation.set(0, 0, 0);
    }
    if (this.butterflySafeHandlePivot) {
      this.butterflySafeHandlePivot.rotation.set(0, 0, 0);
    }
    if (this.butterflyBiteHandlePivot) {
      this.butterflyBiteHandlePivot.rotation.set(0, 0, 0);
    }
    this.kickOffsetZ = 0;
    this.kickVelZ = 0;
    this.kickPitchX = 0;
    this.kickVelPitch = 0;
    this.kickYawY = 0;
    this.kickVelYaw = 0;
    this.kickRollZ = 0;
    this.kickVelRoll = 0;
    this.muzzleFlashTimer = 0;
    this.muzzleLightPeak = 0;
    this.muzzleLight.intensity = 0;
    this.hideAllMuzzleFlashes();
  }

  public triggerInspect(): void {
    if (this.disposed) {
      return;
    }
    this.inspectProgress = 1;
  }

  public triggerFireVisual(recoilYaw: number = 0, sprayIndex: number = 0): void {
    this.inspectProgress = 0;
    if (this.activeWeapon === 'knife_tactical') {
      this.slashProgress = 1;
      return;
    }

    const isSniper = this.activeWeapon === 'sniper_awp';
    const isRifle = this.activeWeapon === 'rifle_ak';
    const isPistol = this.activeWeapon === 'pistol_9mm';
    const spring = RECOIL_CONFIG.viewmodelSpring[this.activeWeapon];

    // Yaylı (spring-damper) tepme hız darbeleri: geriye çekilme, namlu kalkışı, hafif yanal oynama/roll
    const lateralDir =
      Math.abs(recoilYaw) > 0.0005
        ? Math.sign(recoilYaw)
        : sprayIndex % 2 === 0
          ? 1
          : -1;
    const jitter = 0.85 + Math.random() * 0.3;
    this.kickVelZ += spring.kickBackZ * jitter;
    this.kickVelPitch += spring.kickPitchX * jitter;
    this.kickVelYaw += lateralDir * spring.kickYawY * (0.7 + Math.random() * 0.5);
    this.kickVelRoll += -lateralDir * spring.kickRollZ * (0.75 + Math.random() * 0.45);

    // 9MM kızak geri gitme (blowback) ve AWP kurma sürgüsü döngüsü başlat
    if (isPistol) {
      this.pistolBlowbackElapsed = 0;
    } else if (isSniper) {
      this.awpBoltElapsed = 0;
    }

    this.muzzleFlashDuration = isSniper ? 0.072 : isRifle ? 0.056 : 0.044;
    this.muzzleFlashTimer = this.muzzleFlashDuration;
    this.muzzleLightPeak = isSniper ? 7.2 : isRifle ? 5.2 : 3.2;
    this.muzzleLight.intensity = this.muzzleLightPeak;

    const flashNode = this.muzzleFlashes.get(this.activeWeapon);
    if (flashNode) {
      flashNode.setEnabled(true);
      flashNode.rotation.z = Math.random() * Math.PI * 2;
      const scale = (isSniper ? 1.25 : 0.9) + Math.random() * 0.35;
      flashNode.scaling.set(scale, scale, scale);
    }
  }

  public update(params: WeaponViewUpdate): void {
    if (this.disposed) {
      return;
    }

    const dt = params.deltaSeconds;

    // Dürbün açıkken silah viewmodel gizlenir
    const visible = !params.isScoped;
    if (this.root.isEnabled() !== visible) {
      this.root.setEnabled(visible);
    }

    // Dikey/dar mobil ekranlarda namlu/bıçak sağdan kırpılmasın ve butonların altında kalmasın
    const aspect = params.viewportAspect ?? 1.77;
    const isNarrow = aspect < 1.15;
    const isKnife = this.activeWeapon === 'knife_tactical';
    const narrowFactor = Math.max(0, Math.min(1, (1.25 - aspect) / 0.7));
    const targetScale = isKnife
      ? 1.0 - narrowFactor * 0.26
      : isNarrow
        ? 0.82
        : 1.0;
    const xOffset = isKnife
      ? -narrowFactor * 0.075
      : isNarrow
        ? -0.05
        : 0;
    const yOffset = isKnife ? narrowFactor * 0.068 : 0;
    this.root.scaling.set(targetScale, targetScale, targetScale);

    // 1. Yürüyüş sallanması (bobbing) ve bekleme nefesi
    let bobX = 0;
    let bobY = 0;
    if (params.grounded && params.moveRatio > 0.05) {
      this.bobTimer += dt * (7.5 + params.moveRatio * 4.5);
      bobX = Math.cos(this.bobTimer) * 0.011 * params.moveRatio;
      bobY = Math.abs(Math.sin(this.bobTimer)) * 0.012 * params.moveRatio;
    } else {
      this.bobTimer += dt * 1.7;
      bobY = Math.sin(this.bobTimer) * 0.0022;
    }

    // 1b. CS2 bakış ataleti (mouse-look sway), yan strafe eğimi ve zıplama sonrası iniş darbesi
    const lookDx = Math.max(-45, Math.min(45, params.lookDeltaX ?? 0));
    const lookDy = Math.max(-45, Math.min(45, params.lookDeltaY ?? 0));
    const swayLerp = Math.min(1, dt * 11.5);
    const targetSwayX = -lookDx * 0.00075;
    const targetSwayY = lookDy * 0.00055;
    const targetSwayRotY = -lookDx * 0.0018;
    const targetSwayRotZ = lookDx * 0.0014;
    this.swayX += (targetSwayX - this.swayX) * swayLerp;
    this.swayY += (targetSwayY - this.swayY) * swayLerp;
    this.swayRotY += (targetSwayRotY - this.swayRotY) * swayLerp;
    this.swayRotZ += (targetSwayRotZ - this.swayRotZ) * swayLerp;

    const targetStrafeRoll = -(params.strafeX ?? 0) * 0.022;
    this.strafeRoll += (targetStrafeRoll - this.strafeRoll) * Math.min(1, dt * 9.5);

    if (!this.wasGrounded && params.grounded) {
      this.landDipVel += 0.44;
    }
    this.wasGrounded = params.grounded;
    const landDt = Math.min(dt, 0.033);
    this.landDipVel += (-185 * this.landDip - 20 * this.landDipVel) * landDt;
    this.landDip = Math.max(-0.012, Math.min(0.055, this.landDip + this.landDipVel * landDt));

    // 2. Yaylı (spring-damper) ateş geri tepmesi, çekme ve bıçak savurma animasyonu
    const spring = RECOIL_CONFIG.viewmodelSpring[this.activeWeapon];
    const stepDt = Math.min(dt, 0.033);
    const k = spring.stiffness;
    const c = spring.damping;

    this.kickVelZ += (-k * this.kickOffsetZ - c * this.kickVelZ) * stepDt;
    this.kickOffsetZ = Math.max(-0.02, Math.min(0.14, this.kickOffsetZ + this.kickVelZ * stepDt));

    this.kickVelPitch += (-k * this.kickPitchX - c * this.kickVelPitch) * stepDt;
    this.kickPitchX = Math.max(-0.05, Math.min(0.28, this.kickPitchX + this.kickVelPitch * stepDt));

    this.kickVelYaw += (-k * 0.85 * this.kickYawY - c * 0.95 * this.kickVelYaw) * stepDt;
    this.kickYawY = Math.max(-0.1, Math.min(0.1, this.kickYawY + this.kickVelYaw * stepDt));

    this.kickVelRoll += (-k * 0.8 * this.kickRollZ - c * 0.9 * this.kickVelRoll) * stepDt;
    this.kickRollZ = Math.max(-0.14, Math.min(0.14, this.kickRollZ + this.kickVelRoll * stepDt));

    this.equipDip = Math.max(0, this.equipDip - dt * 5.0);

    // 2b. Kelebek bıçak CS2 açılış çevirmesi (flip-open), F inceleme (V-açılımı) ve hızlı savurma yayı
    if (this.knifeFlipProgress > 0) {
      this.knifeFlipProgress = Math.max(0, this.knifeFlipProgress - dt / 0.72);
    }
    if (this.inspectProgress > 0) {
      const inspectDur = this.activeWeapon === 'knife_tactical' ? 1.55 : 1.15;
      this.inspectProgress = Math.max(0, this.inspectProgress - dt / inspectDur);
    }
    const slashCfg = RECOIL_CONFIG.knifeSlash;
    this.slashProgress = Math.max(0, this.slashProgress - dt / Math.max(0.05, slashCfg.durationSeconds));

    let inspectOffX = 0;
    let inspectOffY = 0;
    let inspectOffZ = 0;
    let inspectRotX = 0;
    let inspectRotY = 0;
    let inspectRotZ = 0;
    if (this.inspectProgress > 0 && this.activeWeapon !== 'knife_tactical') {
      const w = Math.sin((1 - this.inspectProgress) * Math.PI);
      inspectOffX = -0.05 * w;
      inspectOffY = 0.03 * w;
      inspectRotY = 0.42 * w;
      inspectRotZ = -0.28 * w;
    }

    if (this.butterflyRootNode && this.butterflySafeHandlePivot && this.butterflyBiteHandlePivot) {
      if (this.knifeFlipProgress > 0) {
        // CS2 kelebek bıçak çekiş: iki sap kısa bir çevirmeyle açılıp tam hizalı şekilde kilitlenir
        const p = 1 - this.knifeFlipProgress; // 0 -> 1
        const openWave = Math.sin(Math.pow(p, 0.78) * Math.PI);
        const twirl = Math.sin(p * Math.PI * 2) * (1 - p);
        this.butterflyRootNode.position.set(0, openWave * 0.02, openWave * 0.015);
        this.butterflyRootNode.rotation.set(twirl * 0.45, openWave * 0.22, -openWave * 0.34);
        this.butterflySafeHandlePivot.rotation.x = openWave * 0.38;
        this.butterflyBiteHandlePivot.rotation.x = -openWave * 1.35;
      } else if (this.inspectProgress > 0 && this.activeWeapon === 'knife_tactical') {
        // CS2 F-tuşu kelebek inceleme: kadraj içinde kalarak iki sapı V açısıyla açar ve altın namluyu sergiler
        const p = 1 - this.inspectProgress;
        const holdWave = Math.sin(p * Math.PI);
        const shimmer = Math.sin(p * Math.PI * 3) * holdWave;
        inspectOffX = -0.045 * holdWave;
        inspectOffY = 0.045 * holdWave;
        inspectOffZ = 0.015 * holdWave;
        inspectRotY = 0.24 * holdWave + shimmer * 0.1;
        inspectRotZ = -0.14 * holdWave;
        this.butterflyRootNode.position.set(0, holdWave * 0.018, 0);
        this.butterflyRootNode.rotation.set(shimmer * 0.14, holdWave * 0.18, -holdWave * 0.2);
        this.butterflySafeHandlePivot.rotation.x = 0.26 * holdWave;
        this.butterflyBiteHandlePivot.rotation.x = -0.68 * holdWave;
      } else if (this.slashProgress > 0) {
        const arc = Math.sin((1 - this.slashProgress) * Math.PI);
        this.butterflyRootNode.position.set(0, 0, 0);
        this.butterflyRootNode.rotation.set(arc * 0.12, 0, -arc * 0.14);
        this.butterflySafeHandlePivot.rotation.x = 0;
        this.butterflyBiteHandlePivot.rotation.x = -arc * 0.12;
      } else {
        // Bekleme pozunda iki sap tam kapalı ve düzgün hizalı (aşağı sarkma yok)
        this.butterflyRootNode.position.set(0, 0, 0);
        this.butterflyRootNode.rotation.set(0, 0, 0);
        this.butterflySafeHandlePivot.rotation.x = 0;
        this.butterflyBiteHandlePivot.rotation.x = 0;
      }
    }

    let slashX = 0;
    let slashY = 0;
    let slashZ = 0;
    let slashRotX = 0;
    let slashRotY = 0;
    let slashRotZ = 0;
    if (this.slashProgress > 0) {
      // Hızlı ileri savurma ve yumuşak dönüş (asimetrik CS2 kesme yayı)
      const phase = 1 - this.slashProgress;
      const arc = Math.sin(Math.pow(phase, 0.72) * Math.PI);
      slashX = -arc * slashCfg.swingX;
      slashY = -arc * slashCfg.swingY;
      slashZ = arc * slashCfg.swingZ;
      slashRotX = arc * slashCfg.rotX;
      slashRotY = arc * slashCfg.rotY;
      slashRotZ = arc * slashCfg.rotZ;
    }

    // 2c. 9MM kızak geri gitme (blowback) animasyonu
    if (this.pistolBlowbackElapsed >= 0 && this.pistolSlideNode) {
      const bb = RECOIL_CONFIG.pistolBlowback;
      this.pistolBlowbackElapsed += dt;
      const total = bb.snapOutSeconds + bb.returnSeconds;
      if (this.pistolBlowbackElapsed >= total) {
        this.pistolSlideNode.position.z = 0;
        this.pistolBlowbackElapsed = -1;
      } else if (this.pistolBlowbackElapsed < bb.snapOutSeconds) {
        const t = this.pistolBlowbackElapsed / bb.snapOutSeconds;
        this.pistolSlideNode.position.z = -bb.travelZ * t;
      } else {
        const t = (this.pistolBlowbackElapsed - bb.snapOutSeconds) / bb.returnSeconds;
        this.pistolSlideNode.position.z = -bb.travelZ * (1 - t) * (1 - t);
      }
    }

    // 2d. AWP atış gecikmesine uyumlu sürgü kolu kaldırma -> geri çekme -> ileri itme -> kilitleme
    let boltDipY = 0;
    let boltTiltZ = 0;
    if (this.awpBoltElapsed >= 0 && this.awpBoltNode) {
      const bc = RECOIL_CONFIG.awpBoltCycle;
      this.awpBoltElapsed += dt;
      const localT = this.awpBoltElapsed - bc.delaySeconds;
      if (localT >= bc.durationSeconds) {
        this.awpBoltNode.position.set(0, 0, 0);
        this.awpBoltNode.rotation.set(0, 0, 0);
        this.awpBoltElapsed = -1;
      } else if (localT > 0) {
        const u = localT / bc.durationSeconds; // 0..1
        let lift = 0;
        let pull = 0;
        if (u < 0.2) {
          lift = u / 0.2;
        } else if (u < 0.5) {
          lift = 1;
          pull = (u - 0.2) / 0.3;
        } else if (u < 0.8) {
          lift = 1;
          pull = 1 - (u - 0.5) / 0.3;
        } else {
          lift = 1 - (u - 0.8) / 0.2;
        }
        this.awpBoltNode.rotation.z = lift * bc.liftAngleRad;
        this.awpBoltNode.position.z = -pull * bc.pullBackZ;
        const bodyWave = Math.sin(u * Math.PI);
        boltDipY = bodyWave * bc.bodyDipY;
        boltTiltZ = bodyWave * bc.bodyTiltZ;
      }
    }

    // 3. Şarjör değiştirme aşağı inip çıkma animasyonu
    let reloadDropY = 0;
    let reloadTiltZ = 0;
    if (params.isReloading) {
      const wave = Math.sin(params.reloadProgress * Math.PI);
      reloadDropY = wave * 0.18;
      reloadTiltZ = wave * 0.34;
    }

    // 4. Namlu alevi ve anlık ışık yumuşak sönümü
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.hideAllMuzzleFlashes();
        this.muzzleLight.intensity = 0;
      } else {
        const ratio = this.muzzleFlashTimer / this.muzzleFlashDuration;
        this.muzzleLight.intensity = this.muzzleLightPeak * ratio * ratio;
        this.flashMaterial.alpha = Math.min(1, ratio * 1.35);
        this.flashCoreMaterial.alpha = ratio;
      }
    }

    this.root.position.set(
      this.baseX + xOffset + bobX + this.swayX + slashX + inspectOffX,
      this.baseY + yOffset - bobY + this.swayY - this.landDip - reloadDropY - boltDipY - this.equipDip * 0.18 + slashY + inspectOffY,
      this.baseZ - this.kickOffsetZ + slashZ + inspectOffZ,
    );
    this.root.rotation.set(
      -this.kickPitchX + this.equipDip * 0.28 + this.landDip * 0.65 + slashRotX + inspectRotX,
      this.kickYawY + this.swayRotY + slashRotY + inspectRotY,
      this.kickRollZ + this.swayRotZ + this.strafeRoll + reloadTiltZ + boltTiltZ + slashRotZ + inspectRotZ,
    );
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.vmFillLight.includedOnlyMeshes = [];
    this.vmRimLight.includedOnlyMeshes = [];
    this.vmFillLight.dispose();
    this.vmRimLight.dispose();
    this.muzzleLight.dispose();

    for (const asset of this.loadedWeaponGlbs.values()) {
      asset.dispose();
    }
    this.loadedWeaponGlbs.clear();
    this.loadedArmsGlb?.dispose();
    this.loadedArmsGlb = null;

    for (const mesh of this.meshes) {
      mesh.dispose();
    }
    this.meshes.length = 0;
    this.litMeshes.length = 0;

    for (const flash of this.muzzleFlashes.values()) {
      flash.dispose();
    }
    this.muzzleFlashes.clear();

    this.pistolSlideNode?.dispose();
    this.pistolSlideNode = null;
    this.awpBoltNode?.dispose();
    this.awpBoltNode = null;
    this.butterflySafeHandlePivot?.dispose();
    this.butterflySafeHandlePivot = null;
    this.butterflyBiteHandlePivot?.dispose();
    this.butterflyBiteHandlePivot = null;
    this.butterflyRootNode?.dispose();
    this.butterflyRootNode = null;

    for (const node of this.proceduralWeaponNodes.values()) {
      node.dispose();
    }
    this.proceduralWeaponNodes.clear();

    for (const node of this.proceduralArmsNodes.values()) {
      node.dispose();
    }
    this.proceduralArmsNodes.clear();

    for (const group of this.weaponGroups.values()) {
      group.dispose();
    }
    this.weaponGroups.clear();
    this.root.dispose();

    for (const mat of this.pbrMaterials) {
      mat.dispose();
    }
    this.pbrMaterials.length = 0;
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
    this.flashMaterial.dispose();
    this.flashCoreMaterial.dispose();
  }

  private syncViewmodelLights(): void {
    const list = [...this.litMeshes];
    this.vmFillLight.includedOnlyMeshes = list;
    this.vmRimLight.includedOnlyMeshes = list;
  }

  /**
   * Namlu eksenini kamera merkezindeki ~20 m ötedeki nişangâh (crosshair) noktasına
   * doğal şekilde hizalayan Euler açılarını hesaplar (Babylon sol-el koordinatında -X = yukarı eğim).
   */
  private computeCrosshairAlignedRotation(
    stancePos: Vector3,
    barrelLocalY: number,
    extraInwardYaw: number,
    rollZ: number,
  ): Vector3 {
    const ox = this.baseX + stancePos.x;
    const oy = this.baseY + stancePos.y + barrelLocalY;
    const oz = this.baseZ + stancePos.z;
    const dz = CROSSHAIR_CONVERGENCE_METERS - oz;

    // -ox: merkeze sol yaw, -oy: merkeze yukarı pitch (sol-el eksende negatif X yukarı kaldırır)
    const yawY = Math.atan2(-ox, dz) - extraInwardYaw;
    const pitchX = -Math.atan2(-oy, Math.hypot(-ox, dz)) - 0.005;
    return new Vector3(pitchX, yawY, rollZ);
  }

  private async loadOptionalGlbModels(scene: Scene): Promise<void> {
    const isDisposed = (): boolean => this.disposed;

    const weaponIds = Object.keys(WEAPON_GLB_FILES) as WeaponId[];
    const weaponPromises = weaponIds.map(async (id) => {
      const parentGroup = this.weaponGroups.get(id);
      if (!parentGroup) {
        return;
      }
      const asset = await tryLoadOptionalGlb(
        scene,
        WEAPON_GLB_FILES[id],
        `glb-weapon-${id}`,
        parentGroup,
        isDisposed,
      );
      if (!asset || this.disposed) {
        asset?.dispose();
        return;
      }
      this.loadedWeaponGlbs.set(id, asset);
      for (const m of asset.meshes) {
        m.receiveShadows = false;
        m.renderingGroupId = 1;
        this.litMeshes.push(m);
      }
      this.proceduralWeaponNodes.get(id)?.setEnabled(false);
      this.syncViewmodelLights();
    });

    const armsPromise = (async () => {
      const asset = await tryLoadOptionalGlb(
        scene,
        ARMS_GLB_FILE,
        'glb-arms',
        this.root,
        isDisposed,
      );
      if (!asset || this.disposed) {
        asset?.dispose();
        return;
      }
      this.loadedArmsGlb = asset;
      for (const m of asset.meshes) {
        m.receiveShadows = false;
        m.renderingGroupId = 1;
        this.litMeshes.push(m);
      }
      for (const procArms of this.proceduralArmsNodes.values()) {
        procArms.setEnabled(false);
      }
      this.syncViewmodelLights();
    })();

    await Promise.all([...weaponPromises, armsPromise]);
  }

  private createWeaponRig(
    id: WeaponId,
    scene: Scene,
    stancePos: Vector3,
    stanceRot: Vector3,
  ): {
    group: TransformNode;
    weaponNode: TransformNode;
    armsNode: TransformNode;
  } {
    const group = new TransformNode(`vm-${id}`, scene);
    group.parent = this.root;
    group.position.copyFrom(stancePos);
    group.rotation.copyFrom(stanceRot);
    this.weaponGroups.set(id, group);

    const weaponNode = new TransformNode(`proc-weapon-${id}`, scene);
    weaponNode.parent = group;
    this.proceduralWeaponNodes.set(id, weaponNode);

    const armsNode = new TransformNode(`proc-arms-${id}`, scene);
    armsNode.parent = group;
    this.proceduralArmsNodes.set(id, armsNode);

    return { group, weaponNode, armsNode };
  }

  // --------------------------------------------------------------------------
  // 1) AK-47M — Referans uyumlu soğuk koyu antrasit çelik + sıcak ceviz + CS2 T-kolu
  // --------------------------------------------------------------------------
  private buildRifleModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    satinSteel: PBRMaterial,
    akWood: PBRMaterial,
    gripMat: PBRMaterial,
    akGloveBlack: PBRMaterial,
    akGloveGuard: PBRMaterial,
    akSleeveRipstop: PBRMaterial,
    akCuffRipstop: PBRMaterial,
    akStrapMat: PBRMaterial,
    akWatchFaceMat: PBRMaterial,
  ): void {
    const stancePos = new Vector3(-0.004, 0.004, 0.025);
    const stanceRot = this.computeCrosshairAlignedRotation(stancePos, 0.006, 0.018, -0.026);
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'rifle_ak',
      scene,
      stancePos,
      stanceRot,
    );

    // Ana çelik gövde (stamped receiver), pürüzsüz soğuk antrasit üst kapak ve saten sürgü
    this.addBox(
      'ak-receiver',
      scene,
      weaponNode,
      { w: 0.052, h: 0.056, d: 0.325 },
      0,
      -0.002,
      -0.01,
      darkSteel,
    );
    const dustCover = this.addBarrel(
      'ak-dustcover-round',
      scene,
      weaponNode,
      0.05,
      0.282,
      0,
      0.027,
      -0.022,
      gunMetal,
      16,
    );
    dustCover.scaling.set(1.02, 1.0, 0.86);
    // Referans görseldeki gibi çok ince preslenmiş üst kapak nervürleri (ahşap şeridi hissi vermez)
    for (const rz of [-0.092, -0.032, 0.028]) {
      const rib = this.addBarrel(
        `ak-rib-${rz}`,
        scene,
        weaponNode,
        0.0504,
        0.005,
        0,
        0.028,
        rz,
        gunMetal,
        14,
      );
      rib.scaling.set(1.02, 1.0, 0.86);
    }

    this.addBox(
      'ak-bolt-carrier',
      scene,
      weaponNode,
      { w: 0.013, h: 0.017, d: 0.11 },
      0.025,
      0.02,
      0.06,
      satinSteel,
    );
    const charging = this.addCapsule(
      'ak-charging',
      scene,
      weaponNode,
      0.0065,
      0.036,
      0.038,
      0.019,
      0.09,
      satinSteel,
    );
    charging.rotation.z = Math.PI / 2;
    this.addBox(
      'ak-selector',
      scene,
      weaponNode,
      { w: 0.007, h: 0.013, d: 0.09 },
      0.029,
      0.004,
      -0.025,
      gunMetal,
    );

    // Arka tanjant gez bloğu
    this.addBox(
      'ak-rearsight-base',
      scene,
      weaponNode,
      { w: 0.038, h: 0.028, d: 0.062 },
      0,
      0.042,
      0.145,
      darkSteel,
    );
    this.addBox(
      'ak-rearsight-leaf',
      scene,
      weaponNode,
      { w: 0.02, h: 0.009, d: 0.052 },
      0,
      0.059,
      0.145,
      gunMetal,
    );

    // Sıcak ceviz ahşap el kundağı (alt + üst) ve çelik yüksük
    const handguardLow = this.addCapsule(
      'ak-handguard-low',
      scene,
      weaponNode,
      0.029,
      0.225,
      0,
      -0.006,
      0.272,
      akWood,
    );
    handguardLow.rotation.x = Math.PI / 2;
    handguardLow.scaling.set(0.96, 1.0, 0.84);
    const handguardTop = this.addCapsule(
      'ak-handguard-top',
      scene,
      weaponNode,
      0.021,
      0.18,
      0,
      0.03,
      0.265,
      akWood,
    );
    handguardTop.rotation.x = Math.PI / 2;
    const ferrule = this.addBarrel(
      'ak-ferrule',
      scene,
      weaponNode,
      0.046,
      0.018,
      0,
      0.01,
      0.382,
      darkSteel,
      12,
    );
    ferrule.scaling.set(0.95, 1.0, 1.15);

    // Silindirik namlu, gaz borusu, gaz bloğu, temizleme çubuğu, eğimli namlu freni ve arpacık
    this.addBarrel('ak-barrel', scene, weaponNode, 0.022, 0.34, 0, 0.006, 0.51, darkSteel, 14);
    this.addBarrel('ak-gastube', scene, weaponNode, 0.019, 0.125, 0, 0.034, 0.4, gunMetal, 12);
    const gasBlock = this.addBox(
      'ak-gasblock',
      scene,
      weaponNode,
      { w: 0.024, h: 0.05, d: 0.026 },
      0,
      0.02,
      0.46,
      darkSteel,
    );
    gasBlock.rotation.x = 0.22;
    this.addBarrel(
      'ak-cleaning-rod',
      scene,
      weaponNode,
      0.0065,
      0.27,
      0,
      -0.014,
      0.49,
      gunMetal,
      8,
    );
    const slantBrake = this.addBarrel(
      'ak-muzzlebrake',
      scene,
      weaponNode,
      0.027,
      0.052,
      0,
      0.006,
      0.695,
      gunMetal,
      14,
    );
    slantBrake.rotation.z = 0.16;

    this.addBox(
      'ak-fs-base',
      scene,
      weaponNode,
      { w: 0.019, h: 0.05, d: 0.02 },
      0,
      0.034,
      0.635,
      darkSteel,
    );
    const sightRingL = this.addCapsule(
      'ak-fs-wing-l',
      scene,
      weaponNode,
      0.0032,
      0.034,
      -0.011,
      0.066,
      0.635,
      darkSteel,
    );
    sightRingL.rotation.z = -0.1;
    const sightRingR = this.addCapsule(
      'ak-fs-wing-r',
      scene,
      weaponNode,
      0.0032,
      0.034,
      0.011,
      0.066,
      0.635,
      darkSteel,
    );
    sightRingR.rotation.z = 0.1;
    this.addBox(
      'ak-fs-post',
      scene,
      weaponNode,
      { w: 0.0036, h: 0.024, d: 0.0045 },
      0,
      0.062,
      0.635,
      darkSteel,
    );

    // Dolgun kavisli çelik AK-47 muz şarjörü + yan pres kaburgaları + alt taban plakası
    const magProfile: Vector3[] = [
      new Vector3(-0.0185, -0.035, 0),
      new Vector3(0.0185, -0.035, 0),
      new Vector3(0.021, 0, 0),
      new Vector3(0.0185, 0.035, 0),
      new Vector3(-0.0185, 0.035, 0),
      new Vector3(-0.021, 0, 0),
      new Vector3(-0.0185, -0.035, 0),
    ];
    const magPath: Vector3[] = [
      new Vector3(0, -0.02, 0.082),
      new Vector3(0, -0.072, 0.09),
      new Vector3(0, -0.128, 0.107),
      new Vector3(0, -0.182, 0.135),
      new Vector3(0, -0.232, 0.172),
    ];
    const curvedMag = MeshBuilder.ExtrudeShape(
      'ak-curved-mag',
      {
        shape: magProfile,
        path: magPath,
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    this.registerLitMesh(curvedMag, weaponNode, darkSteel);

    // Referans görseldeki şarjör yan pres olukları (ince kavisli şeritler)
    for (const side of [-1, 1]) {
      const magRib = MeshBuilder.CreateTube(
        `ak-mag-rib-${side}`,
        {
          path: [
            new Vector3(side * 0.0205, -0.035, 0.085),
            new Vector3(side * 0.0205, -0.128, 0.108),
            new Vector3(side * 0.0205, -0.215, 0.16),
          ],
          radius: 0.0028,
          tessellation: 6,
        },
        scene,
      );
      this.registerLitMesh(magRib, weaponNode, gunMetal);
    }

    const magFloor = this.addBox(
      'ak-mag-floorplate',
      scene,
      weaponNode,
      { w: 0.042, h: 0.012, d: 0.076 },
      0,
      -0.234,
      0.174,
      gunMetal,
    );
    magFloor.rotation.x = 0.52;

    // Sıcak ceviz dipçik + çelik dipçik tabanı + askı halkası + koyu bakalit kabza + tetik korkuluğu
    const stock = this.addCapsule(
      'ak-stock',
      scene,
      weaponNode,
      0.036,
      0.27,
      0,
      -0.024,
      -0.275,
      akWood,
    );
    stock.rotation.x = Math.PI / 2 + 0.07;
    stock.scaling.set(0.68, 1.0, 1.18);
    this.addBox(
      'ak-buttplate',
      scene,
      weaponNode,
      { w: 0.044, h: 0.084, d: 0.016 },
      0,
      -0.032,
      -0.402,
      darkSteel,
    );
    const slingLoop = MeshBuilder.CreateTorus(
      'ak-sling-loop',
      { diameter: 0.024, thickness: 0.004, tessellation: 10 },
      scene,
    );
    slingLoop.position.set(0, -0.074, -0.355);
    slingLoop.rotation.y = Math.PI / 2;
    this.registerLitMesh(slingLoop, weaponNode, gunMetal);

    const grip = this.addCapsule(
      'ak-grip',
      scene,
      weaponNode,
      0.02,
      0.115,
      0,
      -0.082,
      -0.095,
      gripMat,
    );
    grip.rotation.x = -0.28;
    grip.scaling.set(0.84, 1.0, 1.18);
    this.addBox(
      'ak-triggerguard',
      scene,
      weaponNode,
      { w: 0.016, h: 0.007, d: 0.064 },
      0,
      -0.055,
      -0.035,
      darkSteel,
    );

    // Sıfırdan kurulan AK-47M yassı oval kesitli kıvrımlı sol/sağ kol, katlı manşet, Velcro/saat bandı ve mat siyah eldiven
    this.buildAkArmsAndGloves(
      scene,
      armsNode,
      akSleeveRipstop,
      akCuffRipstop,
      akStrapMat,
      akWatchFaceMat,
      akGloveBlack,
      akGloveGuard,
    );

    this.muzzleFlashes.set('rifle_ak', this.createMuzzleFlash(scene, group, 0, 0.006, 0.74, 0.22));
  }

  /**
   * AK-47M için sıfırdan kurulan yassı oval kesitli çok segmentli önkol + kalın katlı kumaş manşet +
   * koyu Velcro/saat kayışı bandı + ahşap alt kundağı sıkıca kavrayan mat siyah taktik eldiven.
   * Tüm ölçüler VIEWMODEL_ARM_CONFIG nesnesinden okunur.
   */
  private buildAkArmsAndGloves(
    scene: Scene,
    parent: TransformNode,
    sleeveMat: PBRMaterial,
    cuffMat: PBRMaterial,
    strapMat: PBRMaterial,
    watchFaceMat: PBRMaterial,
    gloveMat: PBRMaterial,
    guardMat: PBRMaterial,
  ): void {
    const L = VIEWMODEL_ARM_CONFIG.leftArm;
    const H = VIEWMODEL_ARM_CONFIG.leftHand;
    const R = VIEWMODEL_ARM_CONFIG.rightArm;

    // 1) SOL KOL: Sol alt köşeden bileğe incelen, hafif yassı oval kesitli kıvrımlı önkol
    const lElbow = new Vector3(L.elbow.x, L.elbow.y, L.elbow.z);
    const lMid = new Vector3(L.midControl.x, L.midControl.y, L.midControl.z);
    const lWrist = new Vector3(L.wrist.x, L.wrist.y, L.wrist.z);
    const leftSpine = this.sampleQuadraticCurve(lElbow, lMid, lWrist, L.spineSteps);

    this.buildOvalLoftedMesh(
      'ak-l-forearm-oval',
      scene,
      parent,
      leftSpine,
      (t) => L.elbowRadius + (L.wristRadius - L.elbowRadius) * Math.pow(t, 0.92),
      L.ovalSquash,
      L.ringSegments,
      sleeveMat,
    );

    // 2) SOL BİLEK: Belirgin katlanmış kalın kumaş manşet çıkıntısı
    const cuffPts = this.sampleQuadraticSubrange(
      lElbow,
      lMid,
      lWrist,
      L.cuffStartT,
      L.cuffEndT,
      5,
    );
    this.buildOvalLoftedMesh(
      'ak-l-folded-cuff',
      scene,
      parent,
      cuffPts,
      (t) => {
        const baseR = L.elbowRadius + (L.wristRadius - L.elbowRadius) * (L.cuffStartT + t * (L.cuffEndT - L.cuffStartT));
        const lip = 1 + Math.sin(t * Math.PI) * 0.07;
        return baseR * L.cuffRadiusScale * lip;
      },
      L.ovalSquash,
      L.ringSegments,
      cuffMat,
    );

    // 3) SOL BİLEK: Koyu Velcro / saat kayışı bandı + mat saat gövdesi (boşluk ve gri sızma yok)
    const wristTangent = lWrist.subtract(lMid).normalize();
    const strapStart = this.evalQuadratic(lElbow, lMid, lWrist, L.strapStartT);
    const strapEnd = lWrist.add(wristTangent.scale(0.024));
    const strapMid = Vector3.Lerp(strapStart, strapEnd, 0.5);
    this.buildOvalLoftedMesh(
      'ak-l-velcro-strap',
      scene,
      parent,
      [strapStart, strapMid, strapEnd],
      () => L.wristRadius * L.strapRadiusScale,
      L.ovalSquash,
      L.ringSegments,
      strapMat,
    );

    // Eldiven bilek iç geçişi (manşet içinden avuca kesintisiz bağlanır)
    const gloveNeckStart = this.evalQuadratic(lElbow, lMid, lWrist, 0.93);
    const gloveNeckEnd = new Vector3(H.palmPos.x - 0.008, H.palmPos.y - 0.002, H.palmPos.z - 0.024);
    const gloveNeckMid = Vector3.Lerp(gloveNeckStart, gloveNeckEnd, 0.5);
    this.buildOvalLoftedMesh(
      'ak-l-glove-neck',
      scene,
      parent,
      [gloveNeckStart, gloveNeckMid, gloveNeckEnd],
      (t) => L.wristRadius * (0.98 - t * 0.08),
      L.ovalSquash * 0.96,
      14,
      gloveMat,
    );

    // Bilek üst-sol tarafında koyu taktik saat / Velcro toka detayı
    const watchPos = strapMid.add(new Vector3(-0.022, 0.024, -0.002));
    const watchCase = this.addBox(
      'ak-l-watch-case',
      scene,
      parent,
      L.watchSize,
      watchPos.x,
      watchPos.y,
      watchPos.z,
      strapMat,
    );
    watchCase.rotation.set(0.28, 0.42, 0.45);
    const watchDial = this.addBox(
      'ak-l-watch-dial',
      scene,
      parent,
      { w: L.watchSize.w * 0.72, h: 0.004, d: L.watchSize.d * 0.72 },
      watchPos.x - 0.003,
      watchPos.y + 0.005,
      watchPos.z,
      watchFaceMat,
    );
    watchDial.rotation.copyFrom(watchCase.rotation);

    // 4) SOL ELDİVENLİ EL: Alt kundağa tam oturan geniş avuç bloğu (kopuk blok yok)
    const palm = this.addCapsule(
      'ak-l-palm',
      scene,
      parent,
      H.palmSize.w * 0.5,
      H.palmSize.d,
      H.palmPos.x,
      H.palmPos.y,
      H.palmPos.z,
      gloveMat,
    );
    palm.rotation.set(Math.PI / 2 + H.palmRot.x, H.palmRot.y, H.palmRot.z);
    palm.scaling.set(1.0, 1.0, H.palmSize.h / H.palmSize.w);

    // El sırtında mat siyah eklem koruması (knuckle guard + 4 küçük boğum kabartısı)
    const guard = this.addCapsule(
      'ak-l-knuckle-guard',
      scene,
      parent,
      H.knuckleGuardSize.w * 0.65,
      H.knuckleGuardSize.d,
      H.knuckleGuardPos.x,
      H.knuckleGuardPos.y,
      H.knuckleGuardPos.z,
      guardMat,
    );
    guard.rotation.set(Math.PI / 2 + 0.06, 0.08, -0.15);
    guard.scaling.set(0.82, 1.0, 1.25);

    H.knucklePodZOffsets.forEach((dz, idx) => {
      const pod = MeshBuilder.CreateSphere(
        `ak-l-knuckle-pod-${idx}`,
        { diameter: 0.017, segments: 8 },
        scene,
      );
      pod.position.set(H.knuckleGuardPos.x - 0.003, H.knuckleGuardPos.y + 0.003, H.knuckleGuardPos.z + dz);
      pod.scaling.set(0.75, 0.9, 1.0);
      this.registerLitMesh(pod, parent, guardMat);
    });

    // 5) SOL YANA DOĞAL YASLANAN YUVARLAK BAŞPARMAK (2 segmentli pürüzsüz kapsül)
    const thumbBase = new Vector3(H.thumbBase.x, H.thumbBase.y, H.thumbBase.z);
    const thumbJoint = new Vector3(H.thumbJoint.x, H.thumbJoint.y, H.thumbJoint.z);
    const thumbTip = new Vector3(H.thumbTip.x, H.thumbTip.y, H.thumbTip.z);
    this.addRoundedFingerSegment('ak-l-thumb-prox', scene, parent, thumbBase, thumbJoint, H.thumbBaseRadius, gloveMat);
    this.addRoundedFingerSegment('ak-l-thumb-dist', scene, parent, thumbJoint, thumbTip, H.thumbTipRadius, gloveMat);

    // 6) KUNDAĞIN ALT VE SAĞ YANINA KIVRILAN 4 AYRI YUVARLAK PARMAK
    H.fingerZPositions.forEach((fz, fIdx) => {
      const tipY = H.fingerTipHeights[fIdx] ?? 0.003;
      const p0 = new Vector3(0.016, -0.04, fz);
      const p1 = new Vector3(0.032, -0.024, fz);
      const p2 = new Vector3(0.03, tipY, fz + 0.002);
      const rScale = fIdx === 3 ? 0.88 : 1.0;
      this.addRoundedFingerSegment(
        `ak-l-finger-${fIdx}-prox`,
        scene,
        parent,
        p0,
        p1,
        H.fingerBaseRadius * rScale,
        gloveMat,
      );
      this.addRoundedFingerSegment(
        `ak-l-finger-${fIdx}-dist`,
        scene,
        parent,
        p1,
        p2,
        H.fingerTipRadius * rScale,
        gloveMat,
      );
    });

    // 7) SAĞ KOL VE KABZA ELDİVENİ (aynı zeytin-gri ripstop oval kol + katlı manşet + mat siyah eldiven)
    const rElbow = new Vector3(R.elbow.x, R.elbow.y, R.elbow.z);
    const rMid = new Vector3(R.midControl.x, R.midControl.y, R.midControl.z);
    const rWrist = new Vector3(R.wrist.x, R.wrist.y, R.wrist.z);
    const rightSpine = this.sampleQuadraticCurve(rElbow, rMid, rWrist, R.spineSteps);

    this.buildOvalLoftedMesh(
      'ak-r-forearm-oval',
      scene,
      parent,
      rightSpine,
      (t) => R.elbowRadius + (R.wristRadius - R.elbowRadius) * Math.pow(t, 0.92),
      R.ovalSquash,
      R.ringSegments,
      sleeveMat,
    );

    const rCuffPts = this.sampleQuadraticSubrange(
      rElbow,
      rMid,
      rWrist,
      R.cuffStartT,
      R.cuffEndT,
      4,
    );
    this.buildOvalLoftedMesh(
      'ak-r-folded-cuff',
      scene,
      parent,
      rCuffPts,
      (t) => {
        const baseR = R.elbowRadius + (R.wristRadius - R.elbowRadius) * (R.cuffStartT + t * (R.cuffEndT - R.cuffStartT));
        return baseR * R.cuffRadiusScale;
      },
      R.ovalSquash,
      R.ringSegments,
      cuffMat,
    );

    const rGloveStart = this.evalQuadratic(rElbow, rMid, rWrist, 0.92);
    const rGloveEnd = new Vector3(R.palmPos.x + 0.008, R.palmPos.y - 0.006, R.palmPos.z - 0.02);
    this.buildOvalLoftedMesh(
      'ak-r-glove-neck',
      scene,
      parent,
      [rGloveStart, Vector3.Lerp(rGloveStart, rGloveEnd, 0.5), rGloveEnd],
      () => R.wristRadius * 0.95,
      R.ovalSquash,
      12,
      gloveMat,
    );

    const rPalm = this.addCapsule(
      'ak-r-palm',
      scene,
      parent,
      R.palmSize.w * 0.52,
      R.palmSize.h,
      R.palmPos.x,
      R.palmPos.y,
      R.palmPos.z,
      gloveMat,
    );
    rPalm.rotation.set(R.palmRot.x, R.palmRot.y, R.palmRot.z);
    rPalm.scaling.set(0.92, 1.0, 1.18);

    const rGuard = this.addCapsule(
      'ak-r-knuckle-guard',
      scene,
      parent,
      0.012,
      0.06,
      0.032,
      -0.074,
      -0.068,
      guardMat,
    );
    rGuard.rotation.x = -0.24;

    // Tetik parmağı + kabzayı saran 3 yuvarlak parmak + sağ başparmak
    this.addRoundedFingerSegment(
      'ak-r-trigger-finger',
      scene,
      parent,
      new Vector3(0.026, -0.052, -0.078),
      new Vector3(0.017, -0.046, -0.026),
      0.009,
      gloveMat,
    );
    this.addRoundedFingerSegment(
      'ak-r-thumb',
      scene,
      parent,
      new Vector3(-0.012, -0.062, -0.104),
      new Vector3(-0.026, -0.052, -0.064),
      0.0115,
      gloveMat,
    );
    for (let f = 0; f < 3; f += 1) {
      const fy = -0.072 - f * 0.02;
      this.addRoundedFingerSegment(
        `ak-r-grip-finger-${f}`,
        scene,
        parent,
        new Vector3(0.012, fy, -0.076),
        new Vector3(-0.026, fy - 0.004, -0.072),
        0.0096,
        gloveMat,
      );
    }
  }

  private evalQuadratic(p0: Vector3, p1: Vector3, p2: Vector3, t: number): Vector3 {
    const u = 1 - t;
    return new Vector3(
      u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
      u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z,
    );
  }

  private sampleQuadraticCurve(p0: Vector3, p1: Vector3, p2: Vector3, steps: number): Vector3[] {
    const pts: Vector3[] = [];
    for (let i = 0; i <= steps; i += 1) {
      pts.push(this.evalQuadratic(p0, p1, p2, i / steps));
    }
    return pts;
  }

  private sampleQuadraticSubrange(
    p0: Vector3,
    p1: Vector3,
    p2: Vector3,
    tStart: number,
    tEnd: number,
    steps: number,
  ): Vector3[] {
    const pts: Vector3[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = tStart + (tEnd - tStart) * (i / steps);
      pts.push(this.evalQuadratic(p0, p1, p2, t));
    }
    return pts;
  }

  /**
   * Frenet burulması olmadan sabit yukarı eksenli, yassı oval kesitli ve çok segmentli
   * yumuşak incelen kol/manşet yüzeyi (CreateRibbon) üretir.
   */
  private buildOvalLoftedMesh(
    name: string,
    scene: Scene,
    parent: TransformNode,
    spine: readonly Vector3[],
    radiusAt: (t: number) => number,
    ovalSquash: number,
    ringSegments: number,
    material: PBRMaterial,
  ): Mesh {
    const upRef = new Vector3(0, 1, 0);
    const rings: Vector3[][] = [];
    const lastIdx = spine.length - 1;

    for (let i = 0; i <= lastIdx; i += 1) {
      const p = spine[i]!;
      const prev = spine[Math.max(0, i - 1)]!;
      const next = spine[Math.min(lastIdx, i + 1)]!;
      const tangent = next.subtract(prev);
      if (tangent.lengthSquared() < 1e-8) {
        tangent.set(0, 0, 1);
      } else {
        tangent.normalize();
      }

      const right = Vector3.Cross(upRef, tangent);
      if (right.lengthSquared() < 1e-6) {
        right.set(1, 0, 0);
      } else {
        right.normalize();
      }
      const localUp = Vector3.Cross(tangent, right).normalize();

      const t = lastIdx > 0 ? i / lastIdx : 0;
      const rx = radiusAt(t);
      const ry = rx * ovalSquash;

      const ring: Vector3[] = [];
      for (let s = 0; s <= ringSegments; s += 1) {
        const theta = (s / ringSegments) * Math.PI * 2;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        ring.push(
          new Vector3(
            p.x + right.x * (rx * cos) + localUp.x * (ry * sin),
            p.y + right.y * (rx * cos) + localUp.y * (ry * sin),
            p.z + right.z * (rx * cos) + localUp.z * (ry * sin),
          ),
        );
      }
      rings.push(ring);
    }

    const mesh = MeshBuilder.CreateRibbon(
      name,
      {
        pathArray: rings,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    this.registerLitMesh(mesh, parent, material);
    return mesh;
  }

  /**
   * İki eklem noktası arasında yönlendirilmiş yuvarlak parmak kapsülü kurar.
   */
  private addRoundedFingerSegment(
    name: string,
    scene: Scene,
    parent: TransformNode,
    start: Vector3,
    end: Vector3,
    radius: number,
    material: PBRMaterial,
  ): Mesh {
    const dir = end.subtract(start);
    const segLen = Math.max(0.004, dir.length());
    const dirNorm = dir.scale(1 / segLen);
    const totalHeight = Math.max(radius * 2.1, segLen + radius * 1.4);

    const mesh = MeshBuilder.CreateCapsule(
      name,
      { radius, height: totalHeight, tessellation: 10 },
      scene,
    );
    mesh.position.copyFrom(start).addInPlace(end).scaleInPlace(0.5);

    const up = new Vector3(0, 1, 0);
    const dot = Vector3.Dot(up, dirNorm);
    if (dot < -0.9999) {
      mesh.rotationQuaternion = Quaternion.RotationAxis(Axis.X, Math.PI);
    } else if (dot > 0.9999) {
      mesh.rotationQuaternion = Quaternion.Identity();
    } else {
      const axis = Vector3.Cross(up, dirNorm).normalize();
      mesh.rotationQuaternion = Quaternion.RotationAxis(axis, Math.acos(dot));
    }

    this.registerLitMesh(mesh, parent, material);
    return mesh;
  }

  /**
   * VIEWMODEL_ARM_CONFIG tabanlı ortak oval ripstop kol + katlı manşet + koyu Velcro/saat bandı kurucu.
   */
  private buildOvalArmWithCuffAndStrap(
    scene: Scene,
    parent: TransformNode,
    prefix: string,
    spec: OvalArmSpec,
    palmTarget: Vector3,
    withWatch: boolean,
    sleeveMat: PBRMaterial,
    cuffMat: PBRMaterial,
    strapMat: PBRMaterial,
    watchFaceMat: PBRMaterial,
    gloveMat: PBRMaterial,
  ): void {
    const elbow = new Vector3(spec.elbow.x, spec.elbow.y, spec.elbow.z);
    const mid = new Vector3(spec.midControl.x, spec.midControl.y, spec.midControl.z);
    const wrist = new Vector3(spec.wrist.x, spec.wrist.y, spec.wrist.z);
    const spine = this.sampleQuadraticCurve(elbow, mid, wrist, 9);

    // 1) Yassı oval kesitli, dirsekten bileğe incelen kıvrımlı önkol
    this.buildOvalLoftedMesh(
      `${prefix}-forearm-oval`,
      scene,
      parent,
      spine,
      (t) => spec.elbowRadius + (spec.wristRadius - spec.elbowRadius) * Math.pow(t, 0.92),
      spec.ovalSquash,
      16,
      sleeveMat,
    );

    // 2) Bilekte belirgin katlanmış kalın kumaş manşet çıkıntısı
    const cuffPts = this.sampleQuadraticSubrange(elbow, mid, wrist, spec.cuffStartT, spec.cuffEndT, 5);
    this.buildOvalLoftedMesh(
      `${prefix}-folded-cuff`,
      scene,
      parent,
      cuffPts,
      (t) => {
        const baseR =
          spec.elbowRadius +
          (spec.wristRadius - spec.elbowRadius) *
            (spec.cuffStartT + t * (spec.cuffEndT - spec.cuffStartT));
        const lip = 1 + Math.sin(t * Math.PI) * 0.07;
        return baseR * spec.cuffRadiusScale * lip;
      },
      spec.ovalSquash,
      16,
      cuffMat,
    );

    // 3) Koyu Velcro / saat kayışı bilek bandı
    const wristDir = wrist.subtract(mid).normalize();
    const strapStart = this.evalQuadratic(elbow, mid, wrist, spec.strapStartT);
    const strapEnd = wrist.add(wristDir.scale(0.022));
    const strapMid = Vector3.Lerp(strapStart, strapEnd, 0.5);
    this.buildOvalLoftedMesh(
      `${prefix}-velcro-strap`,
      scene,
      parent,
      [strapStart, strapMid, strapEnd],
      () => spec.wristRadius * spec.strapRadiusScale,
      spec.ovalSquash,
      16,
      strapMat,
    );

    // 4) Eldiven bilek iç geçişi (manşet içinden avuca boşluksuz bağlanır)
    const neckStart = this.evalQuadratic(elbow, mid, wrist, 0.92);
    this.buildOvalLoftedMesh(
      `${prefix}-glove-neck`,
      scene,
      parent,
      [neckStart, Vector3.Lerp(neckStart, palmTarget, 0.5), palmTarget],
      (t) => spec.wristRadius * (0.98 - t * 0.1),
      spec.ovalSquash * 0.95,
      14,
      gloveMat,
    );

    if (withWatch) {
      const watchPos = strapMid.add(new Vector3(-0.02, 0.022, -0.002));
      const watchCase = this.addBox(
        `${prefix}-watch-case`,
        scene,
        parent,
        { w: 0.026, h: 0.01, d: 0.03 },
        watchPos.x,
        watchPos.y,
        watchPos.z,
        strapMat,
      );
      watchCase.rotation.set(0.24, 0.36, 0.42);
      const watchDial = this.addBox(
        `${prefix}-watch-dial`,
        scene,
        parent,
        { w: 0.019, h: 0.004, d: 0.022 },
        watchPos.x - 0.002,
        watchPos.y + 0.0045,
        watchPos.z,
        watchFaceMat,
      );
      watchDial.rotation.copyFrom(watchCase.rotation);
    }
  }

  // --------------------------------------------------------------------------
  // 2) 9MM Tabanca — İnce koyu çelik kızak (blowback), çift elle destekli CS2 tutuş
  // --------------------------------------------------------------------------
  private buildPistolModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    sightDotMat: PBRMaterial,
    gloveMat: PBRMaterial,
    guardMat: PBRMaterial,
    sleeveMat: PBRMaterial,
    cuffMat: PBRMaterial,
    strapMat: PBRMaterial,
    watchFaceMat: PBRMaterial,
  ): void {
    const stancePos = new Vector3(-0.024, 0.014, 0.068);
    const stanceRot = this.computeCrosshairAlignedRotation(stancePos, 0.024, 0.012, -0.01);
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'pistol_9mm',
      scene,
      stancePos,
      stanceRot,
    );

    // Hareketli üst kızak (her atışta kısa blowback geri gitme animasyonu için ayrı TransformNode)
    const slideNode = new TransformNode('pistol-slide-node', scene);
    slideNode.parent = weaponNode;
    this.pistolSlideNode = slideNode;

    this.addBox(
      'pistol-slide',
      scene,
      slideNode,
      { w: 0.031, h: 0.034, d: 0.228 },
      0,
      0.025,
      0.064,
      darkSteel,
    );
    // Üst kızak pahlı tepe şeridi
    this.addBox(
      'pistol-slide-top',
      scene,
      slideNode,
      { w: 0.024, h: 0.006, d: 0.224 },
      0,
      0.044,
      0.064,
      gunMetal,
    );
    // Kovan atma penceresi
    this.addBox(
      'pistol-ejection',
      scene,
      slideNode,
      { w: 0.008, h: 0.015, d: 0.046 },
      0.013,
      0.031,
      0.074,
      gunMetal,
    );
    // Arka çekme çentikleri (rear serrations)
    for (let i = 0; i < 5; i += 1) {
      this.addBox(
        `pistol-serr-${i}`,
        scene,
        slideNode,
        { w: 0.033, h: 0.026, d: 0.0035 },
        0,
        0.024,
        -0.034 + i * 0.009,
        gunMetal,
      );
    }

    // Sade 3 noktalı nişangâh (arka çentik + ön arpacık + parlak sade nişan noktaları)
    this.addBox('pistol-rear-sight-l', scene, slideNode, { w: 0.007, h: 0.011, d: 0.013 }, -0.008, 0.05, -0.038, darkSteel);
    this.addBox('pistol-rear-sight-r', scene, slideNode, { w: 0.007, h: 0.011, d: 0.013 }, 0.008, 0.05, -0.038, darkSteel);
    this.addBox('pistol-dot-l', scene, slideNode, { w: 0.0032, h: 0.0032, d: 0.002 }, -0.008, 0.051, -0.045, sightDotMat);
    this.addBox('pistol-dot-r', scene, slideNode, { w: 0.0032, h: 0.0032, d: 0.002 }, 0.008, 0.051, -0.045, sightDotMat);
    this.addBox('pistol-front-sight', scene, slideNode, { w: 0.0055, h: 0.011, d: 0.01 }, 0, 0.05, 0.168, darkSteel);
    this.addBox('pistol-dot-front', scene, slideNode, { w: 0.0032, h: 0.0032, d: 0.002 }, 0, 0.051, 0.162, sightDotMat);

    // Sabit namlu, mat siyah polimer gövde, alt ray, tetik korkuluğu, tetik ve eğimli kabza
    this.addBarrel('pistol-barrel', scene, weaponNode, 0.016, 0.14, 0, 0.024, 0.128, gunMetal, 12);
    this.addBox('pistol-frame', scene, weaponNode, { w: 0.029, h: 0.021, d: 0.2 }, 0, -0.003, 0.052, polymerMat);
    this.addBox('pistol-rail', scene, weaponNode, { w: 0.022, h: 0.007, d: 0.068 }, 0, -0.016, 0.118, polymerMat);
    this.addBox('pistol-triggerguard-bot', scene, weaponNode, { w: 0.013, h: 0.006, d: 0.056 }, 0, -0.042, 0.038, polymerMat);
    this.addBox('pistol-triggerguard-front', scene, weaponNode, { w: 0.013, h: 0.032, d: 0.007 }, 0, -0.027, 0.064, polymerMat);
    const trigger = this.addBox('pistol-trigger', scene, weaponNode, { w: 0.006, h: 0.022, d: 0.008 }, 0, -0.024, 0.034, darkSteel);
    trigger.rotation.x = 0.25;

    const grip = this.addBox('pistol-grip', scene, weaponNode, { w: 0.031, h: 0.112, d: 0.048 }, 0, -0.064, -0.026, polymerMat);
    grip.rotation.x = -0.22;
    this.addBox('pistol-mag-plate', scene, weaponNode, { w: 0.033, h: 0.013, d: 0.052 }, 0, -0.122, -0.04, darkSteel);

    // CS2 çift elle alttan destekli tutuş — ortak yassı oval zeytin-gri ripstop kollar + mat siyah eldiven
    const P = VIEWMODEL_ARM_CONFIG.pistol;
    this.buildOvalArmWithCuffAndStrap(
      scene,
      armsNode,
      'pistol-l',
      P.leftArm,
      new Vector3(-0.024, -0.074, -0.032),
      true,
      sleeveMat,
      cuffMat,
      strapMat,
      watchFaceMat,
      gloveMat,
    );
    this.buildOvalArmWithCuffAndStrap(
      scene,
      armsNode,
      'pistol-r',
      P.rightArm,
      new Vector3(0.02, -0.072, -0.038),
      false,
      sleeveMat,
      cuffMat,
      strapMat,
      watchFaceMat,
      gloveMat,
    );

    // Sağ el (kabzayı saran ana el + knuckle guard + tetik parmağı)
    const rPalm = this.addCapsule('pistol-r-palm', scene, armsNode, 0.024, 0.078, 0.018, -0.066, -0.026, gloveMat);
    rPalm.rotation.set(-0.22, -0.1, 0);
    rPalm.scaling.set(0.86, 1.0, 1.32);
    const rGuard = this.addCapsule('pistol-r-guard', scene, armsNode, 0.011, 0.054, 0.034, -0.06, -0.008, guardMat);
    rGuard.rotation.x = -0.22;
    this.addRoundedFingerSegment('pistol-r-trigger-f', scene, armsNode, new Vector3(0.022, -0.032, -0.004), new Vector3(0.012, -0.026, 0.042), 0.0085, gloveMat);
    this.addRoundedFingerSegment('pistol-r-thumb', scene, armsNode, new Vector3(-0.01, -0.032, -0.042), new Vector3(-0.02, -0.016, 0.002), 0.0105, gloveMat);

    // Sol destek eli (alttan ve önden kavrayan destek avuç + 3 yuvarlak parmak + ileri uzanan başparmak + knuckle guard)
    const lPalm = this.addCapsule('pistol-l-palm', scene, armsNode, 0.025, 0.08, -0.022, -0.072, -0.018, gloveMat);
    lPalm.rotation.set(-0.2, 0.2, -0.14);
    lPalm.scaling.set(0.84, 1.0, 1.34);
    const lGuard = this.addCapsule('pistol-l-guard', scene, armsNode, 0.011, 0.054, -0.035, -0.066, 0.01, guardMat);
    lGuard.rotation.set(-0.18, 0.16, 0);
    // Sol destek başparmağı sürgü altına paralel ileri uzanır
    this.addRoundedFingerSegment('pistol-l-thumb-p', scene, armsNode, new Vector3(-0.028, -0.034, -0.004), new Vector3(-0.024, -0.012, 0.032), 0.0108, gloveMat);
    this.addRoundedFingerSegment('pistol-l-thumb-d', scene, armsNode, new Vector3(-0.024, -0.012, 0.032), new Vector3(-0.018, -0.006, 0.068), 0.0095, gloveMat);
    // Kabza önünü ve altını destekleyen 3 yuvarlak parmak
    for (let f = 0; f < 3; f += 1) {
      const fy = -0.056 - f * 0.02;
      this.addRoundedFingerSegment(
        `pistol-l-finger-${f}`,
        scene,
        armsNode,
        new Vector3(-0.018, fy, 0.008),
        new Vector3(0.022, fy - 0.002, 0.004),
        0.0096,
        gloveMat,
      );
    }

    this.muzzleFlashes.set('pistol_9mm', this.createMuzzleFlash(scene, group, 0, 0.024, 0.23, 0.15));
  }

  // --------------------------------------------------------------------------
  // 3) AWP — Zeytin polimer gövde, uzun namlu+fren, raylı siyah dürbün, hareketli sürgü
  // --------------------------------------------------------------------------
  private buildSniperModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    boltSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    awpOlive: PBRMaterial,
    scopeLens: PBRMaterial,
    gloveMat: PBRMaterial,
    guardMat: PBRMaterial,
    sleeveMat: PBRMaterial,
    cuffMat: PBRMaterial,
    strapMat: PBRMaterial,
    watchFaceMat: PBRMaterial,
  ): void {
    const stancePos = new Vector3(0.006, -0.004, 0.048);
    const stanceRot = this.computeCrosshairAlignedRotation(stancePos, 0.026, 0.016, -0.02);
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'sniper_awp',
      scene,
      stancePos,
      stanceRot,
    );

    // Mat zeytin yeşili polimer gövde, dipçik, yanak dayama ve dipçik pedi
    this.addBox('awp-chassis', scene, weaponNode, { w: 0.06, h: 0.062, d: 0.45 }, 0, -0.012, 0.095, awpOlive);
    this.addBox('awp-stock', scene, weaponNode, { w: 0.052, h: 0.094, d: 0.26 }, 0, -0.024, -0.24, awpOlive);
    this.addBox('awp-cheek', scene, weaponNode, { w: 0.055, h: 0.024, d: 0.125 }, 0, 0.032, -0.22, polymerMat);
    this.addBox('awp-buttpad', scene, weaponNode, { w: 0.052, h: 0.098, d: 0.024 }, 0, -0.026, -0.376, polymerMat);
    const awpGrip = this.addCapsule('awp-grip', scene, weaponNode, 0.019, 0.105, 0, -0.072, -0.098, awpOlive);
    awpGrip.rotation.x = -0.24;

    // Koyu gunmetal çelik üst gövde + üst Picatinny rayı
    this.addBox('awp-receiver', scene, weaponNode, { w: 0.048, h: 0.044, d: 0.27 }, 0, 0.032, 0.04, darkSteel);
    this.addBox('awp-top-rail', scene, weaponNode, { w: 0.024, h: 0.01, d: 0.22 }, 0, 0.058, 0.055, gunMetal);
    for (let i = 0; i < 6; i += 1) {
      this.addBox(`awp-rail-slot-${i}`, scene, weaponNode, { w: 0.026, h: 0.005, d: 0.012 }, 0, 0.064, -0.035 + i * 0.034, darkSteel);
    }

    // Hareketli sağ sürgü kolu grubu (ateş sonrası kurma animasyonu için ayrı TransformNode)
    const boltPivot = new TransformNode('awp-bolt-pivot', scene);
    boltPivot.parent = weaponNode;
    boltPivot.position.set(0.022, 0.034, -0.032);
    const boltNode = new TransformNode('awp-bolt-node', scene);
    boltNode.parent = boltPivot;
    this.awpBoltNode = boltNode;

    this.addBarrel('awp-bolt-body', scene, boltNode, 0.02, 0.12, -0.014, 0, 0.02, boltSteel, 10);
    const boltArm = this.addCapsule('awp-bolt-arm', scene, boltNode, 0.0065, 0.056, 0.022, -0.006, 0, boltSteel);
    boltArm.rotation.z = Math.PI / 2 - 0.36;
    const boltKnob = MeshBuilder.CreateSphere('awp-bolt-knob', { diameter: 0.024, segments: 10 }, scene);
    boltKnob.position.set(0.048, -0.02, 0);
    this.registerLitMesh(boltKnob, boltNode, gunMetal);

    // Koyu gunmetal uzun ağır namlu + çok odacıklı namlu freni + alt şarjör
    this.addBarrel('awp-barrel', scene, weaponNode, 0.025, 0.52, 0, 0.026, 0.51, darkSteel, 14);
    this.addBarrel('awp-muzzle-brake', scene, weaponNode, 0.035, 0.115, 0, 0.026, 0.8, gunMetal, 14);
    this.addBarrel('awp-muzzle-ring', scene, weaponNode, 0.039, 0.018, 0, 0.026, 0.745, darkSteel, 12);
    this.addBox('awp-mag', scene, weaponNode, { w: 0.038, h: 0.088, d: 0.084 }, 0, -0.076, 0.086, polymerMat);
    this.addBox('awp-mag-base', scene, weaponNode, { w: 0.042, h: 0.012, d: 0.088 }, 0, -0.122, 0.086, darkSteel);

    // Üst raylı siyah teleskopik dürbün (halkalar + gövde + ayar taretleri + mercek çanı + hafif cam yansıma)
    this.addBox('awp-ring-1', scene, weaponNode, { w: 0.034, h: 0.03, d: 0.022 }, 0, 0.072, -0.015, gunMetal);
    this.addBox('awp-ring-2', scene, weaponNode, { w: 0.034, h: 0.03, d: 0.022 }, 0, 0.072, 0.13, gunMetal);
    this.addBarrel('awp-scope-tube', scene, weaponNode, 0.034, 0.28, 0, 0.095, 0.06, polymerMat, 14);
    this.addBarrel('awp-scope-front', scene, weaponNode, 0.054, 0.088, 0, 0.095, 0.222, darkSteel, 14);
    this.addBarrel('awp-scope-rear', scene, weaponNode, 0.045, 0.056, 0, 0.095, -0.092, darkSteel, 14);
    this.addBarrel('awp-scope-lens', scene, weaponNode, 0.039, 0.01, 0, 0.095, -0.119, scopeLens, 14);
    this.addTaperedLimb('awp-turret-top', scene, weaponNode, 0.018, 0.018, 0.02, 0, 0.119, 0.06, gunMetal);
    const sideTurret = this.addTaperedLimb('awp-turret-side', scene, weaponNode, 0.018, 0.018, 0.022, 0.024, 0.095, 0.06, gunMetal);
    sideTurret.rotation.z = Math.PI / 2;

    // Ortak CS2 yassı oval ripstop kollar + katlı manşet + Velcro/saat bandı + eklem korumalı mat siyah eldivenler
    const A = VIEWMODEL_ARM_CONFIG.awp;
    this.buildOvalArmWithCuffAndStrap(
      scene,
      armsNode,
      'awp-l',
      A.leftArm,
      new Vector3(-0.008, -0.05, 0.226),
      true,
      sleeveMat,
      cuffMat,
      strapMat,
      watchFaceMat,
      gloveMat,
    );
    this.buildOvalArmWithCuffAndStrap(
      scene,
      armsNode,
      'awp-r',
      A.rightArm,
      new Vector3(0.018, -0.078, -0.112),
      false,
      sleeveMat,
      cuffMat,
      strapMat,
      watchFaceMat,
      gloveMat,
    );

    // Sol eldivenli el (AWP zeytin gövdesini alttan kavrar)
    const lPalm = this.addCapsule('awp-l-palm', scene, armsNode, 0.038, 0.1, -0.002, -0.05, 0.246, gloveMat);
    lPalm.rotation.set(Math.PI / 2 + 0.06, 0.08, -0.1);
    lPalm.scaling.set(1.0, 1.0, 0.54);
    const lGuard = this.addCapsule('awp-l-guard', scene, armsNode, 0.011, 0.082, -0.036, -0.042, 0.25, guardMat);
    lGuard.rotation.set(Math.PI / 2 + 0.06, 0.08, -0.15);
    this.addRoundedFingerSegment('awp-l-thumb-p', scene, armsNode, new Vector3(-0.03, -0.034, 0.222), new Vector3(-0.036, -0.008, 0.252), 0.0125, gloveMat);
    this.addRoundedFingerSegment('awp-l-thumb-d', scene, armsNode, new Vector3(-0.036, -0.008, 0.252), new Vector3(-0.03, 0.01, 0.284), 0.011, gloveMat);
    for (let f = 0; f < 4; f += 1) {
      const fz = 0.28 - f * 0.021;
      const p0 = new Vector3(0.018, -0.046, fz);
      const p1 = new Vector3(0.035, -0.028, fz);
      const p2 = new Vector3(0.034, -0.002, fz + 0.002);
      const s = f === 3 ? 0.88 : 1.0;
      this.addRoundedFingerSegment(`awp-l-f-${f}-p`, scene, armsNode, p0, p1, 0.0102 * s, gloveMat);
      this.addRoundedFingerSegment(`awp-l-f-${f}-d`, scene, armsNode, p1, p2, 0.0092 * s, gloveMat);
    }

    // Sağ eldivenli el (kabzayı ve tetiği kavrar)
    const rPalm = this.addCapsule('awp-r-palm', scene, armsNode, 0.033, 0.074, 0.012, -0.074, -0.094, gloveMat);
    rPalm.rotation.x = -0.22;
    rPalm.scaling.set(0.92, 1.0, 1.18);
    const rGuard = this.addCapsule('awp-r-guard', scene, armsNode, 0.012, 0.058, 0.034, -0.066, -0.068, guardMat);
    rGuard.rotation.x = -0.22;
    this.addRoundedFingerSegment('awp-r-trigger-f', scene, armsNode, new Vector3(0.026, -0.046, -0.076), new Vector3(0.018, -0.04, -0.028), 0.009, gloveMat);
    this.addRoundedFingerSegment('awp-r-thumb', scene, armsNode, new Vector3(-0.012, -0.054, -0.104), new Vector3(-0.026, -0.044, -0.064), 0.0112, gloveMat);
    for (let f = 0; f < 3; f += 1) {
      const fy = -0.064 - f * 0.02;
      this.addRoundedFingerSegment(`awp-r-f-${f}`, scene, armsNode, new Vector3(0.012, fy, -0.078), new Vector3(-0.026, fy - 0.004, -0.072), 0.0096, gloveMat);
    }

    this.muzzleFlashes.set('sniper_awp', this.createMuzzleFlash(scene, group, 0, 0.026, 0.88, 0.28));
  }

  // --------------------------------------------------------------------------
  // 4) CS2 Kelebek Bıçak | Tiger Tooth — Özel 3D poligon balisong namlu + 512px Tiger Tooth + kavisli siyah/altın saplar
  // --------------------------------------------------------------------------
  private buildKnifeModel(
    scene: Scene,
    tigerToothBlade: PBRMaterial,
    tigerToothEdge: PBRMaterial,
    handleBlack: PBRMaterial,
    goldInlay: PBRMaterial,
    pivotSteel: PBRMaterial,
    gloveMat: PBRMaterial,
    guardMat: PBRMaterial,
    sleeveMat: PBRMaterial,
    cuffMat: PBRMaterial,
    strapMat: PBRMaterial,
    watchFaceMat: PBRMaterial,
  ): void {
    // Sağ-alt CS2 bıçak kadrajı: bıçak ileri ve hafif sola (nişangâha) bakar, ekran dışına taşmaz
    const { weaponNode, armsNode } = this.createWeaponRig(
      'knife_tactical',
      scene,
      new Vector3(-0.025, 0.028, 0.045),
      new Vector3(0, 0, 0),
    );

    // Kelebek bıçak montaj düğümü:
    // - İleri ve hafif sola (-0.34 rad) + hafif yatık (+0.20 rad roll) durur
    // - Altın-siyah Tiger Tooth namlu yüzü kameraya dönük ve kadrajda tam görünür
    // - İki kapalı sap geriye (-Z) doğru sağ elin avucuna düzgünce oturur, aşağı sarkmaz
    const knifeMount = new TransformNode('butterfly-knife-mount', scene);
    knifeMount.parent = weaponNode;
    knifeMount.position.set(0.0, -0.005, 0.045);
    knifeMount.rotation.set(-0.05, -0.34, 0.2);
    knifeMount.scaling.set(0.9, 0.9, 0.9);

    // Kelebek bıçak ana çevirme düğümü (CS2 açılış çevirmesi, F inceleme ve savurma için)
    const knifeRoot = new TransformNode('butterfly-knife-root', scene);
    knifeRoot.parent = knifeMount;
    knifeRoot.position.set(0, 0, 0);
    this.butterflyRootNode = knifeRoot;

    // 1) ÖZEL 3D POLİGON CS2 BUTTERFLY NAMLU (çift pahlı elmas kesit, içbükey clip-point uç,
    //    sırt basamağı, choil oyuğu ve sıfır bozulmalı düzlemsel Tiger Tooth UV projeksiyonu)
    const bladeMesh = this.buildButterflyBladeMesh('butterfly-tiger-blade-custom', scene);
    this.registerLitMesh(bladeMesh, knifeRoot, tigerToothBlade);

    // Namlu alt kavisinde jilet parlaklığında bilenmiş altın-çelik keskin ağız şeridi
    const edgePath: Vector3[] = [
      new Vector3(0, -0.018, 0.03),
      new Vector3(0, -0.014, 0.062),
      new Vector3(0, 0.004, 0.104),
      new Vector3(0, 0.032, 0.148),
      new Vector3(0, 0.068, 0.19),
      new Vector3(0, 0.112, 0.228),
      new Vector3(0, 0.156, 0.26),
      new Vector3(0, 0.184, 0.278),
    ];
    const edgeBevel = MeshBuilder.CreateTube(
      'butterfly-tiger-edge',
      { path: edgePath, radius: 0.0017, tessellation: 6 },
      scene,
    );
    edgeBevel.scaling.set(0.55, 1.0, 1.0);
    this.registerLitMesh(edgeBevel, knifeRoot, tigerToothEdge);

    // CS2 Kelebek Bıçağa özgü namlu dibi koyu oyuk yuvası (tang cutout + iki yüzde altın çerçeve)
    const bladeCutout = MeshBuilder.CreateCylinder(
      'butterfly-blade-cutout',
      { diameter: 0.013, height: 0.0102, tessellation: 14 },
      scene,
    );
    bladeCutout.position.set(0, 0.018, 0.048);
    bladeCutout.rotation.z = Math.PI / 2;
    this.registerLitMesh(bladeCutout, knifeRoot, handleBlack);

    for (const side of [-1, 1] as const) {
      const bladeCutoutRim = MeshBuilder.CreateTorus(
        `butterfly-blade-cutout-rim-${side}`,
        { diameter: 0.0145, thickness: 0.0022, tessellation: 14 },
        scene,
      );
      bladeCutoutRim.position.set(side * 0.0043, 0.018, 0.048);
      bladeCutoutRim.rotation.y = Math.PI / 2;
      this.registerLitMesh(bladeCutoutRim, knifeRoot, tigerToothEdge);
    }

    // Sırt başlangıcında 4 ince kavrama çentiği (jimping)
    for (let j = 0; j < 4; j += 1) {
      const notch = this.addBox(
        `butterfly-jimping-${j}`,
        scene,
        knifeRoot,
        { w: 0.0056, h: 0.0045, d: 0.0042 },
        0,
        0.034 + j * 0.0042,
        0.042 + j * 0.0085,
        tigerToothBlade,
      );
      notch.rotation.x = -0.45;
    }

    // 2) ÇİFT BÜYÜK DAİRESEL MAFSAL HALKASI + ÇELİK TORX VİDA PİMLERİ (görseldeki en belirgin silüet)
    for (const [tag, py, pz] of [
      ['safe', 0.017, -0.002],
      ['bite', -0.016, 0.008],
    ] as const) {
      // Dış siyah anotlanmış mafsal yuvası
      const housing = MeshBuilder.CreateCylinder(
        `butterfly-pivot-housing-${tag}`,
        { diameter: 0.025, height: 0.025, tessellation: 16 },
        scene,
      );
      housing.position.set(0, py, pz);
      housing.rotation.z = Math.PI / 2;
      this.registerLitMesh(housing, knifeRoot, handleBlack);

      // İki yanda ince pahlı metal halka çerçevesi
      for (const side of [-1, 1] as const) {
        const ring = MeshBuilder.CreateTorus(
          `butterfly-pivot-ring-${tag}-${side}`,
          { diameter: 0.019, thickness: 0.0028, tessellation: 16 },
          scene,
        );
        ring.position.set(side * 0.0124, py, pz);
        ring.rotation.y = Math.PI / 2;
        this.registerLitMesh(ring, knifeRoot, pivotSteel);
      }

      // Parlak gümüş-çelik merkez Torx mafsal pimi
      const pin = MeshBuilder.CreateCylinder(
        `butterfly-pivot-pin-${tag}`,
        { diameter: 0.01, height: 0.029, tessellation: 12 },
        scene,
      );
      pin.position.set(0, py, pz);
      pin.rotation.z = Math.PI / 2;
      this.registerLitMesh(pin, knifeRoot, pivotSteel);
    }

    // İki mafsal arasında küçük çelik tang stop pimi
    const zenPin = MeshBuilder.CreateCylinder(
      'butterfly-zen-pin',
      { diameter: 0.006, height: 0.024, tessellation: 8 },
      scene,
    );
    zenPin.position.set(0, 0.001, 0.015);
    zenPin.rotation.z = Math.PI / 2;
    this.registerLitMesh(zenPin, knifeRoot, pivotSteel);

    // 3) İKİ PARÇALI DÜZGÜN HİZALI KELEBEK SAPLARI (aşağı sarkmaz, avuç içine tam oturur)
    const safePivot = new TransformNode('butterfly-safe-pivot', scene);
    safePivot.parent = knifeRoot;
    safePivot.position.set(0, 0.015, -0.002);
    this.butterflySafeHandlePivot = safePivot;

    const bitePivot = new TransformNode('butterfly-bite-pivot', scene);
    bitePivot.parent = knifeRoot;
    bitePivot.position.set(0, -0.015, 0.004);
    this.butterflyBiteHandlePivot = bitePivot;

    this.buildButterflyHandleBar(scene, safePivot, 'safe', 1, handleBlack, goldInlay, pivotSteel, false);
    this.buildButterflyHandleBar(scene, bitePivot, 'bite', -1, handleBlack, goldInlay, pivotSteel, true);

    // 4) ORTAK ZEYTİN-GRİ RİPSTOP KOLLAR + KATLI MANŞET + VELCRO BANDI + MAT SİYAH ELDİVENLER
    //    - Sağ el: Kendi yerel düğümünde (rightHandNode) sapı boşluksuz ve bitişik 4 kısa parmakla kavrar
    //    - Sol el: Ekran ortasına çubuk uzatmaz; alt-sol kenarda kompakt, yumuşak bükümlü kapalı hazır duruşta bekler
    const K = VIEWMODEL_ARM_CONFIG.knife;
    this.buildOvalArmWithCuffAndStrap(
      scene,
      armsNode,
      'knife-l',
      K.leftArm,
      new Vector3(-0.245, -0.135, -0.015),
      true,
      sleeveMat,
      cuffMat,
      strapMat,
      watchFaceMat,
      gloveMat,
    );
    this.buildOvalArmWithCuffAndStrap(
      scene,
      armsNode,
      'knife-r',
      K.rightArm,
      new Vector3(0.044, -0.012, -0.026),
      false,
      sleeveMat,
      cuffMat,
      strapMat,
      watchFaceMat,
      gloveMat,
    );

    // SAĞ EL (knifeMount ile aynı eksende ayrı yerel düğüm -> sapla sıfır çakışma, kopuk parmak yok)
    const rightHandNode = new TransformNode('knife-r-hand-node', scene);
    rightHandNode.parent = armsNode;
    rightHandNode.position.copyFrom(knifeMount.position);
    rightHandNode.rotation.copyFrom(knifeMount.rotation);
    rightHandNode.scaling.copyFrom(knifeMount.scaling);

    // Dolgun mat siyah avuç bloğu (sapların sağ-dış ve alt yüzeyini sıkıca sarar)
    const rPalm = this.addCapsule(
      'knife-r-palm',
      scene,
      rightHandNode,
      0.024,
      0.094,
      0.023,
      -0.004,
      -0.068,
      gloveMat,
    );
    rPalm.rotation.x = Math.PI / 2;
    rPalm.scaling.set(0.86, 1.0, 1.24);

    // Avuç üst-dış eklem koruması (knuckle guard)
    const rGuard = this.addCapsule(
      'knife-r-guard',
      scene,
      rightHandNode,
      0.0105,
      0.072,
      0.036,
      0.003,
      -0.056,
      guardMat,
    );
    rGuard.rotation.x = Math.PI / 2;
    rGuard.scaling.set(0.75, 1.0, 1.15);

    // Sağ elin 4 kısa, hafif kıvrımlı ve birbirine bitişik parmağı (sapın altından sol yüzüne sarılır)
    for (let f = 0; f < 4; f += 1) {
      const fz = -0.026 - f * 0.0185;
      const rScale = f === 3 ? 0.9 : 1.0;
      const p0 = new Vector3(0.018, -0.022, fz);
      const p1 = new Vector3(-0.016, -0.021, fz);
      const p2 = new Vector3(-0.018, 0.006, fz + 0.001);
      this.addRoundedFingerSegment(
        `knife-r-f-${f}-p`,
        scene,
        rightHandNode,
        p0,
        p1,
        0.0098 * rScale,
        gloveMat,
      );
      this.addRoundedFingerSegment(
        `knife-r-f-${f}-d`,
        scene,
        rightHandNode,
        p1,
        p2,
        0.009 * rScale,
        gloveMat,
      );
    }

    // Sağ başparmak üstten yana kıvrılarak mafsal gerisinde doğal destek verir
    this.addRoundedFingerSegment(
      'knife-r-thumb-p',
      scene,
      rightHandNode,
      new Vector3(0.014, 0.018, -0.072),
      new Vector3(-0.011, 0.028, -0.044),
      0.0112,
      gloveMat,
    );
    this.addRoundedFingerSegment(
      'knife-r-thumb-d',
      scene,
      rightHandNode,
      new Vector3(-0.011, 0.028, -0.044),
      new Vector3(-0.017, 0.022, -0.018),
      0.0098,
      gloveMat,
    );

    // SOL EL (alt-sol kenarda kompakt, yumuşak bükümlü kapalı dengeli duruş — uzun çubuk parmak yok)
    const leftHandNode = new TransformNode('knife-l-hand-node', scene);
    leftHandNode.parent = armsNode;
    leftHandNode.position.set(-0.245, -0.135, -0.015);
    leftHandNode.rotation.set(0.16, 0.38, -0.22);

    const lPalm = this.addCapsule(
      'knife-l-palm',
      scene,
      leftHandNode,
      0.027,
      0.074,
      0,
      0,
      0.024,
      gloveMat,
    );
    lPalm.rotation.x = Math.PI / 2;
    lPalm.scaling.set(1.12, 1.0, 0.72);

    const lGuard = this.addCapsule(
      'knife-l-guard',
      scene,
      leftHandNode,
      0.0095,
      0.056,
      0,
      0.016,
      0.048,
      guardMat,
    );
    lGuard.rotation.z = Math.PI / 2;

    // 4 kısa, yumuşak bükümlü ve avuca bitişik kapalı parmak
    for (let f = 0; f < 4; f += 1) {
      const fx = -0.024 + f * 0.016;
      const rScale = f === 0 ? 0.9 : 1.0;
      const p0 = new Vector3(fx, 0.006, 0.052);
      const p1 = new Vector3(fx, -0.01, 0.068);
      const p2 = new Vector3(fx, -0.022, 0.048);
      this.addRoundedFingerSegment(
        `knife-l-f-${f}-p`,
        scene,
        leftHandNode,
        p0,
        p1,
        0.0092 * rScale,
        gloveMat,
      );
      this.addRoundedFingerSegment(
        `knife-l-f-${f}-d`,
        scene,
        leftHandNode,
        p1,
        p2,
        0.0084 * rScale,
        gloveMat,
      );
    }

    // Sol başparmak elin iç yanında kompakt şekilde kıvrılır
    this.addRoundedFingerSegment(
      'knife-l-thumb-p',
      scene,
      leftHandNode,
      new Vector3(0.026, -0.002, 0.024),
      new Vector3(0.032, -0.008, 0.048),
      0.0102,
      gloveMat,
    );
    this.addRoundedFingerSegment(
      'knife-l-thumb-d',
      scene,
      leftHandNode,
      new Vector3(0.032, -0.008, 0.048),
      new Vector3(0.018, -0.014, 0.062),
      0.009,
      gloveMat,
    );
  }

  /**
   * CS2 Kelebek Bıçağın ikonik kavisli clip-point, sırt basamaklı ve çift pahlı (elmas kesitli)
   * 3D namlu geometrisini sıfır UV bozulmasıyla (düzlemsel yan projeksiyon) üretir.
   */
  private buildButterflyBladeMesh(name: string, scene: Scene): Mesh {
    // [z, yEdge (keskin ağız), ySpine (sırt profili), halfThick (orta pah sırtı), spineHalfThick]
    const stations: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-0.004, -0.022, 0.025, 0.0042, 0.0032], // Mafsal tang dibi
      [0.018, -0.02, 0.029, 0.0045, 0.0032], // Choil öncesi tang
      [0.032, -0.018, 0.032, 0.0044, 0.0028], // Keskin ağız başı
      [0.056, -0.015, 0.044, 0.0045, 0.0027], // Sırt yükselme basamağı (tang horn)
      [0.082, -0.005, 0.046, 0.0044, 0.0025], // Sırt çentik girintisi sonrası
      [0.112, 0.01, 0.062, 0.0043, 0.0024], // Orta gövde başı
      [0.146, 0.032, 0.086, 0.0041, 0.0023], // Kavisli göbek
      [0.18, 0.06, 0.114, 0.0038, 0.0021], // Clip-point omuz tepesi
      [0.204, 0.086, 0.128, 0.0033, 0.0017], // İçbükey clip-point başlangıcı
      [0.228, 0.114, 0.141, 0.0026, 0.0013], // İçbükey clip-point ortası
      [0.252, 0.146, 0.158, 0.0017, 0.0009], // Sivri uç geçişi
      [0.278, 0.184, 0.1845, 0.0004, 0.0003], // Jilet sivri uç (needle tip)
    ];

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    type P3 = readonly [number, number, number];
    const uvOf = (p: P3): readonly [number, number] => [
      (p[2] + 0.01) / 0.29,
      (p[1] + 0.03) / 0.22,
    ];

    const pushQuad = (a: P3, b: P3, c: P3, d: P3, n: P3): void => {
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      const nx = n[0] / len;
      const ny = n[1] / len;
      const nz = n[2] / len;
      const baseIdx = positions.length / 3;
      const pts: readonly P3[] = [a, b, c, d];
      for (const p of pts) {
        positions.push(p[0], p[1], p[2]);
        normals.push(nx, ny, nz);
        const [u, v] = uvOf(p);
        uvs.push(u, v);
      }
      // Babylon sol-el ön yüz kuralı: cross(b-a, c-a) · n < 0
      const e1x = b[0] - a[0];
      const e1y = b[1] - a[1];
      const e1z = b[2] - a[2];
      const e2x = c[0] - a[0];
      const e2y = c[1] - a[1];
      const e2z = c[2] - a[2];
      const cx = e1y * e2z - e1z * e2y;
      const cy = e1z * e2x - e1x * e2z;
      const cz = e1x * e2y - e1y * e2x;
      if (cx * nx + cy * ny + cz * nz < 0) {
        indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
      } else {
        indices.push(baseIdx, baseIdx + 2, baseIdx + 1, baseIdx, baseIdx + 3, baseIdx + 2);
      }
    };

    for (let i = 0; i < stations.length - 1; i += 1) {
      const s0 = stations[i]!;
      const s1 = stations[i + 1]!;
      const [z0, e0, sp0, ht0, st0] = s0;
      const [z1, e1, sp1, ht1, st1] = s1;

      // Birincil taşlama pahı (primary grind ridge) namlu yüksekliğinin %56'sında oturur
      const r0 = e0 + (sp0 - e0) * 0.56;
      const r1 = e1 + (sp1 - e1) * 0.56;
      const edgeHalf = 0.00045;

      for (const side of [-1, 1] as const) {
        const pEdge0: P3 = [side * edgeHalf, e0, z0];
        const pEdge1: P3 = [side * edgeHalf, e1, z1];
        const pRidge0: P3 = [side * ht0, r0, z0];
        const pRidge1: P3 = [side * ht1, r1, z1];
        const pSpine0: P3 = [side * st0, sp0, z0];
        const pSpine1: P3 = [side * st1, sp1, z1];

        // Alt keskin taşlama pahı (hafif aşağı-dışa bakan parıltılı yüzey)
        pushQuad(pEdge0, pRidge0, pRidge1, pEdge1, [side * 0.94, -0.34, 0.05]);
        // Üst düz Tiger Tooth yüzeyi (güneşi ve kaplan çizgilerini net yansıtır)
        pushQuad(pRidge0, pSpine0, pSpine1, pRidge1, [side * 0.98, 0.18, -0.04]);
      }

      // Üst sırt şeridi (spine) ve alt ince keskin ağız kapanışı
      pushQuad(
        [-st0, sp0, z0],
        [st0, sp0, z0],
        [st1, sp1, z1],
        [-st1, sp1, z1],
        [0, 0.85, -0.52],
      );
      pushQuad(
        [-edgeHalf, e0, z0],
        [edgeHalf, e0, z0],
        [edgeHalf, e1, z1],
        [-edgeHalf, e1, z1],
        [0, -0.82, 0.57],
      );
    }

    // Arka tang kapanış yüzü
    const sFirst = stations[0]!;
    pushQuad(
      [-sFirst[4], sFirst[2], sFirst[0]],
      [sFirst[4], sFirst[2], sFirst[0]],
      [sFirst[3], sFirst[1], sFirst[0]],
      [-sFirst[3], sFirst[1], sFirst[0]],
      [0, 0, -1],
    );

    const mesh = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = positions;
    vd.normals = normals;
    vd.uvs = uvs;
    vd.indices = indices;
    vd.applyToMesh(mesh);
    return mesh;
  }

  /**
   * Kelebek bıçağın görseldeki gibi zarif kavisli (muz eğimli) siyah anotlanmış sap kolunu +
   * iki yandaki belirgin uzun altın-kehribar oyuk dolgularını + küçük altın aksan yuvasını +
   * çelik vida pimlerini ve kilit mandalını (T-latch) oluşturur.
   */
  private buildButterflyHandleBar(
    scene: Scene,
    pivot: TransformNode,
    tag: string,
    curveSign: 1 | -1,
    handleBlack: PBRMaterial,
    goldInlay: PBRMaterial,
    pivotSteel: PBRMaterial,
    withLatch: boolean,
  ): void {
    // Pahlı sekizgen siyah sap kesiti
    const barProfile: Vector3[] = [
      new Vector3(-0.0085, -0.0095, 0),
      new Vector3(0.0085, -0.0095, 0),
      new Vector3(0.011, -0.0045, 0),
      new Vector3(0.011, 0.0045, 0),
      new Vector3(0.0085, 0.0095, 0),
      new Vector3(-0.0085, 0.0095, 0),
      new Vector3(-0.011, 0.0045, 0),
      new Vector3(-0.011, -0.0045, 0),
      new Vector3(-0.0085, -0.0095, 0),
    ];
    // Düzgün hizalı, kompakt ve aşağı sarkmayan kelebek sapı omurgası (avuç içine tam oturur)
    const barPath: Vector3[] = [
      new Vector3(0, 0, -0.004),
      new Vector3(0, curveSign * 0.001, -0.044),
      new Vector3(0, curveSign * 0.002, -0.092),
      new Vector3(0, curveSign * 0.0015, -0.138),
    ];
    const bar = MeshBuilder.ExtrudeShape(
      `butterfly-handle-${tag}`,
      {
        shape: barProfile,
        path: barPath,
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    this.registerLitMesh(bar, pivot, handleBlack);

    // Her iki yüzde düzgün hizalı altın-kehribar iç oyuk şeridi + küçük mafsal yanı altın yuva
    for (const side of [-1, 1] as const) {
      const mainInlayPath: Vector3[] = [
        new Vector3(0, curveSign * 0.001, -0.046),
        new Vector3(0, curveSign * 0.002, -0.088),
        new Vector3(0, curveSign * 0.0015, -0.124),
      ];
      const mainInlay = MeshBuilder.CreateTube(
        `butterfly-inlay-main-${tag}-${side}`,
        { path: mainInlayPath, radius: 0.0052, tessellation: 10, cap: Mesh.CAP_ALL },
        scene,
      );
      mainInlay.scaling.set(0.35, 1.0, 1.0);
      mainInlay.position.x = side * 0.0104;
      this.registerLitMesh(mainInlay, pivot, goldInlay);

      const smallInlayPath: Vector3[] = [
        new Vector3(0, curveSign * 0.0005, -0.02),
        new Vector3(0, curveSign * 0.001, -0.034),
      ];
      const smallInlay = MeshBuilder.CreateTube(
        `butterfly-inlay-sub-${tag}-${side}`,
        { path: smallInlayPath, radius: 0.004, tessellation: 8, cap: Mesh.CAP_ALL },
        scene,
      );
      smallInlay.scaling.set(0.35, 1.0, 1.0);
      smallInlay.position.x = side * 0.0104;
      this.registerLitMesh(smallInlay, pivot, goldInlay);
    }

    // Sap gövdesi boyunca 2 parlak çelik Torx ara vidası
    for (const [sTag, sy, sz] of [
      ['mid', curveSign * 0.001, -0.04],
      ['end', curveSign * 0.0015, -0.13],
    ] as const) {
      const screw = MeshBuilder.CreateCylinder(
        `butterfly-screw-${tag}-${sTag}`,
        { diameter: 0.0062, height: 0.024, tessellation: 10 },
        scene,
      );
      screw.position.set(0, sy, sz);
      screw.rotation.z = Math.PI / 2;
      this.registerLitMesh(screw, pivot, pivotSteel);
    }

    if (withLatch) {
      // Kuyruk ucunda kompakt T-latch kilit mandalı (sap ekseniyle hizalı, aşağı sarkmaz)
      const latchStem = this.addCapsule(
        'butterfly-latch-stem',
        scene,
        pivot,
        0.0038,
        0.02,
        0,
        curveSign * 0.0015,
        -0.146,
        handleBlack,
      );
      latchStem.rotation.x = Math.PI / 2;
      this.addBox(
        'butterfly-latch-head',
        scene,
        pivot,
        { w: 0.012, h: 0.007, d: 0.006 },
        0,
        curveSign * 0.0015,
        -0.155,
        handleBlack,
      );
    }
  }

  private createMuzzleFlash(
    scene: Scene,
    parent: TransformNode,
    x: number,
    y: number,
    z: number,
    size: number,
  ): TransformNode {
    const flashRoot = new TransformNode('muzzle-flash-node', scene);
    flashRoot.parent = parent;
    flashRoot.position.set(x, y, z);

    const frontDisc = MeshBuilder.CreatePlane('flash-front', { size: size * 1.35 }, scene);
    frontDisc.parent = flashRoot;
    frontDisc.material = this.flashMaterial;

    const sideH = MeshBuilder.CreatePlane(
      'flash-wing-h',
      { width: size * 1.6, height: size * 0.85 },
      scene,
    );
    sideH.parent = flashRoot;
    sideH.position.z = size * 0.42;
    sideH.rotation.y = Math.PI / 2;
    sideH.material = this.flashMaterial;

    const sideV = MeshBuilder.CreatePlane(
      'flash-wing-v',
      { width: size * 1.6, height: size * 0.85 },
      scene,
    );
    sideV.parent = flashRoot;
    sideV.position.z = size * 0.42;
    sideV.rotation.y = Math.PI / 2;
    sideV.rotation.x = Math.PI / 2;
    sideV.material = this.flashMaterial;

    const core = MeshBuilder.CreateSphere(
      'flash-core',
      { diameter: size * 0.36, segments: 6 },
      scene,
    );
    core.parent = flashRoot;
    core.position.z = size * 0.08;
    core.material = this.flashCoreMaterial;

    for (const m of [frontDisc, sideH, sideV, core]) {
      m.isPickable = false;
      m.checkCollisions = false;
      m.receiveShadows = false;
      m.renderingGroupId = 1;
      this.meshes.push(m);
    }

    flashRoot.setEnabled(false);
    return flashRoot;
  }

  private registerLitMesh(mesh: Mesh, parent: TransformNode, material: PBRMaterial): void {
    mesh.parent = parent;
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = false;
    mesh.renderingGroupId = 1;
    this.meshes.push(mesh);
    this.litMeshes.push(mesh);
  }

  private addBox(
    name: string,
    scene: Scene,
    parent: TransformNode,
    size: { w: number; h: number; d: number },
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(
      name,
      { width: size.w, height: size.h, depth: size.d },
      scene,
    );
    mesh.position.set(x, y, z);
    this.registerLitMesh(mesh, parent, material);
    return mesh;
  }

  private addBarrel(
    name: string,
    scene: Scene,
    parent: TransformNode,
    diameter: number,
    length: number,
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
    tessellation: number = 12,
  ): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
      name,
      { diameter, height: length, tessellation },
      scene,
    );
    mesh.position.set(x, y, z);
    mesh.rotation.x = Math.PI / 2;
    this.registerLitMesh(mesh, parent, material);
    return mesh;
  }

  private addCapsule(
    name: string,
    scene: Scene,
    parent: TransformNode,
    radius: number,
    height: number,
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
  ): Mesh {
    const mesh = MeshBuilder.CreateCapsule(
      name,
      { radius, height, tessellation: 12 },
      scene,
    );
    mesh.position.set(x, y, z);
    this.registerLitMesh(mesh, parent, material);
    return mesh;
  }

  private addTaperedLimb(
    name: string,
    scene: Scene,
    parent: TransformNode,
    diameterBottom: number,
    diameterTop: number,
    height: number,
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
  ): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
      name,
      { diameterBottom, diameterTop, height, tessellation: 12 },
      scene,
    );
    mesh.position.set(x, y, z);
    this.registerLitMesh(mesh, parent, material);
    return mesh;
  }

  private createPbr(
    name: string,
    scene: Scene,
    color: Color3,
    metallic: number,
    roughness: number,
    environmentIntensity: number,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoColor = color;
    mat.metallic = metallic;
    mat.roughness = roughness;
    mat.environmentIntensity = environmentIntensity;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * Yükseklik fonksiyonundan gerçek tangent-space normal haritası (DynamicTexture) üretir.
   */
  private createProceduralNormalMap(
    name: string,
    scene: Scene,
    size: number,
    strength: number,
    heightAt: (x: number, y: number) => number,
  ): DynamicTexture {
    const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
    const ctx = tex.getContext();
    const img = ctx.getImageData(0, 0, size, size);
    const data = img.data;

    for (let y = 0; y < size; y += 1) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x += 1) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dx = (heightAt(xp, y) - heightAt(xm, y)) * strength;
        const dy = (heightAt(x, yp) - heightAt(x, ym)) * strength;
        const nx = -dx;
        const ny = -dy;
        const nz = 1;
        const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        const idx = (y * size + x) * 4;
        data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    tex.update();
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    this.textures.push(tex);
    return tex;
  }

  /**
   * CS2 Kelebek Bıçak | Tiger Tooth için 512x512 yüksek çözünürlüklü anotlanmış 24K altın-kehribar
   * zemin ve keskin organik çapraz koyu bronz kaplan çizgili prosedürel metalik PBR malzemesi.
   */
  private createTigerToothBladePbr(name: string, scene: Scene): PBRMaterial {
    const size = 512;
    const diff = new DynamicTexture(`${name}-diff`, { width: size, height: size }, scene, true);
    const ctx = diff.getContext();

    // Zengin anotlanmış altın-kehribar metalik zemin (güneşte parlayan 24K sarı-altın geçiş)
    const baseGrad = ctx.createLinearGradient(0, 0, size, size);
    baseGrad.addColorStop(0, '#c8820b');
    baseGrad.addColorStop(0.28, '#ebb224');
    baseGrad.addColorStop(0.55, '#ffd44a');
    baseGrad.addColorStop(0.8, '#dfa017');
    baseGrad.addColorStop(1, '#b87209');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Organik, uçları sivrilen yüksek kontrastlı çapraz kaplan çizgileri (görseldeki açı ve ritimde)
    for (let s = -4; s < 15; s += 1) {
      const xStart = s * 46;
      const baseWidth = 13 + (Math.abs(s * 7) % 9);

      // Dış sıcak bakır-bronz geçiş halesi
      ctx.beginPath();
      ctx.moveTo(xStart - 60, -20);
      for (let y = 0; y <= size + 24; y += 22) {
        const wave = Math.sin(y * 0.024 + s * 1.7) * 14 + Math.cos(y * 0.052 - s) * 5;
        ctx.lineTo(xStart - 60 + y * 0.72 + wave, y);
      }
      ctx.lineWidth = baseWidth + 8;
      ctx.strokeStyle = 'rgba(122, 62, 6, 0.62)';
      ctx.stroke();

      // Ana koyu bronz kaplan şeridi
      ctx.lineWidth = baseWidth;
      ctx.strokeStyle = 'rgba(66, 29, 3, 0.9)';
      ctx.stroke();

      // Şerit çekirdeğinde derin koyu çikolata-bronz damar
      ctx.lineWidth = Math.max(3, baseWidth * 0.42);
      ctx.strokeStyle = 'rgba(30, 12, 1, 0.85)';
      ctx.stroke();

      // Her 2. çizgide karakteristik çatallı (forked) ikincil kaplan dalı
      if (s % 2 === 0) {
        ctx.beginPath();
        const forkY0 = 140 + ((s * 53) & 127);
        ctx.moveTo(xStart - 60 + forkY0 * 0.72, forkY0);
        for (let k = 1; k <= 6; k += 1) {
          const fy = forkY0 + k * 22;
          const fx = xStart - 60 + fy * 0.72 + k * 7 + Math.sin(k + s) * 6;
          ctx.lineTo(fx, fy);
        }
        ctx.lineWidth = 6.5;
        ctx.strokeStyle = 'rgba(54, 22, 2, 0.82)';
        ctx.stroke();
      }

      // Çizgi kenarında parlak 24K altın ışık yansıması
      ctx.beginPath();
      ctx.moveTo(xStart - 46, -20);
      for (let y = 0; y <= size + 24; y += 26) {
        const wave = Math.sin(y * 0.024 + s * 1.7) * 14;
        ctx.lineTo(xStart - 46 + y * 0.72 + wave, y);
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255, 238, 148, 0.48)';
      ctx.stroke();
    }

    // İnce anizotropik fırçalanmış çelik taşlama çizgileri
    for (let i = 0; i < 420; i += 1) {
      const x = (i * 79) % size;
      const y = (i * 131) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 245, 185, 0.14)' : 'rgba(52, 24, 3, 0.11)';
      ctx.fillRect(x, y, 24 + (i % 34), 1);
    }

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 256, 0.62, (x, y) => {
      const brush = Math.sin(y * 1.6 + x * 0.08) * 0.24;
      const stripe = Math.sin((x - y * 0.72) * 0.26) * 0.42;
      return brush + stripe;
    });

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(1.0, 0.96, 0.86);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.11;
    mat.metallic = 0.86;
    mat.roughness = 0.18;
    mat.environmentIntensity = 0.92;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * AK-47M için nötr-soğuk koyu antrasit/gunmetal preslenmiş çelik PBR malzemesi.
   * Çizgili/oluklu ahşap görünümü ve sıcak kahverengi/bakır yansımayı önlemek için
   * çok ince parkerize mikro pütür, soğuk nötr albedo ve düşük environmentIntensity kullanır.
   */
  private createAkColdSteelPbr(
    name: string,
    scene: Scene,
    baseHex: string,
    metallic: number,
    roughness: number,
    environmentIntensity: number,
  ): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // Çok ince mat parkerize çelik mikro dokusu (düzenli yatay çizgi/oluk yok)
    for (let i = 0; i < 900; i += 1) {
      const x = (i * 67 + Math.floor(i / 17) * 13) % 256;
      const y = (i * 113 + Math.floor(i / 23) * 19) % 256;
      const w = 2 + (i % 4);
      const h = 1 + (i % 2);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(170, 184, 204, 0.055)' : 'rgba(8, 10, 14, 0.09)';
      ctx.fillRect(x, y, w, h);
    }

    // Referans görseldeki gibi seyrek soğuk metal aşınma noktaları
    for (let i = 0; i < 55; i += 1) {
      const x = (i * 89) % 256;
      const y = (i * 47) % 256;
      ctx.fillStyle = 'rgba(182, 196, 214, 0.075)';
      ctx.fillRect(x, y, 5 + (i % 9), 1);
    }

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    this.textures.push(diff);

    // Çok hafif, çizgisiz mikro çelik pütürü normal haritası (bump seviyesi 0.07)
    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 0.45, (x, y) => {
      const n1 = Math.sin(x * 0.73 + y * 1.19) * Math.cos(x * 1.31 - y * 0.67);
      const n2 = Math.sin(x * 2.1 + y * 1.7) * 0.35;
      return n1 * 0.5 + n2;
    });

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    // Hafif soğuk slate-nötr denge: sıcak çöl güneşinde bakır/kahverengi parlamasını kırar
    mat.albedoColor = new Color3(0.84, 0.89, 0.98);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.07;
    mat.metallic = metallic;
    mat.roughness = roughness;
    mat.environmentIntensity = environmentIntensity;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * Mat pütürlü taktik polimer / zeytin şasi PBR malzemesi (AWP, 9MM gövde, kabza).
   */
  private createStippledPolymerPbr(name: string, scene: Scene, baseHex: string): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 128, height: 128 }, scene, true);
    const ctx = diff.getContext();
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 650; i += 1) {
      const x = (i * 37) % 128;
      const y = (i * 73) % 128;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(x, y, 2, 2);
    }
    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 2.0;
    diff.vScale = 2.0;
    this.textures.push(diff);

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.96, 0.97, 0.95);
    mat.metallic = 0.05;
    mat.roughness = 0.65;
    mat.environmentIntensity = 0.58;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * Sıcak koyu ceviz damarlı ahşap PBR malzemesi (gölgede damarlar net okunur).
   */
  private createWalnutWoodPbr(name: string, scene: Scene): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    ctx.fillStyle = '#5a3018';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 2) {
      ctx.beginPath();
      const waveAmp = 3.5 + (y % 7) * 0.45;
      const freq = 0.032 + (y % 5) * 0.004;
      const phase = y * 0.18;
      ctx.moveTo(0, y);
      for (let x = 0; x <= 256; x += 16) {
        const dy = Math.sin(x * freq + phase) * waveAmp;
        ctx.lineTo(x, y + dy);
      }
      ctx.strokeStyle =
        y % 6 === 0
          ? 'rgba(38, 18, 8, 0.56)'
          : y % 4 === 0
            ? 'rgba(138, 76, 36, 0.36)'
            : 'rgba(64, 32, 14, 0.34)';
      ctx.lineWidth = y % 10 === 0 ? 2.4 : 1.4;
      ctx.stroke();
    }

    for (let i = 0; i < 240; i += 1) {
      const x = (i * 47) % 256;
      const y = (i * 89) % 256;
      ctx.fillStyle = 'rgba(30, 14, 6, 0.28)';
      ctx.fillRect(x, y, 14 + (i % 20), 1);
    }

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 1.6;
    diff.vScale = 1.6;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 1.8, (x, y) => {
      const wave = Math.sin(y * 0.42 + Math.sin(x * 0.08) * 1.4);
      const pore = Math.sin(y * 1.9 + x * 0.15) * 0.28;
      return wave * 0.55 + pore;
    });
    norm.uScale = 1.6;
    norm.vScale = 1.6;

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.98, 0.92, 0.86);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.38;
    mat.metallic = 0.0;
    mat.roughness = 0.52;
    mat.environmentIntensity = 0.52;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * AK-47M kolu için mat siyah eldivenden net ayrılan koyu zeytin-gri ripstop kumaş PBR'i.
   * İnce ripstop örgü + seyrek eğik kırışık normal haritası (boru boğumu oluşturmaz).
   */
  private createAkOliveRipstopPbr(name: string, scene: Scene, baseHex: string): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // İnce ripstop çapraz/kare örgü dokusu
    ctx.strokeStyle = 'rgba(26, 32, 24, 0.34)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 256; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    for (let i = 0; i < 950; i += 1) {
      const x = (i * 53 + Math.floor(i / 23) * 11) % 256;
      const y = (i * 97 + Math.floor(i / 19) * 13) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(116, 128, 108, 0.1)' : 'rgba(18, 22, 17, 0.11)';
      ctx.fillRect(x, y, 3, 2);
    }

    // Seyrek, yumuşak ve eğik kumaş kırışıklıkları
    const obliqueFolds: Array<[number, number, number, number, number, number]> = [
      [12, 34, 114, 92, 246, 78],
      [4, 152, 134, 122, 252, 188],
      [24, 218, 156, 198, 248, 244],
    ];
    for (const [x0, y0, cx, cy, x1, y1] of obliqueFolds) {
      ctx.strokeStyle = 'rgba(16, 20, 15, 0.24)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(124, 136, 116, 0.16)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x0, y0 - 7);
      ctx.quadraticCurveTo(cx, cy - 8, x1, y1 - 6);
      ctx.stroke();
    }

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 1.6;
    diff.vScale = 1.6;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 1.25, (x, y) => {
      const oblique = Math.sin(x * 0.065 + y * 0.09 + Math.sin(x * 0.04) * 1.1) * 0.55;
      const counter = Math.cos(x * 0.08 - y * 0.045) * 0.3;
      const ripstop = (Math.sin(x * 1.25) + Math.sin(y * 1.25)) * 0.11;
      return oblique + counter + ripstop;
    });
    norm.uScale = 1.6;
    norm.vScale = 1.6;

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.96, 0.98, 0.94);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.22;
    mat.metallic = 0.0;
    mat.roughness = 0.88;
    mat.environmentIntensity = 0.56;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * AK-47M için koyu zeytin-gri kumaştan net ayrılan derin mat siyah taktik eldiven PBR'i.
   */
  private createAkMatteBlackGlovePbr(name: string, scene: Scene): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    ctx.fillStyle = '#131519';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = alt ? 'rgba(42, 46, 54, 0.34)' : 'rgba(6, 7, 9, 0.52)';
        ctx.fillRect(x, y, 6, 4);
      }
    }

    ctx.strokeStyle = 'rgba(5, 6, 8, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 84);
    ctx.lineTo(256, 84);
    ctx.moveTo(0, 176);
    ctx.lineTo(256, 176);
    ctx.stroke();

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 2.6;
    diff.vScale = 2.6;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 1.2, (x, y) => {
      return Math.sin(x * 1.15) * Math.sin(y * 1.15) * 0.35;
    });
    norm.uScale = 2.6;
    norm.vScale = 2.6;

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.84, 0.86, 0.9);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.2;
    mat.metallic = 0.03;
    mat.roughness = 0.88;
    mat.environmentIntensity = 0.36;
    this.pbrMaterials.push(mat);
    return mat;
  }

  private createMuzzleFlashTexture(scene: Scene): DynamicTexture {
    const tex = new DynamicTexture('tex-muzzle-flash', { width: 128, height: 128 }, scene, true);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, 128, 128);

    const cx = 64;
    const cy = 64;

    for (let i = 0; i < 6; i += 1) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i * Math.PI) / 3);
      const grad = ctx.createLinearGradient(0, -58, 0, 58);
      grad.addColorStop(0, 'rgba(255, 140, 20, 0)');
      grad.addColorStop(0.32, 'rgba(255, 185, 55, 0.75)');
      grad.addColorStop(0.5, 'rgba(255, 250, 215, 0.98)');
      grad.addColorStop(0.68, 'rgba(255, 185, 55, 0.75)');
      grad.addColorStop(1, 'rgba(255, 140, 20, 0)');
      ctx.fillStyle = grad;
      ctx.scale(8 / 58, 1);
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, 52);
    halo.addColorStop(0, 'rgba(255, 255, 240, 1)');
    halo.addColorStop(0.28, 'rgba(255, 215, 100, 0.85)');
    halo.addColorStop(0.65, 'rgba(255, 130, 25, 0.25)');
    halo.addColorStop(1, 'rgba(255, 90, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.fill();

    tex.hasAlpha = true;
    tex.update();
    this.textures.push(tex);
    return tex;
  }

  private hideAllMuzzleFlashes(): void {
    for (const flash of this.muzzleFlashes.values()) {
      flash.setEnabled(false);
    }
  }
}
