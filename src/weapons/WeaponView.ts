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
import {
  ARMS_GLB_FILE,
  LoadedGlbAsset,
  WEAPON_GLB_FILES,
  tryLoadOptionalGlb,
} from './ViewmodelGlbLoader';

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
  private kickOffsetZ = 0;
  private kickPitchX = 0;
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

    // Tüm silahlarda ortak CS2 kırışık mat zeytin-antrasit kol + bilek kıvrımı + etli koyu taktik eldiven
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
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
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
    this.muzzleFlashTimer = 0;
    this.muzzleLightPeak = 0;
    this.muzzleLight.intensity = 0;
    this.hideAllMuzzleFlashes();
  }

  public triggerFireVisual(): void {
    if (this.activeWeapon === 'knife_tactical') {
      this.slashProgress = 1;
      return;
    }

    const isSniper = this.activeWeapon === 'sniper_awp';
    const isRifle = this.activeWeapon === 'rifle_ak';
    this.kickOffsetZ = isSniper ? 0.12 : isRifle ? 0.068 : 0.048;
    this.kickPitchX = isSniper ? 0.22 : isRifle ? 0.115 : 0.088;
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

    // 2. Ateş geri tepmesi, çekme ve bıçak savurma animasyonu sönümlemesi
    this.kickOffsetZ = Math.max(0, this.kickOffsetZ - dt * 0.55);
    this.kickPitchX = Math.max(0, this.kickPitchX - dt * 0.98);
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
      slashRotY,
      reloadTiltZ + slashRotZ,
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
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    sleeveFoldMat: PBRMaterial,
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

    // CS2 T-kolu tarzı kalın, dirsekten bileğe incelen sol alt köşe kolu + kundağı kavrayan eldiven
    this.buildTwoArms(
      scene,
      armsNode,
      'ak',
      {
        wrist: new Vector3(-0.044, -0.048, 0.215),
        elbow: new Vector3(-0.43, -0.27, -0.14),
        midBend: new Vector3(-0.026, -0.042, 0.024),
        palmPos: new Vector3(-0.016, -0.042, 0.27),
        palmSize: { w: 0.088, h: 0.052, d: 0.104 },
        palmRot: new Vector3(0.08, 0.14, -0.24),
        knucklePos: new Vector3(-0.048, -0.026, 0.274),
        knuckleSize: { w: 0.026, h: 0.03, d: 0.088 },
        thumbPos: new Vector3(-0.038, 0.009, 0.264),
        thumbSize: { w: 0.027, h: 0.027, d: 0.056 },
        thumbRot: new Vector3(-0.16, 0.34, 0.12),
        thumbTipPos: new Vector3(-0.025, 0.025, 0.302),
        thumbTipSize: { w: 0.023, h: 0.022, d: 0.038 },
        thumbTipRot: new Vector3(-0.05, 0.22, 0.08),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(0.025, -0.024, 0.232 + f * 0.024),
          size: { w: 0.042, h: 0.023, d: 0.02 },
          rot: new Vector3(0.05, 0, 0.34),
          tipPos: new Vector3(0.036, 0.002, 0.232 + f * 0.024),
          tipSize: { w: 0.022, h: 0.032, d: 0.018 },
          tipRot: new Vector3(0.04, 0, -0.22),
        })),
        wristDiam: 0.08,
        elbowDiam: 0.158,
      },
      {
        wrist: new Vector3(0.028, -0.095, -0.148),
        elbow: new Vector3(0.25, -0.23, -0.35),
        midBend: new Vector3(0.024, -0.028, 0.018),
        palmPos: new Vector3(0.012, -0.084, -0.092),
        palmSize: { w: 0.068, h: 0.078, d: 0.086 },
        palmRot: new Vector3(-0.24, 0, 0),
        knucklePos: new Vector3(0.033, -0.074, -0.066),
        knuckleSize: { w: 0.022, h: 0.062, d: 0.034 },
        thumbPos: new Vector3(-0.026, -0.056, -0.08),
        thumbSize: { w: 0.024, h: 0.026, d: 0.052 },
        thumbRot: new Vector3(0.1, -0.32, 0),
        fingers: [
          {
            pos: new Vector3(0.024, -0.046, -0.048),
            size: { w: 0.018, h: 0.018, d: 0.056 },
            rot: new Vector3(0.04, -0.22, 0),
          },
          ...[0, 1, 2].map((f) => ({
            pos: new Vector3(-0.014, -0.074 - f * 0.02, -0.072),
            size: { w: 0.042, h: 0.019, d: 0.021 },
            rot: new Vector3(-0.24, 0, 0),
          })),
        ],
        wristDiam: 0.076,
        elbowDiam: 0.145,
      },
      gloveMat,
      glovePad,
      sleeveMat,
      sleeveFoldMat,
    );

    this.muzzleFlashes.set('rifle_ak', this.createMuzzleFlash(scene, group, 0, 0.006, 0.74, 0.22));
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
