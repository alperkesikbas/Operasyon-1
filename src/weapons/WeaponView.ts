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

interface GloveRig {
  wrist: Vector3;
  elbow: Vector3;
  palmPos: Vector3;
  palmSize: { w: number; h: number; d: number };
  palmRot: Vector3;
  knucklePos: Vector3;
  knuckleSize: { w: number; h: number; d: number };
  knuckleRot?: Vector3;
  thumbPos: Vector3;
  thumbSize: { w: number; h: number; d: number };
  thumbRot: Vector3;
  fingers: Array<{
    pos: Vector3;
    size: { w: number; h: number; d: number };
    rot: Vector3;
  }>;
  wristDiam?: number;
  elbowDiam?: number;
  omitCuff?: boolean;
}

/**
 * Gerçekçi FPS önkol + taktik eldiven duruşlu, CS oranlarına yakın 4 silah viewmodel'i.
 * - Havada duran küre/beyaz manşet parçaları kaldırıldı; iki önkol ekranın alt kenarından uzanır.
 * - HDRI metalik yansımaları (environmentIntensity) güçlendirildi.
 * - public/assets/models/ içine ak47.glb, pistol.glb, awp.glb, knife.glb, arms.glb bırakıldığında
 *   otomatik yüklenir ve ilgili prosedürel modeli gizler (yoksa sessizce prosedürel kalır).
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
  private readonly meshes: Mesh[] = [];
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

  // CS tarzı alt-sağ doğal FPS kadrajı (alt kolların ekran alt kenarından girmesi için ayarlı)
  private readonly baseX = 0.19;
  private readonly baseY = -0.165;
  private readonly baseZ = 0.48;

  constructor(scene: Scene, camera: Camera) {
    this.root = new TransformNode('viewmodel-root', scene);
    this.root.parent = camera;
    this.root.position.set(this.baseX, this.baseY, this.baseZ);

    // HDRI yansımalarını güçlü ve temiz gösteren kalibre edilmiş PBR malzemeler
    const gunMetal = this.createPbr(
      'vm-gun-metal',
      scene,
      new Color3(0.38, 0.41, 0.46),
      0.9,
      0.24,
      1.3,
    );
    const darkSteel = this.createPbr(
      'vm-dark-steel',
      scene,
      new Color3(0.24, 0.26, 0.3),
      0.86,
      0.3,
      1.25,
    );
    const brightBlade = this.createPbr(
      'vm-blade-steel',
      scene,
      new Color3(0.84, 0.87, 0.92),
      0.96,
      0.14,
      1.4,
    );
    const polymerMat = this.createPbr(
      'vm-polymer',
      scene,
      new Color3(0.14, 0.15, 0.17),
      0.08,
      0.62,
      0.85,
    );
    const awpOlive = this.createPbr(
      'vm-awp-olive',
      scene,
      new Color3(0.24, 0.32, 0.21),
      0.06,
      0.64,
      0.9,
    );
    const scopeLens = this.createPbr(
      'vm-scope-lens',
      scene,
      new Color3(0.06, 0.2, 0.34),
      0.25,
      0.08,
      1.5,
    );
    const akWood = this.createWalnutWoodPbr('vm-ak-walnut', scene);
    const akGunmetal = this.createBrushedGunmetalPbr(
      'vm-ak-gunmetal',
      scene,
      '#24282e',
      0.56,
      0.48,
      0.46,
    );
    const akDarkSteel = this.createBrushedGunmetalPbr(
      'vm-ak-dark-steel',
      scene,
      '#181b20',
      0.5,
      0.54,
      0.4,
    );
    const akBoltSteel = this.createBrushedGunmetalPbr(
      'vm-ak-bolt-steel',
      scene,
      '#30353d',
      0.62,
      0.42,
      0.5,
    );
    const akSleeveMat = this.createAkMatteSleevePbr('vm-ak-sleeve', scene);
    const akGloveMat = this.createAkMatteGlovePbr('vm-ak-glove', scene);
    const akGlovePad = this.createPbr(
      'vm-ak-glove-pad',
      scene,
      new Color3(0.08, 0.09, 0.1),
      0.04,
      0.86,
      0.22,
    );

    const gloveMat = this.createTacticalGlovePbr('vm-glove', scene);
    const glovePad = this.createPbr(
      'vm-glove-pad',
      scene,
      new Color3(0.09, 0.1, 0.11),
      0.16,
      0.56,
      0.85,
    );
    const sleeveMat = this.createTacticalSleevePbr('vm-sleeve', scene);

    // Parlak yıldız-parıltı namlu alevi malzemesi (additive glow)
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

    this.buildRifleModel(
      scene,
      akGunmetal,
      akDarkSteel,
      akBoltSteel,
      akWood,
      akGloveMat,
      akGlovePad,
      akSleeveMat,
    );
    this.buildPistolModel(scene, gunMetal, darkSteel, polymerMat, gloveMat, glovePad, sleeveMat);
    this.buildSniperModel(
      scene,
      gunMetal,
      darkSteel,
      polymerMat,
      awpOlive,
      scopeLens,
      gloveMat,
      glovePad,
      sleeveMat,
    );
    this.buildKnifeModel(scene, brightBlade, darkSteel, polymerMat, gloveMat, glovePad, sleeveMat);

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
    const xOffset = isNarrow ? -0.055 : 0;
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

  /**
   * public/assets/models/ altındaki isteğe bağlı .glb modellerini asenkron yükler.
   * Dosya mevcutsa ilgili prosedürel modeli gizleyip .glb modelini devreye alır.
   */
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
      const procNode = this.proceduralWeaponNodes.get(id);
      procNode?.setEnabled(false);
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
      for (const procArms of this.proceduralArmsNodes.values()) {
        procArms.setEnabled(false);
      }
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
  // 1) AK-47M — Sağ alt köşeden merkeze çapraz CS açısı
  // --------------------------------------------------------------------------
  private buildRifleModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    chromeSteel: PBRMaterial,
    akWood: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
  ): void {
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'rifle_ak',
      scene,
      new Vector3(-0.008, 0.006, 0.018),
      new Vector3(0.026, -0.14, -0.045),
    );

    // Ana çelik gövde (stamped receiver), nervürlü üst kapak ve sürgü taşıyıcı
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
      0.285,
      0,
      0.028,
      -0.02,
      gunMetal,
      14,
    );
    dustCover.scaling.set(1.02, 1.0, 0.88);
    for (const rz of [-0.095, -0.035, 0.025]) {
      const rib = this.addBarrel(
        `ak-rib-${rz}`,
        scene,
        weaponNode,
        0.0515,
        0.009,
        0,
        0.029,
        rz,
        darkSteel,
        12,
      );
      rib.scaling.set(1.02, 1.0, 0.88);
    }

    // Parlak çelik sürgü + kurma kolu + emniyet mandalı
    this.addBox(
      'ak-bolt-carrier',
      scene,
      weaponNode,
      { w: 0.013, h: 0.018, d: 0.11 },
      0.025,
      0.02,
      0.06,
      chromeSteel,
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
      chromeSteel,
    );
    charging.rotation.z = Math.PI / 2;
    this.addBox(
      'ak-selector',
      scene,
      weaponNode,
      { w: 0.007, h: 0.014, d: 0.075 },
      0.029,
      0.002,
      -0.03,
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

    // Sıcak lamine ahşap el kundağı (alt + üst) ve çelik yüksük
    const handguardLow = this.addCapsule(
      'ak-handguard-low',
      scene,
      weaponNode,
      0.028,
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

    // Silindirik namlu, gaz borusu, gaz bloğu, temizleme çubuğu, eğimli namlu freni ve korumalı arpacık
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

    // Korumalı ön arpacık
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

    // Kavisli AK-47 muz şarjörü (ExtrudeShape — daha belirgin ve dolgun profil)
    const magProfile: Vector3[] = [
      new Vector3(-0.019, -0.035, 0),
      new Vector3(0.019, -0.035, 0),
      new Vector3(0.021, 0, 0),
      new Vector3(0.019, 0.035, 0),
      new Vector3(-0.019, 0.035, 0),
      new Vector3(-0.021, 0, 0),
      new Vector3(-0.019, -0.035, 0),
    ];
    const magPath: Vector3[] = [
      new Vector3(0, -0.02, 0.082),
      new Vector3(0, -0.07, 0.09),
      new Vector3(0, -0.125, 0.106),
      new Vector3(0, -0.178, 0.132),
      new Vector3(0, -0.228, 0.168),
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
    curvedMag.parent = weaponNode;
    curvedMag.material = darkSteel;
    curvedMag.isPickable = false;
    curvedMag.checkCollisions = false;
    this.meshes.push(curvedMag);

    // Şarjör taban plakası ve yan pres kaburga vurgusu
    const magFloor = this.addBox(
      'ak-mag-floorplate',
      scene,
      weaponNode,
      { w: 0.042, h: 0.012, d: 0.076 },
      0,
      -0.23,
      0.17,
      gunMetal,
    );
    magFloor.rotation.x = 0.52;

    // Ahşap dipçik + metal dipçik tabanı + kabza + tetik korkuluğu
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
    const grip = this.addCapsule(
      'ak-grip',
      scene,
      weaponNode,
      0.02,
      0.115,
      0,
      -0.082,
      -0.095,
      akWood,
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

    // Kısa ve daha yatay açılı sol kol (manşetsiz) + sağ tutuş kolu
    this.buildTwoArms(
      scene,
      armsNode,
      'ak',
      {
        wrist: new Vector3(-0.04, -0.044, 0.225),
        elbow: new Vector3(-0.34, -0.175, -0.02),
        palmPos: new Vector3(-0.018, -0.035, 0.268),
        palmSize: { w: 0.068, h: 0.042, d: 0.088 },
        palmRot: new Vector3(0.12, 0.14, -0.28),
        knucklePos: new Vector3(-0.038, -0.022, 0.272),
        knuckleSize: { w: 0.02, h: 0.022, d: 0.072 },
        thumbPos: new Vector3(-0.034, 0.012, 0.265),
        thumbSize: { w: 0.022, h: 0.022, d: 0.056 },
        thumbRot: new Vector3(-0.22, 0.35, 0.1),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(0.02, -0.018, 0.236 + f * 0.021),
          size: { w: 0.036, h: 0.018, d: 0.018 },
          rot: new Vector3(0.05, 0, 0.28),
        })),
        wristDiam: 0.056,
        elbowDiam: 0.084,
        omitCuff: true,
      },
      {
        wrist: new Vector3(0.02, -0.094, -0.145),
        elbow: new Vector3(0.14, -0.24, -0.34),
        palmPos: new Vector3(0.01, -0.086, -0.094),
        palmSize: { w: 0.056, h: 0.066, d: 0.074 },
        palmRot: new Vector3(-0.24, 0, 0),
        knucklePos: new Vector3(0.024, -0.076, -0.07),
        knuckleSize: { w: 0.018, h: 0.052, d: 0.028 },
        thumbPos: new Vector3(-0.024, -0.058, -0.082),
        thumbSize: { w: 0.02, h: 0.024, d: 0.048 },
        thumbRot: new Vector3(0.1, -0.32, 0),
        fingers: [
          {
            pos: new Vector3(0.022, -0.048, -0.05),
            size: { w: 0.015, h: 0.015, d: 0.052 },
            rot: new Vector3(0.04, -0.22, 0),
          },
          ...[0, 1, 2].map((f) => ({
            pos: new Vector3(-0.012, -0.076 - f * 0.018, -0.074),
            size: { w: 0.036, h: 0.016, d: 0.018 },
            rot: new Vector3(-0.25, 0, 0),
          })),
        ],
        wristDiam: 0.056,
        elbowDiam: 0.086,
        omitCuff: true,
      },
      gloveMat,
      glovePad,
      sleeveMat,
    );

    this.muzzleFlashes.set('rifle_ak', this.createMuzzleFlash(scene, group, 0, 0.006, 0.74, 0.22));
  }

  // --------------------------------------------------------------------------
  // 2) 9MM Tabanca — İnce USP/Glock sürgülü oran, çift elle alttan destekli
  // --------------------------------------------------------------------------
  private buildPistolModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
  ): void {
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'pistol_9mm',
      scene,
      new Vector3(-0.03, 0.03, 0.06),
      new Vector3(0.01, -0.06, -0.01),
    );

    // İnce USP/Glock sürgüsü, namlu ucu ve kovan atma penceresi
    this.addBox(
      'pistol-slide',
      scene,
      weaponNode,
      { w: 0.032, h: 0.036, d: 0.225 },
      0,
      0.025,
      0.065,
      gunMetal,
    );
    // Kovan atma penceresi detayı
    this.addBox(
      'pistol-ejection',
      scene,
      weaponNode,
      { w: 0.008, h: 0.016, d: 0.048 },
      0.014,
      0.03,
      0.075,
      darkSteel,
    );
    // Arka sürgü tırtıkları
    for (let i = 0; i < 4; i += 1) {
      this.addBox(
        `pistol-serr-${i}`,
        scene,
        weaponNode,
        { w: 0.035, h: 0.028, d: 0.004 },
        0,
        0.024,
        -0.028 + i * 0.011,
        darkSteel,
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
      darkSteel,
    );
    this.addBox(
      'pistol-rear-sight-r',
      scene,
      weaponNode,
      { w: 0.008, h: 0.012, d: 0.014 },
      0.008,
      0.048,
      -0.038,
      darkSteel,
    );
    this.addBox(
      'pistol-front-sight',
      scene,
      weaponNode,
      { w: 0.006, h: 0.012, d: 0.01 },
      0,
      0.048,
      0.165,
      darkSteel,
    );

    // Polimer alt gövde + ray + tetik korkuluğu + çıkıntılı namlu ucu
    this.addBox(
      'pistol-frame',
      scene,
      weaponNode,
      { w: 0.029, h: 0.022, d: 0.198 },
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
    this.addBarrel('pistol-barrel', scene, weaponNode, 0.015, 0.042, 0, 0.024, 0.186, darkSteel, 12);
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
      { w: 0.031, h: 0.112, d: 0.048 },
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
      { w: 0.033, h: 0.014, d: 0.052 },
      0,
      -0.122,
      -0.04,
      darkSteel,
    );

    // Çift elle alttan destekli taktik tutuş + ekran alt kenarından uzanan iki önkol
    this.buildTwoArms(
      scene,
      armsNode,
      'pistol',
      {
        wrist: new Vector3(-0.046, -0.102, -0.095),
        elbow: new Vector3(-0.24, -0.35, -0.38),
        palmPos: new Vector3(-0.024, -0.072, -0.02),
        palmSize: { w: 0.034, h: 0.064, d: 0.07 },
        palmRot: new Vector3(-0.2, 0.22, -0.14),
        knucklePos: new Vector3(-0.03, -0.068, 0.012),
        knuckleSize: { w: 0.024, h: 0.052, d: 0.02 },
        thumbPos: new Vector3(-0.026, -0.014, 0.028),
        thumbSize: { w: 0.018, h: 0.02, d: 0.062 },
        thumbRot: new Vector3(0.06, 0.16, 0),
        fingers: [0, 1, 2].map((f) => ({
          pos: new Vector3(0.008, -0.072 - f * 0.018, 0.006),
          size: { w: 0.038, h: 0.016, d: 0.018 },
          rot: new Vector3(-0.18, 0.12, 0),
        })),
        wristDiam: 0.058,
        elbowDiam: 0.092,
      },
      {
        wrist: new Vector3(0.032, -0.102, -0.1),
        elbow: new Vector3(0.22, -0.35, -0.39),
        palmPos: new Vector3(0.018, -0.066, -0.03),
        palmSize: { w: 0.034, h: 0.068, d: 0.066 },
        palmRot: new Vector3(-0.22, -0.14, 0),
        knucklePos: new Vector3(0.03, -0.06, -0.012),
        knuckleSize: { w: 0.018, h: 0.052, d: 0.024 },
        thumbPos: new Vector3(-0.016, -0.02, -0.002),
        thumbSize: { w: 0.018, h: 0.02, d: 0.048 },
        thumbRot: new Vector3(0.04, -0.22, 0),
        fingers: [
          {
            pos: new Vector3(0.016, -0.028, 0.034),
            size: { w: 0.014, h: 0.014, d: 0.052 },
            rot: new Vector3(0.02, -0.18, 0),
          },
          ...[0, 1].map((f) => ({
            pos: new Vector3(-0.006, -0.066 - f * 0.02, -0.002),
            size: { w: 0.034, h: 0.016, d: 0.018 },
            rot: new Vector3(-0.2, 0, 0),
          })),
        ],
        wristDiam: 0.058,
        elbowDiam: 0.092,
      },
      gloveMat,
      glovePad,
      sleeveMat,
    );

    this.muzzleFlashes.set('pistol_9mm', this.createMuzzleFlash(scene, group, 0, 0.024, 0.23, 0.15));
  }

  // --------------------------------------------------------------------------
  // 3) AWP — Zeytin yeşili gövde, uzun namlu + fren/susturucu, dürbün, sağ sürgü
  // --------------------------------------------------------------------------
  private buildSniperModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    awpOlive: PBRMaterial,
    scopeLens: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
  ): void {
    const { group, weaponNode, armsNode } = this.createWeaponRig(
      'sniper_awp',
      scene,
      new Vector3(0.015, 0.015, 0.09),
      new Vector3(0.012, -0.075, -0.02),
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

    // Çelik gövde + sağ tarafta karakteristik kurma/sürgü kolu (bolt handle)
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
      0.006,
      0.052,
      0.042,
      0.028,
      -0.03,
      gunMetal,
    );
    boltArm.rotation.z = Math.PI / 2 - 0.35;
    this.addBarrel(
      'awp-bolt-knob',
      scene,
      weaponNode,
      0.022,
      0.024,
      0.064,
      0.014,
      -0.03,
      darkSteel,
      10,
    );

    // Uzun ağır namlu + büyük çok odacıklı namlu freni / susturucu ucu
    this.addBarrel('awp-barrel', scene, weaponNode, 0.025, 0.48, 0, 0.026, 0.49, darkSteel, 14);
    this.addBarrel('awp-muzzle-brake', scene, weaponNode, 0.034, 0.11, 0, 0.026, 0.77, gunMetal, 14);
    this.addBarrel('awp-muzzle-ring', scene, weaponNode, 0.038, 0.018, 0, 0.026, 0.72, darkSteel, 12);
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
      darkSteel,
    );
    this.addBox(
      'awp-ring-2',
      scene,
      weaponNode,
      { w: 0.034, h: 0.032, d: 0.02 },
      0,
      0.066,
      0.13,
      darkSteel,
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
    // Üst ve sağ dürbün ayar düğmeleri (turrets)
    const topTurret = this.addTaperedLimb(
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
    topTurret.isPickable = false;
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

    // Alt kenardan uzanan iki önkol ve koyu taktik eldivenli tutuş
    this.buildTwoArms(
      scene,
      armsNode,
      'awp',
      {
        wrist: new Vector3(-0.045, -0.06, 0.19),
        elbow: new Vector3(-0.37, -0.34, -0.23),
        palmPos: new Vector3(-0.022, -0.042, 0.242),
        palmSize: { w: 0.072, h: 0.044, d: 0.09 },
        palmRot: new Vector3(0.12, 0.14, -0.26),
        knucklePos: new Vector3(-0.044, -0.028, 0.246),
        knuckleSize: { w: 0.02, h: 0.022, d: 0.072 },
        thumbPos: new Vector3(-0.036, 0.004, 0.24),
        thumbSize: { w: 0.022, h: 0.022, d: 0.056 },
        thumbRot: new Vector3(-0.2, 0.3, 0.12),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(0.022, -0.024, 0.21 + f * 0.021),
          size: { w: 0.036, h: 0.018, d: 0.018 },
          rot: new Vector3(0.05, 0, 0.28),
        })),
        wristDiam: 0.064,
        elbowDiam: 0.1,
      },
      {
        wrist: new Vector3(0.026, -0.096, -0.155),
        elbow: new Vector3(0.16, -0.35, -0.44),
        palmPos: new Vector3(0.014, -0.072, -0.095),
        palmSize: { w: 0.056, h: 0.064, d: 0.072 },
        palmRot: new Vector3(-0.22, 0, 0),
        knucklePos: new Vector3(0.026, -0.062, -0.072),
        knuckleSize: { w: 0.018, h: 0.05, d: 0.028 },
        thumbPos: new Vector3(-0.024, -0.046, -0.08),
        thumbSize: { w: 0.02, h: 0.022, d: 0.046 },
        thumbRot: new Vector3(0.08, -0.28, 0),
        fingers: [
          {
            pos: new Vector3(0.022, -0.04, -0.05),
            size: { w: 0.015, h: 0.015, d: 0.05 },
            rot: new Vector3(0.04, -0.2, 0),
          },
          ...[0, 1, 2].map((f) => ({
            pos: new Vector3(-0.012, -0.066 - f * 0.018, -0.074),
            size: { w: 0.036, h: 0.016, d: 0.018 },
            rot: new Vector3(-0.22, 0, 0),
          })),
        ],
        wristDiam: 0.062,
        elbowDiam: 0.098,
      },
      gloveMat,
      glovePad,
      sleeveMat,
    );

    this.muzzleFlashes.set('sniper_awp', this.createMuzzleFlash(scene, group, 0, 0.026, 0.85, 0.28));
  }

  // --------------------------------------------------------------------------
  // 4) Taktik Karambit / Kavisli Bıçak — Parlak metal ağız ve parmak halkası
  // --------------------------------------------------------------------------
  private buildKnifeModel(
    scene: Scene,
    brightBlade: PBRMaterial,
    darkSteel: PBRMaterial,
    polymerMat: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
  ): void {
    const { weaponNode, armsNode } = this.createWeaponRig(
      'knife_tactical',
      scene,
      new Vector3(-0.025, 0.045, 0.06),
      new Vector3(0.06, -0.18, 0.14),
    );

    // Kavisli karambit kabza profili (ExtrudeShape)
    const handleShape: Vector3[] = [
      new Vector3(-0.01, -0.017, 0),
      new Vector3(0.01, -0.017, 0),
      new Vector3(0.012, 0, 0),
      new Vector3(0.01, 0.017, 0),
      new Vector3(-0.01, 0.017, 0),
      new Vector3(-0.012, 0, 0),
      new Vector3(-0.01, -0.017, 0),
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
    handle.parent = weaponNode;
    handle.material = polymerMat;
    handle.isPickable = false;
    handle.checkCollisions = false;
    this.meshes.push(handle);

    // Parmak halkası (karambit pommel ring)
    const ring = MeshBuilder.CreateTorus(
      'knife-ring',
      { diameter: 0.046, thickness: 0.01, tessellation: 18 },
      scene,
    );
    ring.parent = weaponNode;
    ring.position.set(0, -0.015, -0.072);
    ring.rotation.z = Math.PI / 2;
    ring.material = darkSteel;
    ring.isPickable = false;
    ring.checkCollisions = false;
    this.meshes.push(ring);

    // Kavisli parlak çelik karambit bıçak ağzı (HDRI yansımalı)
    const bladeProfile: Vector3[] = [
      new Vector3(-0.0035, -0.022, 0),
      new Vector3(0.0035, -0.022, 0),
      new Vector3(0.0012, 0.022, 0),
      new Vector3(-0.0012, 0.022, 0),
      new Vector3(-0.0035, -0.022, 0),
    ];
    const bladePath: Vector3[] = [
      new Vector3(0, 0.024, 0.094),
      new Vector3(0, 0.056, 0.145),
      new Vector3(0, 0.078, 0.195),
      new Vector3(0, 0.074, 0.242),
      new Vector3(0, 0.044, 0.278),
    ];
    const blade = MeshBuilder.ExtrudeShapeCustom(
      'knife-karambit-blade',
      {
        shape: bladeProfile,
        path: bladePath,
        scaleFunction: (_i: number, dist: number) => Math.max(0.18, 1 - Math.pow(dist / 0.23, 2.2)),
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    blade.parent = weaponNode;
    blade.material = brightBlade;
    blade.isPickable = false;
    blade.checkCollisions = false;
    this.meshes.push(blade);

    // Sağ el bıçağı kavrar, sol önkol alt-soldan dengeleyici FPS duruşunda girer
    this.buildTwoArms(
      scene,
      armsNode,
      'knife',
      {
        wrist: new Vector3(-0.22, -0.145, -0.04),
        elbow: new Vector3(-0.38, -0.36, -0.26),
        palmPos: new Vector3(-0.175, -0.095, 0.045),
        palmSize: { w: 0.06, h: 0.048, d: 0.082 },
        palmRot: new Vector3(0.26, 0.34, -0.28),
        knucklePos: new Vector3(-0.175, -0.075, 0.086),
        knuckleSize: { w: 0.056, h: 0.02, d: 0.026 },
        thumbPos: new Vector3(-0.138, -0.086, 0.055),
        thumbSize: { w: 0.02, h: 0.02, d: 0.052 },
        thumbRot: new Vector3(0.22, 0.14, 0),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(-0.192 + f * 0.015, -0.092, 0.105),
          size: { w: 0.013, h: 0.018, d: 0.042 },
          rot: new Vector3(-0.35, 0.25, 0),
        })),
        wristDiam: 0.06,
        elbowDiam: 0.095,
      },
      {
        wrist: new Vector3(0.028, -0.048, -0.095),
        elbow: new Vector3(0.18, -0.33, -0.38),
        palmPos: new Vector3(0.01, -0.004, 0.006),
        palmSize: { w: 0.046, h: 0.058, d: 0.078 },
        palmRot: new Vector3(0.18, -0.08, 0.12),
        knucklePos: new Vector3(0.032, 0.006, 0.014),
        knuckleSize: { w: 0.018, h: 0.048, d: 0.058 },
        thumbPos: new Vector3(-0.02, 0.024, 0.024),
        thumbSize: { w: 0.02, h: 0.02, d: 0.052 },
        thumbRot: new Vector3(0.1, -0.22, 0),
        fingers: [0, 1, 2, 3].map((f) => ({
          pos: new Vector3(-0.016, -0.002 + f * 0.008, -0.026 + f * 0.02),
          size: { w: 0.036, h: 0.016, d: 0.017 },
          rot: new Vector3(0.12, 0, -0.2),
        })),
        wristDiam: 0.062,
        elbowDiam: 0.096,
      },
      gloveMat,
      glovePad,
      sleeveMat,
    );
  }

  // --------------------------------------------------------------------------
  // Ortak FPS iki önkol + koyu taktik eldiven kurucu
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
  ): void {
    this.buildSingleArmAndGlove(scene, parent, `${prefix}-l`, left, gloveMat, glovePad, sleeveMat);
    this.buildSingleArmAndGlove(scene, parent, `${prefix}-r`, right, gloveMat, glovePad, sleeveMat);
  }

  private buildSingleArmAndGlove(
    scene: Scene,
    parent: TransformNode,
    prefix: string,
    rig: GloveRig,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
  ): void {
    const wristDiam = rig.wristDiam ?? 0.062;
    const elbowDiam = rig.elbowDiam ?? 0.096;

    // 1) Koyu kumaş kol yenli önkol (ekran alt kenarına kadar kesintisiz uzanır)
    this.addArmSegment(
      `${prefix}-forearm`,
      scene,
      parent,
      rig.wrist,
      rig.elbow,
      wristDiam,
      elbowDiam,
      sleeveMat,
    );

    // 2) Eldiven bilek bandı (cuff) — AK-47'de manşet olmadan kol doğrudan eldivenle birleşir
    if (!rig.omitCuff) {
      const armDir = rig.elbow.subtract(rig.wrist);
      const dirLen = Math.max(0.001, armDir.length());
      const cuffEnd = rig.wrist.add(armDir.scale(0.048 / dirLen));
      const cuffStart = rig.wrist.subtract(armDir.scale(0.015 / dirLen));
      this.addArmSegment(
        `${prefix}-cuff`,
        scene,
        parent,
        cuffStart,
        cuffEnd,
        wristDiam * 1.04,
        wristDiam * 1.09,
        glovePad,
      );
    }

    // 3) Eldiven avuç içi/sırtı bloğu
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

    // 4) Sert eklem koruma pedi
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

    // 5) Başparmak bloğu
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

    // 6) Kavrayan parmak blokları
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
    });
  }

  /**
   * İki 3D nokta (bilek -> dirsek) arasında yönlendirilmiş, kesintisiz ve konik önkol segmenti kurar.
   */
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
        tessellation: 12,
      },
      scene,
    );
    mesh.parent = parent;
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

    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    this.meshes.push(mesh);
    return mesh;
  }

  /**
   * Çok düzlemli, şeffaf additive yıldız parıltısı + parlak sıcak çekirdekli namlu alevi.
   */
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
      this.meshes.push(m);
    }

    flashRoot.setEnabled(false);
    return flashRoot;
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
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    this.meshes.push(mesh);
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
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.rotation.x = Math.PI / 2;
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    this.meshes.push(mesh);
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
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    this.meshes.push(mesh);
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
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    this.meshes.push(mesh);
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
   * Koyu yeşil/gri ripstop askeri kumaş dokulu kol yen malzemesi.
   */
  private createTacticalSleevePbr(name: string, scene: Scene): PBRMaterial {
    const tex = new DynamicTexture('tex-tactical-sleeve', { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext();

    // Koyu zeytin-gri kamuflaj tabanı
    ctx.fillStyle = '#2d332c';
    ctx.fillRect(0, 0, 256, 256);

    // İnce ripstop kare dokuma çizgileri
    ctx.strokeStyle = 'rgba(20, 24, 19, 0.42)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 256; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    // Hafif dokuma/kıvrım ton farkları
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? 'rgba(62, 68, 58, 0.16)' : 'rgba(18, 22, 18, 0.16)';
      ctx.fillRect(0, y, 256, 16);
    }

    tex.update();
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = 2.0;
    tex.vScale = 2.0;
    this.textures.push(tex);

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex;
    mat.albedoColor = new Color3(0.95, 0.96, 0.94);
    mat.metallic = 0.02;
    mat.roughness = 0.86;
    mat.environmentIntensity = 0.72;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * Koyu karbon/naylon dokulu taktik eldiven PBR malzemesi (dikiş + örgü kabartmalı).
   */
  private createTacticalGlovePbr(name: string, scene: Scene): PBRMaterial {
    const tex = new DynamicTexture('tex-tactical-glove', { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext();

    // Koyu grafit-kömür ana kumaş
    ctx.fillStyle = '#22252a';
    ctx.fillRect(0, 0, 256, 256);

    // Karbon-örgü çapraz dokuma deseni
    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = alt ? 'rgba(62, 68, 76, 0.42)' : 'rgba(14, 16, 19, 0.48)';
        ctx.fillRect(x, y, 6, 4);
        ctx.fillStyle = alt ? 'rgba(18, 20, 24, 0.35)' : 'rgba(54, 58, 66, 0.32)';
        ctx.fillRect(x + 2, y + 4, 6, 4);
      }
    }

    // Taktik dikiş hatları ve güçlendirilmiş şeritler
    ctx.strokeStyle = 'rgba(12, 14, 16, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(256, 64);
    ctx.moveTo(0, 192);
    ctx.lineTo(256, 192);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(90, 96, 106, 0.35)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 68);
    ctx.lineTo(256, 68);
    ctx.moveTo(0, 196);
    ctx.lineTo(256, 196);
    ctx.stroke();
    ctx.setLineDash([]);

    tex.update();
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = 2.5;
    tex.vScale = 2.5;
    this.textures.push(tex);

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex;
    mat.albedoColor = new Color3(0.9, 0.92, 0.96);
    mat.metallic = 0.08;
    mat.roughness = 0.74;
    mat.environmentIntensity = 0.78;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * Şeffaf radyal yıldız parıltısı (muzzle flash) dokusu.
   */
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
   * AK-47M için prosedürel fırçalanmış koyu gunmetal antrasit çelik (hafif bump + dengeli roughness).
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

    // İnce yatay fırçalanmış çelik çizgileri ve mat metal aşınma izleri
    for (let y = 0; y < 256; y += 1) {
      const n = Math.sin(y * 1.37) * 0.5 + Math.cos(y * 3.11) * 0.5;
      ctx.fillStyle = n > 0 ? 'rgba(130, 140, 154, 0.08)' : 'rgba(6, 8, 10, 0.14)';
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 160; i += 1) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      const w = 18 + (i % 44);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(148, 158, 170, 0.07)' : 'rgba(8, 10, 12, 0.16)';
      ctx.fillRect(x, y, w, 1);
    }
    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 1.35, (x, y) => {
      return Math.sin(y * 0.85) * 0.35 + Math.sin(y * 2.4 + x * 0.12) * 0.25;
    });

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.86, 0.88, 0.92);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.28;
    mat.metallic = metallic;
    mat.roughness = roughness;
    mat.environmentIntensity = environmentIntensity;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * AK-47M için prosedürel sıcak koyu ceviz damarlı ahşap dokusu + damar bump haritası.
   */
  private createWalnutWoodPbr(name: string, scene: Scene): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    // Sıcak koyu ceviz taban rengi
    ctx.fillStyle = '#4a2613';
    ctx.fillRect(0, 0, 256, 256);

    // Dalgalı ahşap damar katmanları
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
          ? 'rgba(34, 15, 6, 0.56)'
          : y % 4 === 0
            ? 'rgba(116, 62, 28, 0.32)'
            : 'rgba(54, 26, 12, 0.34)';
      ctx.lineWidth = y % 10 === 0 ? 2.4 : 1.4;
      ctx.stroke();
    }

    // İnce boylamasına gözenek çizgileri
    for (let i = 0; i < 240; i += 1) {
      const x = (i * 47) % 256;
      const y = (i * 89) % 256;
      ctx.fillStyle = 'rgba(28, 12, 5, 0.28)';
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
    mat.albedoColor = new Color3(0.96, 0.9, 0.84);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.36;
    mat.metallic = 0.0;
    mat.roughness = 0.56;
    mat.environmentIntensity = 0.36;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * AK-47M kol yeni için koyu zeytin-antrasit mat kumaş dokusu + hafif kırışık bump çizgileri.
   */
  private createAkMatteSleevePbr(name: string, scene: Scene): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    // Koyu zeytin-antrasit mat kumaş tabanı
    ctx.fillStyle = '#1f241f';
    ctx.fillRect(0, 0, 256, 256);

    // İnce dokuma ızgarası
    ctx.strokeStyle = 'rgba(12, 15, 13, 0.44)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 256; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    // Kumaş katlanma / kırışık gölge şeritleri
    for (let k = 0; k < 7; k += 1) {
      const yBase = 18 + k * 34;
      ctx.strokeStyle = 'rgba(9, 11, 10, 0.52)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, yBase);
      ctx.quadraticCurveTo(128, yBase + (k % 2 === 0 ? 12 : -10), 256, yBase + 4);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(54, 62, 54, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, yBase - 4);
      ctx.quadraticCurveTo(128, yBase + (k % 2 === 0 ? 8 : -14), 256, yBase);
      ctx.stroke();
    }

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 1.8;
    diff.vScale = 1.8;
    this.textures.push(diff);

    const norm = this.createProceduralNormalMap(`${name}-norm`, scene, 128, 2.2, (x, y) => {
      const fold = Math.sin(y * 0.28 + Math.sin(x * 0.05) * 1.1) * 0.65;
      const weave = (Math.sin(x * 1.57) + Math.sin(y * 1.57)) * 0.14;
      return fold + weave;
    });
    norm.uScale = 1.8;
    norm.vScale = 1.8;

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.88, 0.9, 0.88);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.42;
    mat.metallic = 0.0;
    mat.roughness = 0.95;
    mat.environmentIntensity = 0.24;
    this.pbrMaterials.push(mat);
    return mat;
  }

  /**
   * AK-47M için parlamasız koyu mat taktik eldiven dokusu.
   */
  private createAkMatteGlovePbr(name: string, scene: Scene): PBRMaterial {
    const diff = new DynamicTexture(`${name}-diff`, { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    ctx.fillStyle = '#17191d';
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = alt ? 'rgba(38, 42, 48, 0.36)' : 'rgba(9, 10, 12, 0.48)';
        ctx.fillRect(x, y, 6, 4);
      }
    }

    ctx.strokeStyle = 'rgba(8, 9, 11, 0.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 72);
    ctx.lineTo(256, 72);
    ctx.moveTo(0, 184);
    ctx.lineTo(256, 184);
    ctx.stroke();

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 2.4;
    diff.vScale = 2.4;
    this.textures.push(diff);

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.82, 0.84, 0.88);
    mat.metallic = 0.02;
    mat.roughness = 0.9;
    mat.environmentIntensity = 0.24;
    this.pbrMaterials.push(mat);
    return mat;
  }

  private hideAllMuzzleFlashes(): void {
    for (const flash of this.muzzleFlashes.values()) {
      flash.setEnabled(false);
    }
  }
}
