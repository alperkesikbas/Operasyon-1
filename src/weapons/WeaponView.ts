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
} as const;

export interface WeaponViewUpdate {
  deltaSeconds: number;
  moveRatio: number;
  grounded: boolean;
  isReloading: boolean;
  reloadProgress: number;
  isScoped?: boolean;
  viewportAspect?: number;
}

interface FingerBlock {
  pos: Vector3;
  size: { w: number; h: number; d: number };
  rot: Vector3;
  tipPos?: Vector3;
  tipSize?: { w: number; h: number; d: number };
  tipRot?: Vector3;
}

interface GloveRig {
  wrist: Vector3;
  elbow: Vector3;
  midBend: Vector3;
  palmPos: Vector3;
  palmSize: { w: number; h: number; d: number };
  palmRot: Vector3;
  knucklePos: Vector3;
  knuckleSize: { w: number; h: number; d: number };
  knuckleRot?: Vector3;
  thumbPos: Vector3;
  thumbSize: { w: number; h: number; d: number };
  thumbRot: Vector3;
  thumbTipPos?: Vector3;
  thumbTipSize?: { w: number; h: number; d: number };
  thumbTipRot?: Vector3;
  fingers: FingerBlock[];
  wristDiam?: number;
  elbowDiam?: number;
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

    // 2) Orta-koyu antrasit çelikler, AK-47M soğuk antrasit çelikleri, ceviz ahşap ve CS2 kol/eldiven PBR'leri
    const gunMetal = this.createBrushedGunmetalPbr(
      'vm-gunmetal',
      scene,
      '#313740',
      0.62,
      0.42,
      0.68,
    );
    const darkSteel = this.createBrushedGunmetalPbr(
      'vm-dark-anthracite',
      scene,
      '#232830',
      0.54,
      0.47,
      0.62,
    );
    const satinSteel = this.createBrushedGunmetalPbr(
      'vm-satin-steel',
      scene,
      '#464e59',
      0.7,
      0.34,
      0.78,
    );

    // AK-47M için nötr-soğuk koyu antrasit/gunmetal çelikler (kahverengi/bakır yansıma kırıldı, oluksuz mat-saten)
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

    const brightBlade = this.createBrushedGunmetalPbr(
      'vm-blade-steel',
      scene,
      '#bcc5d0',
      0.88,
      0.22,
      1.05,
    );
    const polymerMat = this.createStippledPolymerPbr('vm-polymer', scene, '#21252b');
    const awpOlive = this.createStippledPolymerPbr('vm-awp-olive', scene, '#35482e');
    const scopeLens = this.createPbr(
      'vm-scope-lens',
      scene,
      new Color3(0.08, 0.24, 0.42),
      0.28,
      0.08,
      1.25,
    );
    const akWood = this.createWalnutWoodPbr('vm-ak-walnut', scene);
    const akGripBakelite = this.createStippledPolymerPbr('vm-ak-grip-bakelite', scene, '#35201e');

    // AK-47M özel koyu zeytin-gri ripstop kumaş kol + katlı manşet + Velcro/saat bandı + mat siyah eldiven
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

    // Diğer silahlar (AWP/9MM/Bıçak) için dokunulmayan mevcut kol/eldiven malzemeleri
    const sleeveMat = this.createCs2SleevePbr('vm-cs2-sleeve', scene, '#252b24');
    const sleeveFoldMat = this.createCs2SleevePbr('vm-cs2-sleeve-fold', scene, '#1c211c');
    const gloveMat = this.createCs2GlovePbr('vm-cs2-glove', scene);
    const glovePad = this.createPbr(
      'vm-cs2-glove-pad',
      scene,
      new Color3(0.12, 0.13, 0.15),
      0.08,
      0.76,
      0.48,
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
      gunMetal,
      darkSteel,
      polymerMat,
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );
    this.buildSniperModel(
      scene,
      gunMetal,
      darkSteel,
      satinSteel,
      polymerMat,
      awpOlive,
      scopeLens,
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );
    this.buildKnifeModel(
      scene,
      brightBlade,
      darkSteel,
      polymerMat,
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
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
    this.slashProgress = 0;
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

  public triggerFireVisual(recoilYaw: number = 0, sprayIndex: number = 0): void {
    if (this.activeWeapon === 'knife_tactical') {
      this.slashProgress = 1;
      return;
    }

    const isSniper = this.activeWeapon === 'sniper_awp';
    const isRifle = this.activeWeapon === 'rifle_ak';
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

    // Dikey/dar ekranlarda namlu dışarı taşmasın diye ölçek ve X ofseti uyarla
    const aspect = params.viewportAspect ?? 1.77;
    const isNarrow = aspect < 1.15;
    const targetScale = isNarrow ? 0.82 : 1.0;
    const xOffset = isNarrow ? -0.05 : 0;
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
    this.slashProgress = Math.max(0, this.slashProgress - dt * 4.2);

    let slashX = 0;
    let slashY = 0;
    let slashZ = 0;
    let slashRotX = 0;
    let slashRotY = 0;
    let slashRotZ = 0;
    if (this.slashProgress > 0) {
      const arc = Math.sin(this.slashProgress * Math.PI);
      slashX = -arc * 0.19;
      slashY = -arc * 0.04;
      slashZ = arc * 0.14;
      slashRotX = arc * 0.42;
      slashRotY = -arc * 0.9;
      slashRotZ = arc * 0.72;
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
      this.baseX + xOffset + bobX + slashX,
      this.baseY - bobY - reloadDropY - this.equipDip * 0.18 + slashY,
      this.baseZ - this.kickOffsetZ + slashZ,
    );
    this.root.rotation.set(
      -this.kickPitchX + this.equipDip * 0.28 + slashRotX,
      this.kickYawY + slashRotY,
      this.kickRollZ + reloadTiltZ + slashRotZ,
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

  // --------------------------------------------------------------------------
  // 2) 9MM Tabanca — Çift elle alttan destekli, crosshair'e hizalı koyu sürgü
  // --------------------------------------------------------------------------
  private buildPistolModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    sleeveFoldMat: PBRMaterial,
  ): void {
    const stancePos = new Vector3(-0.026, 0.012, 0.068);
    const stanceRot = this.computeCrosshairAlignedRotation(stancePos, 0.024, 0.014, -0.012);
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'pistol_9mm',
      scene,
      stancePos,
      stanceRot,
    );

    // Koyu antrasit USP/Glock sürgüsü, kovan penceresi ve arka tırtıklar
    this.addBox(
      'pistol-slide',
      scene,
      weaponNode,
      { w: 0.034, h: 0.037, d: 0.23 },
      0,
      0.025,
      0.065,
      darkSteel,
    );
    this.addBox(
      'pistol-ejection',
      scene,
      weaponNode,
      { w: 0.009, h: 0.016, d: 0.048 },
      0.014,
      0.03,
      0.075,
      gunMetal,
    );
    for (let i = 0; i < 4; i += 1) {
      this.addBox(
        `pistol-serr-${i}`,
        scene,
        weaponNode,
        { w: 0.037, h: 0.028, d: 0.004 },
        0,
        0.024,
        -0.028 + i * 0.011,
        gunMetal,
      );
    }

    // 3 noktalı nişangah
    this.addBox(
      'pistol-rear-sight-l',
      scene,
      weaponNode,
      { w: 0.008, h: 0.012, d: 0.014 },
      -0.008,
      0.048,
      -0.038,
      gunMetal,
    );
    this.addBox(
      'pistol-rear-sight-r',
      scene,
      weaponNode,
      { w: 0.008, h: 0.012, d: 0.014 },
      0.008,
      0.048,
      -0.038,
      gunMetal,
    );
    this.addBox(
      'pistol-front-sight',
      scene,
      weaponNode,
      { w: 0.006, h: 0.012, d: 0.01 },
      0,
      0.048,
      0.168,
      gunMetal,
    );

    // Polimer gövde + ray + tetik korkuluğu + namlu ucu
    this.addBox(
      'pistol-frame',
      scene,
      weaponNode,
      { w: 0.03, h: 0.022, d: 0.2 },
      0,
      -0.004,
      0.052,
      polymerMat,
    );
    this.addBox(
      'pistol-rail',
      scene,
      weaponNode,
      { w: 0.022, h: 0.008, d: 0.068 },
      0,
      -0.018,
      0.115,
      polymerMat,
    );
    this.addBarrel('pistol-barrel', scene, weaponNode, 0.016, 0.044, 0, 0.024, 0.188, gunMetal, 12);
    this.addBox(
      'pistol-triggerguard-bot',
      scene,
      weaponNode,
      { w: 0.014, h: 0.006, d: 0.056 },
      0,
      -0.044,
      0.038,
      polymerMat,
    );
    this.addBox(
      'pistol-triggerguard-front',
      scene,
      weaponNode,
      { w: 0.014, h: 0.032, d: 0.007 },
      0,
      -0.028,
      0.065,
      polymerMat,
    );

    // Eğimli kabza + şarjör tabanı
    const grip = this.addBox(
      'pistol-grip',
      scene,
      weaponNode,
      { w: 0.032, h: 0.112, d: 0.048 },
      0,
      -0.064,
      -0.026,
      polymerMat,
    );
    grip.rotation.x = -0.22;
    this.addBox(
      'pistol-mag-plate',
      scene,
      weaponNode,
      { w: 0.034, h: 0.014, d: 0.052 },
      0,
      -0.122,
      -0.04,
      darkSteel,
    );

    // CS2 çift elle alttan destekli tabanca tutuşu + dolgun iki önkol
    this.buildTwoArms(
      scene,
      armsNode,
      'pistol',
      {
        wrist: new Vector3(-0.052, -0.098, -0.088),
        elbow: new Vector3(-0.38, -0.24, -0.28),
        midBend: new Vector3(-0.028, -0.025, 0.02),
        palmPos: new Vector3(-0.028, -0.072, -0.018),
        palmSize: { w: 0.042, h: 0.072, d: 0.082 },
        palmRot: new Vector3(-0.2, 0.22, -0.16),
        knucklePos: new Vector3(-0.036, -0.068, 0.018),
        knuckleSize: { w: 0.028, h: 0.058, d: 0.026 },
        thumbPos: new Vector3(-0.03, -0.012, 0.03),
        thumbSize: { w: 0.022, h: 0.023, d: 0.068 },
        thumbRot: new Vector3(0.04, 0.15, 0),
        fingers: [0, 1, 2].map((f) => ({
          pos: new Vector3(0.01, -0.072 - f * 0.02, 0.01),
          size: { w: 0.044, h: 0.019, d: 0.022 },
          rot: new Vector3(-0.18, 0.12, 0),
        })),
        wristDiam: 0.068,
        elbowDiam: 0.114,
      },
      {
        wrist: new Vector3(0.038, -0.098, -0.092),
        elbow: new Vector3(0.28, -0.24, -0.32),
        midBend: new Vector3(0.025, -0.024, 0.018),
        palmPos: new Vector3(0.022, -0.066, -0.028),
        palmSize: { w: 0.042, h: 0.076, d: 0.078 },
        palmRot: new Vector3(-0.22, -0.14, 0),
        knucklePos: new Vector3(0.036, -0.06, -0.008),
        knuckleSize: { w: 0.022, h: 0.058, d: 0.028 },
        thumbPos: new Vector3(-0.018, -0.018, 0.002),
        thumbSize: { w: 0.022, h: 0.022, d: 0.052 },
        thumbRot: new Vector3(0.04, -0.22, 0),
        fingers: [
          {
            pos: new Vector3(0.018, -0.028, 0.036),
            size: { w: 0.017, h: 0.017, d: 0.054 },
            rot: new Vector3(0.02, -0.18, 0),
          },
          ...[0, 1].map((f) => ({
            pos: new Vector3(-0.008, -0.066 - f * 0.021, 0),
            size: { w: 0.04, h: 0.019, d: 0.022 },
            rot: new Vector3(-0.2, 0, 0),
          })),
        ],
        wristDiam: 0.068,
        elbowDiam: 0.114,
      },
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );

    this.muzzleFlashes.set('pistol_9mm', this.createMuzzleFlash(scene, group, 0, 0.024, 0.23, 0.15));
  }

  // --------------------------------------------------------------------------
  // 3) AWP — Zeytin gövde, uzun namlu, siyah dürbün, sağ sürgü, crosshair hizalı
  // --------------------------------------------------------------------------
  private buildSniperModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    satinSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    awpOlive: PBRMaterial,
    scopeLens: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    sleeveFoldMat: PBRMaterial,
  ): void {
    const stancePos = new Vector3(0.006, -0.004, 0.048);
    const stanceRot = this.computeCrosshairAlignedRotation(stancePos, 0.026, 0.016, -0.02);
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'sniper_awp',
      scene,
      stancePos,
      stanceRot,
    );

    // Zeytin yeşili AWP thumbhole gövde, dipçik ve yanak dayama
    this.addBox(
      'awp-chassis',
      scene,
      weaponNode,
      { w: 0.06, h: 0.062, d: 0.44 },
      0,
      -0.012,
      0.09,
      awpOlive,
    );
    this.addBox(
      'awp-stock',
      scene,
      weaponNode,
      { w: 0.052, h: 0.096, d: 0.26 },
      0,
      -0.024,
      -0.24,
      awpOlive,
    );
    this.addBox(
      'awp-cheek',
      scene,
      weaponNode,
      { w: 0.054, h: 0.022, d: 0.12 },
      0,
      0.032,
      -0.22,
      polymerMat,
    );
    this.addBox(
      'awp-buttpad',
      scene,
      weaponNode,
      { w: 0.052, h: 0.1, d: 0.022 },
      0,
      -0.026,
      -0.375,
      polymerMat,
    );

    // Antrasit çelik gövde + sağda belirgin kurma/sürgü kolu (bolt handle)
    this.addBox(
      'awp-receiver',
      scene,
      weaponNode,
      { w: 0.048, h: 0.044, d: 0.26 },
      0,
      0.032,
      0.04,
      darkSteel,
    );
    const boltArm = this.addCapsule(
      'awp-bolt-arm',
      scene,
      weaponNode,
      0.0065,
      0.056,
      0.044,
      0.028,
      -0.03,
      satinSteel,
    );
    boltArm.rotation.z = Math.PI / 2 - 0.35;
    this.addBarrel(
      'awp-bolt-knob',
      scene,
      weaponNode,
      0.024,
      0.026,
      0.068,
      0.013,
      -0.03,
      gunMetal,
      12,
    );

    // Uzun ağır namlu + çok odacıklı namlu freni + şarjör
    this.addBarrel('awp-barrel', scene, weaponNode, 0.025, 0.5, 0, 0.026, 0.5, darkSteel, 14);
    this.addBarrel('awp-muzzle-brake', scene, weaponNode, 0.034, 0.11, 0, 0.026, 0.78, gunMetal, 14);
    this.addBarrel('awp-muzzle-ring', scene, weaponNode, 0.038, 0.018, 0, 0.026, 0.73, darkSteel, 12);
    this.addBox(
      'awp-mag',
      scene,
      weaponNode,
      { w: 0.038, h: 0.082, d: 0.082 },
      0,
      -0.072,
      0.085,
      polymerMat,
    );

    // Üst siyah teleskopik dürbün (halkalar + gövde + ayar taretleri + mercek çanı)
    this.addBox(
      'awp-ring-1',
      scene,
      weaponNode,
      { w: 0.034, h: 0.032, d: 0.02 },
      0,
      0.066,
      -0.02,
      gunMetal,
    );
    this.addBox(
      'awp-ring-2',
      scene,
      weaponNode,
      { w: 0.034, h: 0.032, d: 0.02 },
      0,
      0.066,
      0.13,
      gunMetal,
    );
    this.addBarrel(
      'awp-scope-tube',
      scene,
      weaponNode,
      0.034,
      0.28,
      0,
      0.09,
      0.06,
      polymerMat,
      14,
    );
    this.addBarrel(
      'awp-scope-front',
      scene,
      weaponNode,
      0.052,
      0.085,
      0,
      0.09,
      0.22,
      darkSteel,
      14,
    );
    this.addBarrel(
      'awp-scope-rear',
      scene,
      weaponNode,
      0.044,
      0.054,
      0,
      0.09,
      -0.092,
      darkSteel,
      14,
    );
    this.addBarrel(
      'awp-scope-lens',
      scene,
      weaponNode,
      0.038,
      0.01,
      0,
      0.09,
      -0.118,
      scopeLens,
      14,
    );
    this.addTaperedLimb(
      'awp-turret-top',
      scene,
      weaponNode,
      0.018,
      0.018,
      0.02,
      0,
      0.114,
      0.06,
      gunMetal,
    );
    const sideTurret = this.addTaperedLimb(
      'awp-turret-side',
      scene,
      weaponNode,
      0.018,
      0.018,
      0.022,
      0.024,
      0.09,
      0.06,
      gunMetal,
    );
    sideTurret.rotation.z = Math.PI / 2;

    // CS2 dolgun kol + eldiven duruşu
    this.buildTwoArms(
      scene,
      armsNode,
      'awp',
      {
        wrist: new Vector3(-0.048, -0.052, 0.19),
        elbow: new Vector3(-0.46, -0.2, -0.1),
        midBend: new Vector3(-0.034, -0.032, 0.026),
        palmPos: new Vector3(-0.022, -0.044, 0.245),
        palmSize: { w: 0.084, h: 0.05, d: 0.1 },
        palmRot: new Vector3(0.1, 0.14, -0.26),
        knucklePos: new Vector3(-0.05, -0.03, 0.25),
        knuckleSize: { w: 0.024, h: 0.028, d: 0.082 },
        thumbPos: new Vector3(-0.04, 0.002, 0.238),
        thumbSize: { w: 0.026, h: 0.026, d: 0.056 },
        thumbRot: new Vector3(-0.18, 0.3, 0.12),
        thumbTipPos: new Vector3(-0.028, 0.016, 0.272),
        thumbTipSize: { w: 0.022, h: 0.021, d: 0.032 },
        thumbTipRot: new Vector3(-0.06, 0.22, 0.08),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(0.026, -0.028, 0.21 + f * 0.022),
          size: { w: 0.04, h: 0.022, d: 0.021 },
          rot: new Vector3(0.05, 0, 0.3),
          tipPos: new Vector3(0.038, -0.008, 0.21 + f * 0.022),
          tipSize: { w: 0.02, h: 0.028, d: 0.019 },
          tipRot: new Vector3(0.04, 0, -0.18),
        })),
        wristDiam: 0.072,
        elbowDiam: 0.122,
      },
      {
        wrist: new Vector3(0.03, -0.09, -0.148),
        elbow: new Vector3(0.24, -0.21, -0.35),
        midBend: new Vector3(0.022, -0.026, 0.018),
        palmPos: new Vector3(0.016, -0.072, -0.092),
        palmSize: { w: 0.066, h: 0.074, d: 0.082 },
        palmRot: new Vector3(-0.22, 0, 0),
        knucklePos: new Vector3(0.034, -0.062, -0.068),
        knuckleSize: { w: 0.022, h: 0.058, d: 0.034 },
        thumbPos: new Vector3(-0.026, -0.046, -0.078),
        thumbSize: { w: 0.024, h: 0.025, d: 0.05 },
        thumbRot: new Vector3(0.08, -0.28, 0),
        fingers: [
          {
            pos: new Vector3(0.024, -0.04, -0.048),
            size: { w: 0.018, h: 0.018, d: 0.054 },
            rot: new Vector3(0.04, -0.2, 0),
          },
          ...[0, 1, 2].map((f) => ({
            pos: new Vector3(-0.014, -0.064 - f * 0.02, -0.072),
            size: { w: 0.042, h: 0.019, d: 0.021 },
            rot: new Vector3(-0.22, 0, 0),
          })),
        ],
        wristDiam: 0.07,
        elbowDiam: 0.12,
      },
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );

    this.muzzleFlashes.set('sniper_awp', this.createMuzzleFlash(scene, group, 0, 0.026, 0.86, 0.28));
  }

  // --------------------------------------------------------------------------
  // 4) Taktik Karambit Bıçak — Parlak metal kavisli ağız + nişangâha dönük CS2 açısı
  // --------------------------------------------------------------------------
  private buildKnifeModel(
    scene: Scene,
    brightBlade: PBRMaterial,
    darkSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    sleeveFoldMat: PBRMaterial,
  ): void {
    const { weaponNode, armsNode } = this.createWeaponRig(
      'knife_tactical',
      scene,
      new Vector3(-0.022, 0.036, 0.048),
      new Vector3(-0.06, -0.2, 0.15),
    );

    // Ergonomik kavisli karambit kabza
    const handleShape: Vector3[] = [
      new Vector3(-0.011, -0.018, 0),
      new Vector3(0.011, -0.018, 0),
      new Vector3(0.013, 0, 0),
      new Vector3(0.011, 0.018, 0),
      new Vector3(-0.011, 0.018, 0),
      new Vector3(-0.013, 0, 0),
      new Vector3(-0.011, -0.018, 0),
    ];
    const handlePath: Vector3[] = [
      new Vector3(0, -0.01, -0.055),
      new Vector3(0, -0.004, -0.01),
      new Vector3(0, 0.006, 0.042),
      new Vector3(0, 0.022, 0.095),
    ];
    const handle = MeshBuilder.ExtrudeShape(
      'knife-karambit-handle',
      {
        shape: handleShape,
        path: handlePath,
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    this.registerLitMesh(handle, weaponNode, polymerMat);

    // Parmak halkası (karambit pommel ring)
    const ring = MeshBuilder.CreateTorus(
      'knife-ring',
      { diameter: 0.048, thickness: 0.011, tessellation: 18 },
      scene,
    );
    ring.position.set(0, -0.015, -0.072);
    ring.rotation.z = Math.PI / 2;
    this.registerLitMesh(ring, weaponNode, darkSteel);

    // Parlak fırçalanmış çelik kavisli karambit bıçak ağzı (nişangâha dönük)
    const bladeProfile: Vector3[] = [
      new Vector3(-0.004, -0.024, 0),
      new Vector3(0.004, -0.024, 0),
      new Vector3(0.0014, 0.024, 0),
      new Vector3(-0.0014, 0.024, 0),
      new Vector3(-0.004, -0.024, 0),
    ];
    const bladePath: Vector3[] = [
      new Vector3(0, 0.024, 0.094),
      new Vector3(0, 0.058, 0.148),
      new Vector3(0, 0.082, 0.2),
      new Vector3(0, 0.078, 0.248),
      new Vector3(0, 0.048, 0.286),
    ];
    const blade = MeshBuilder.ExtrudeShapeCustom(
      'knife-karambit-blade',
      {
        shape: bladeProfile,
        path: bladePath,
        scaleFunction: (_i: number, dist: number) => Math.max(0.18, 1 - Math.pow(dist / 0.24, 2.2)),
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    this.registerLitMesh(blade, weaponNode, brightBlade);

    // CS2 bıçak duruşu: sağ elde kavisli bıçak, sol elde dengeli önkol + taktik eldiven
    this.buildTwoArms(
      scene,
      armsNode,
      'knife',
      {
        wrist: new Vector3(-0.23, -0.14, -0.04),
        elbow: new Vector3(-0.46, -0.28, -0.26),
        midBend: new Vector3(-0.028, -0.026, 0.02),
        palmPos: new Vector3(-0.185, -0.095, 0.045),
        palmSize: { w: 0.072, h: 0.054, d: 0.094 },
        palmRot: new Vector3(0.24, 0.34, -0.26),
        knucklePos: new Vector3(-0.185, -0.072, 0.09),
        knuckleSize: { w: 0.066, h: 0.024, d: 0.032 },
        thumbPos: new Vector3(-0.142, -0.086, 0.056),
        thumbSize: { w: 0.024, h: 0.024, d: 0.056 },
        thumbRot: new Vector3(0.2, 0.14, 0),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(-0.205 + f * 0.017, -0.092, 0.108),
          size: { w: 0.016, h: 0.021, d: 0.046 },
          rot: new Vector3(-0.34, 0.24, 0),
        })),
        wristDiam: 0.07,
        elbowDiam: 0.118,
      },
      {
        wrist: new Vector3(0.032, -0.048, -0.098),
        elbow: new Vector3(0.24, -0.24, -0.34),
        midBend: new Vector3(0.024, -0.024, 0.018),
        palmPos: new Vector3(0.014, -0.004, 0.008),
        palmSize: { w: 0.056, h: 0.068, d: 0.088 },
        palmRot: new Vector3(0.18, -0.08, 0.12),
        knucklePos: new Vector3(0.038, 0.006, 0.016),
        knuckleSize: { w: 0.022, h: 0.056, d: 0.066 },
        thumbPos: new Vector3(-0.024, 0.026, 0.026),
        thumbSize: { w: 0.024, h: 0.024, d: 0.056 },
        thumbRot: new Vector3(0.1, -0.22, 0),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(-0.018, -0.002 + f * 0.009, -0.028 + f * 0.022),
          size: { w: 0.042, h: 0.019, d: 0.02 },
          rot: new Vector3(0.12, 0, -0.22),
        })),
        wristDiam: 0.072,
        elbowDiam: 0.12,
      },
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );
  }

  // --------------------------------------------------------------------------
  // CS2 tarzı dolgun, kıvrımlı iki önkol + bilek kumaş kıvrımı + etli eldiven
  // --------------------------------------------------------------------------
  private buildTwoArms(
    scene: Scene,
    parent: TransformNode,
    prefix: string,
    left: GloveRig,
    right: GloveRig,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    sleeveFoldMat: PBRMaterial,
  ): void {
    this.buildSingleArmAndGlove(
      scene,
      parent,
      `${prefix}-l`,
      left,
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );
    this.buildSingleArmAndGlove(
      scene,
      parent,
      `${prefix}-r`,
      right,
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );
  }

  private buildSingleArmAndGlove(
    scene: Scene,
    parent: TransformNode,
    prefix: string,
    rig: GloveRig,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    sleeveFoldMat: PBRMaterial,
  ): void {
    const wristDiam = rig.wristDiam ?? 0.072;
    const elbowDiam = rig.elbowDiam ?? 0.12;
    const midDiam = wristDiam + (elbowDiam - wristDiam) * 0.56;

    // 1) 2 segmentli, hafif kıvrımlı ve dirsekten bileğe incelen dolgun önkol
    const mid = Vector3.Lerp(rig.wrist, rig.elbow, 0.48).add(rig.midBend);
    this.addArmSegment(
      `${prefix}-forearm-lower`,
      scene,
      parent,
      rig.wrist,
      mid,
      wristDiam,
      midDiam,
      sleeveMat,
    );
    this.addArmSegment(
      `${prefix}-forearm-upper`,
      scene,
      parent,
      mid,
      rig.elbow,
      midDiam,
      elbowDiam,
      sleeveMat,
    );
    const midJoint = MeshBuilder.CreateSphere(
      `${prefix}-forearm-joint`,
      { diameter: midDiam * 0.99, segments: 10 },
      scene,
    );
    midJoint.position.copyFrom(mid);
    this.registerLitMesh(midJoint, parent, sleeveMat);

    // 2) Bilekte yumuşak katlı mat kumaş kenarı (kalın sert halka hissi vermeden kolla bütünleşir)
    const wristToMid = mid.subtract(rig.wrist);
    const segLen = Math.max(0.001, wristToMid.length());
    const dirUnit = wristToMid.scale(1 / segLen);
    const foldStart = rig.wrist.add(dirUnit.scale(0.005));
    const foldEnd = rig.wrist.add(dirUnit.scale(0.034));
    this.addArmSegment(
      `${prefix}-sleeve-fold`,
      scene,
      parent,
      foldStart,
      foldEnd,
      wristDiam * 1.04,
      wristDiam * 1.09,
      sleeveFoldMat,
    );

    // Eldiven bilek geçişi (koyu mat eldiven kumaşı, kol ile avuç arasındaki boşluğu kapatır)
    const gloveNeckEnd = rig.wrist.add(dirUnit.scale(0.012));
    const gloveNeckStart = rig.wrist.subtract(dirUnit.scale(0.024));
    this.addArmSegment(
      `${prefix}-glove-wrist`,
      scene,
      parent,
      gloveNeckStart,
      gloveNeckEnd,
      wristDiam * 0.96,
      wristDiam * 1.03,
      gloveMat,
    );

    // 3) Geniş ve etli taktik eldiven avuç/sırt bloğu
    const palm = this.addBox(
      `${prefix}-palm`,
      scene,
      parent,
      rig.palmSize,
      rig.palmPos.x,
      rig.palmPos.y,
      rig.palmPos.z,
      gloveMat,
    );
    palm.rotation.copyFrom(rig.palmRot);

    // 4) Sertleştirilmiş eklem koruma (knuckle guard)
    const knuckle = this.addBox(
      `${prefix}-knuckle`,
      scene,
      parent,
      rig.knuckleSize,
      rig.knucklePos.x,
      rig.knucklePos.y,
      rig.knucklePos.z,
      glovePad,
    );
    knuckle.rotation.copyFrom(rig.knuckleRot ?? rig.palmRot);

    // 5) İki boğumlu başparmak
    const thumb = this.addBox(
      `${prefix}-thumb`,
      scene,
      parent,
      rig.thumbSize,
      rig.thumbPos.x,
      rig.thumbPos.y,
      rig.thumbPos.z,
      gloveMat,
    );
    thumb.rotation.copyFrom(rig.thumbRot);

    if (rig.thumbTipPos && rig.thumbTipSize && rig.thumbTipRot) {
      const thumbTip = this.addBox(
        `${prefix}-thumb-tip`,
        scene,
        parent,
        rig.thumbTipSize,
        rig.thumbTipPos.x,
        rig.thumbTipPos.y,
        rig.thumbTipPos.z,
        gloveMat,
      );
      thumbTip.rotation.copyFrom(rig.thumbTipRot);
    }

    // 6) Alt kundağı / kabzayı kavrayan boğumlu parmak blokları
    rig.fingers.forEach((f, idx) => {
      const finger = this.addBox(
        `${prefix}-finger-${idx}`,
        scene,
        parent,
        f.size,
        f.pos.x,
        f.pos.y,
        f.pos.z,
        gloveMat,
      );
      finger.rotation.copyFrom(f.rot);

      if (f.tipPos && f.tipSize && f.tipRot) {
        const tip = this.addBox(
          `${prefix}-finger-tip-${idx}`,
          scene,
          parent,
          f.tipSize,
          f.tipPos.x,
          f.tipPos.y,
          f.tipPos.z,
          gloveMat,
        );
        tip.rotation.copyFrom(f.tipRot);
      }
    });
  }

  private addArmSegment(
    name: string,
    scene: Scene,
    parent: TransformNode,
    start: Vector3,
    end: Vector3,
    startDiam: number,
    endDiam: number,
    material: PBRMaterial,
  ): Mesh {
    const dir = end.subtract(start);
    const length = Math.max(0.01, dir.length());
    const dirNorm = dir.scale(1 / length);

    const mesh = MeshBuilder.CreateCylinder(
      name,
      {
        diameterBottom: startDiam,
        diameterTop: endDiam,
        height: length,
        tessellation: 14,
      },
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
   * Prosedürel fırçalanmış orta-koyu antrasit çelik PBR malzemesi (gölgede net, güneşte patlamaz).
   */
  private createBrushedGunmetalPbr(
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

    for (let y = 0; y < 256; y += 1) {
      const n = Math.sin(y * 1.37) * 0.5 + Math.cos(y * 3.11) * 0.5;
      ctx.fillStyle = n > 0 ? 'rgba(155, 166, 180, 0.09)' : 'rgba(8, 10, 13, 0.14)';
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 160; i += 1) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      const w = 18 + (i % 44);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(170, 180, 194, 0.08)' : 'rgba(8, 10, 13, 0.15)';
      ctx.fillRect(x, y, w, 1);
    }
    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 1.3, (x, y) => {
      return Math.sin(y * 0.85) * 0.35 + Math.sin(y * 2.4 + x * 0.12) * 0.25;
    });

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.92, 0.94, 0.97);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.28;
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

  /**
   * CS2 koyu zeytin-antrasit kol yeni PBR malzemesi:
   * Sık düzenli halka/boğum yerine seyrek, yumuşak ve düzensiz çapraz kumaş kırışıklıkları.
   */
  private createCs2SleevePbr(name: string, scene: Scene, baseHex: string): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // İnce mat kanvas/kumaş dokusu (belirgin ızgara çizgisi olmadan)
    for (let i = 0; i < 1100; i += 1) {
      const x = (i * 59 + Math.floor(i / 19) * 11) % 256;
      const y = (i * 101 + Math.floor(i / 29) * 17) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(66, 74, 64, 0.06)' : 'rgba(10, 12, 10, 0.09)';
      ctx.fillRect(x, y, 3, 2);
    }

    // Seyrek, yumuşak ve asimetrik çapraz kumaş katlanma gölgeleri (3 geniş yumuşak kırışık)
    const creases: Array<[number, number, number, number, number, number]> = [
      [18, 42, 118, 86, 242, 62],
      [6, 146, 136, 126, 250, 174],
      [28, 224, 152, 206, 246, 238],
    ];
    for (const [x0, y0, cx, cy, x1, y1] of creases) {
      ctx.strokeStyle = 'rgba(10, 12, 10, 0.24)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(72, 82, 70, 0.13)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x0, y0 - 7);
      ctx.quadraticCurveTo(cx, cy - 8, x1, y1 - 6);
      ctx.stroke();
    }

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 1.1;
    diff.vScale = 1.1;
    this.textures.push(diff);

    // Düşük frekanslı, düzensiz yumuşak kumaş kırışıklığı normal haritası (boru boğumu yapmaz)
    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 1.0, (x, y) => {
      const diagA = Math.sin(x * 0.06 + y * 0.095 + Math.sin(x * 0.04) * 1.3) * 0.55;
      const diagB = Math.cos(x * 0.08 - y * 0.055) * 0.35;
      const clothGrain = Math.sin(x * 0.9) * Math.cos(y * 0.9) * 0.08;
      return diagA + diagB + clothGrain;
    });
    norm.uScale = 1.1;
    norm.vScale = 1.1;

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.92, 0.94, 0.92);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.16;
    mat.metallic = 0.0;
    mat.roughness = 0.94;
    mat.environmentIntensity = 0.38;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * CS2 koyu karbon-örgü mat taktik eldiven PBR malzemesi.
   */
  private createCs2GlovePbr(name: string, scene: Scene): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    ctx.fillStyle = '#1e2126';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = alt ? 'rgba(54, 60, 68, 0.4)' : 'rgba(10, 12, 15, 0.48)';
        ctx.fillRect(x, y, 6, 4);
      }
    }

    ctx.strokeStyle = 'rgba(10, 11, 13, 0.78)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 68);
    ctx.lineTo(256, 68);
    ctx.moveTo(0, 188);
    ctx.lineTo(256, 188);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(92, 98, 108, 0.3)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 72);
    ctx.lineTo(256, 72);
    ctx.moveTo(0, 192);
    ctx.lineTo(256, 192);
    ctx.stroke();
    ctx.setLineDash([]);

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 2.4;
    diff.vScale = 2.4;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 1.4, (x, y) => {
      return Math.sin(x * 1.1) * Math.sin(y * 1.1) * 0.4;
    });
    norm.uScale = 2.4;
    norm.vScale = 2.4;

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.9, 0.92, 0.96);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.25;
    mat.metallic = 0.04;
    mat.roughness = 0.84;
    mat.environmentIntensity = 0.5;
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
