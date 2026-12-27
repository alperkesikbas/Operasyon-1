import { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { WeaponId } from '../data/weapons';

export interface WeaponViewUpdate {
  deltaSeconds: number;
  moveRatio: number;
  grounded: boolean;
  isReloading: boolean;
  reloadProgress: number;
  isScoped?: boolean;
  viewportAspect?: number;
}

/**
 * Detaylı PBR birinci şahıs silah görünümü (Viewmodel) ve yuvarlatılmış koyu taktik eldivenli eller.
 * AK-47M (yuvarlatılmış ahşap el kundağı, silindirik namlu/gaz borusu, ExtrudeShape kavisli şarjör,
 * dokulu koyu taktik eldivenler), 9mm Tabanca, AWP-M Keskin Nişancı ve Taktik Bıçak modellerini içerir.
 */
export class WeaponView {
  private readonly root: TransformNode;
  private readonly weaponGroups = new Map<WeaponId, TransformNode>();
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

  // Daha doğal taktik CS nişan açısı ve sağ alt kadraj dengesi
  private readonly baseX = 0.2;
  private readonly baseY = -0.2;
  private readonly baseZ = 0.44;
  private readonly baseYaw = -0.055;
  private readonly baseRoll = -0.025;

  constructor(scene: Scene, camera: Camera) {
    this.root = new TransformNode('viewmodel-root', scene);
    this.root.parent = camera;
    this.root.position.set(this.baseX, this.baseY, this.baseZ);

    // PBR Malzemeler
    const gunMetal = this.createPbr('vm-gun-metal', scene, new Color3(0.24, 0.25, 0.28), 0.88, 0.26);
    const darkSteel = this.createPbr('vm-dark-steel', scene, new Color3(0.13, 0.14, 0.16), 0.84, 0.34);
    const brightBlade = this.createPbr('vm-blade-steel', scene, new Color3(0.72, 0.75, 0.79), 0.94, 0.16);
    const awpOlive = this.createPbr('vm-awp-olive', scene, new Color3(0.24, 0.3, 0.21), 0.08, 0.68);
    const scopeLens = this.createPbr('vm-scope-lens', scene, new Color3(0.08, 0.22, 0.34), 0.3, 0.12);
    const akWood = this.createTexturedWoodPbr('vm-ak-wood', scene);
    const gloveMat = this.createTacticalGlovePbr('vm-glove', scene);
    const glovePad = this.createPbr('vm-glove-pad', scene, new Color3(0.08, 0.09, 0.1), 0.22, 0.48);
    const sleeveMat = this.createPbr('vm-sleeve', scene, new Color3(0.21, 0.24, 0.19), 0.02, 0.86);
    const skinMat = this.createPbr('vm-skin', scene, new Color3(0.72, 0.54, 0.41), 0.0, 0.76);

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
    this.muzzleLight = new PointLight('vm-muzzle-light', new Vector3(0, 0.015, 0.74), scene);
    this.muzzleLight.parent = this.root;
    this.muzzleLight.diffuse = new Color3(1.0, 0.8, 0.42);
    this.muzzleLight.specular = new Color3(1.0, 0.86, 0.55);
    this.muzzleLight.range = 7.5;
    this.muzzleLight.intensity = 0;

    this.buildRifleModel(
      scene,
      gunMetal,
      darkSteel,
      brightBlade,
      akWood,
      gloveMat,
      glovePad,
      sleeveMat,
      skinMat,
    );
    this.buildPistolModel(scene, gunMetal, darkSteel, gloveMat, glovePad, sleeveMat, skinMat);
    this.buildSniperModel(
      scene,
      gunMetal,
      darkSteel,
      awpOlive,
      scopeLens,
      gloveMat,
      glovePad,
      sleeveMat,
      skinMat,
    );
    this.buildKnifeModel(scene, brightBlade, darkSteel, gloveMat, glovePad, sleeveMat, skinMat);
    this.setActiveWeapon('rifle_ak');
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
      slashRotX = arc * 0.45;
      slashRotY = -arc * 0.85;
      slashRotZ = arc * 0.65;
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
      this.baseYaw + slashRotY,
      this.baseRoll + reloadTiltZ + slashRotZ,
    );
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.muzzleLight.dispose();
    for (const mesh of this.meshes) {
      mesh.dispose();
    }
    this.meshes.length = 0;

    for (const flash of this.muzzleFlashes.values()) {
      flash.dispose();
    }
    this.muzzleFlashes.clear();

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

  private buildRifleModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    chromeSteel: PBRMaterial,
    akWood: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    skinMat: PBRMaterial,
  ): void {
    const group = new TransformNode('vm-rifle-ak', scene);
    group.parent = this.root;
    this.weaponGroups.set('rifle_ak', group);

    // 1) Ana çelik gövde (stamped receiver), yuvarlatılmış üst kapak ve sürgü taşıyıcı
    this.addBox('ak-receiver', scene, group, { w: 0.052, h: 0.056, d: 0.325 }, 0, -0.002, -0.01, darkSteel);
    const dustCover = this.addBarrel('ak-dustcover-round', scene, group, 0.05, 0.285, 0, 0.028, -0.02, gunMetal, 14);
    dustCover.scaling.set(1.02, 1.0, 0.88);
    // Üst kapak kaburga çizgileri
    for (const rz of [-0.095, -0.035, 0.025]) {
      const rib = this.addBarrel(`ak-rib-${rz}`, scene, group, 0.0515, 0.009, 0, 0.029, rz, darkSteel, 12);
      rib.scaling.set(1.02, 1.0, 0.88);
    }
    // Parlak çelik sürgü + yuvarlatılmış kurma kolu + emniyet mandalı
    this.addBox('ak-bolt-carrier', scene, group, { w: 0.013, h: 0.018, d: 0.11 }, 0.025, 0.02, 0.06, chromeSteel);
    const charging = this.addCapsule('ak-charging', scene, group, 0.0065, 0.036, 0.038, 0.019, 0.09, chromeSteel);
    charging.rotation.z = Math.PI / 2;
    this.addBox('ak-selector', scene, group, { w: 0.007, h: 0.014, d: 0.075 }, 0.029, 0.002, -0.03, gunMetal);

    // Arka tanjant gez bloğu
    this.addBox('ak-rearsight-base', scene, group, { w: 0.038, h: 0.028, d: 0.062 }, 0, 0.042, 0.145, darkSteel);
    this.addBox('ak-rearsight-leaf', scene, group, { w: 0.02, h: 0.009, d: 0.052 }, 0, 0.059, 0.145, gunMetal);

    // 2) Yuvarlatılmış dokulu sıcak ahşap el kundağı (alt + üst) ve çelik yüksükler
    const handguardLow = this.addCapsule('ak-handguard-low', scene, group, 0.028, 0.225, 0, -0.006, 0.272, akWood);
    handguardLow.rotation.x = Math.PI / 2;
    handguardLow.scaling.set(0.96, 1.0, 0.84);
    const handguardTop = this.addCapsule('ak-handguard-top', scene, group, 0.021, 0.18, 0, 0.03, 0.265, akWood);
    handguardTop.rotation.x = Math.PI / 2;
    const ferrule = this.addBarrel('ak-ferrule', scene, group, 0.046, 0.018, 0, 0.01, 0.382, darkSteel, 12);
    ferrule.scaling.set(0.95, 1.0, 1.15);

    // 3) Silindirik namlu, gaz borusu, eğimli gaz bloğu, temizleme çubuğu, eğimli namlu freni ve korumalı arpacık
    this.addBarrel('ak-barrel', scene, group, 0.022, 0.34, 0, 0.006, 0.51, darkSteel, 14);
    this.addBarrel('ak-gastube', scene, group, 0.019, 0.125, 0, 0.034, 0.4, gunMetal, 12);
    const gasBlock = this.addBox('ak-gasblock', scene, group, { w: 0.024, h: 0.05, d: 0.026 }, 0, 0.02, 0.46, darkSteel);
    gasBlock.rotation.x = 0.22;
    this.addBarrel('ak-cleaning-rod', scene, group, 0.0065, 0.27, 0, -0.014, 0.49, gunMetal, 8);
    const slantBrake = this.addBarrel('ak-muzzlebrake', scene, group, 0.027, 0.052, 0, 0.006, 0.695, gunMetal, 14);
    slantBrake.rotation.z = 0.16;

    // Korumalı ön arpacık (front sight hood + post)
    this.addBox('ak-fs-base', scene, group, { w: 0.019, h: 0.05, d: 0.02 }, 0, 0.034, 0.635, darkSteel);
    const sightRingL = this.addCapsule('ak-fs-wing-l', scene, group, 0.0032, 0.034, -0.011, 0.066, 0.635, darkSteel);
    sightRingL.rotation.z = -0.1;
    const sightRingR = this.addCapsule('ak-fs-wing-r', scene, group, 0.0032, 0.034, 0.011, 0.066, 0.635, darkSteel);
    sightRingR.rotation.z = 0.1;
    this.addBox('ak-fs-post', scene, group, { w: 0.0036, h: 0.024, d: 0.0045 }, 0, 0.062, 0.635, darkSteel);

    // 4) ExtrudeShape ile kavisli gerçek AK-47 muz şarjörü (daha akıcı 6 noktalı yay)
    const magProfile: Vector3[] = [
      new Vector3(-0.015, -0.029, 0),
      new Vector3(0.015, -0.029, 0),
      new Vector3(0.017, 0, 0),
      new Vector3(0.015, 0.029, 0),
      new Vector3(-0.015, 0.029, 0),
      new Vector3(-0.017, 0, 0),
      new Vector3(-0.015, -0.029, 0),
    ];
    const magPath: Vector3[] = [
      new Vector3(0, -0.02, 0.082),
      new Vector3(0, -0.065, 0.088),
      new Vector3(0, -0.112, 0.101),
      new Vector3(0, -0.158, 0.122),
      new Vector3(0, -0.202, 0.152),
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
    curvedMag.parent = group;
    curvedMag.material = darkSteel;
    curvedMag.isPickable = false;
    curvedMag.checkCollisions = false;
    this.meshes.push(curvedMag);

    // 5) Yuvarlatılmış ahşap dipçik + metal dipçik tabanı + ergonomik yuvarlatılmış kabza + tetik korkuluğu
    const stock = this.addCapsule('ak-stock', scene, group, 0.036, 0.27, 0, -0.024, -0.275, akWood);
    stock.rotation.x = Math.PI / 2 + 0.07;
    stock.scaling.set(0.68, 1.0, 1.18);
    this.addBox('ak-buttplate', scene, group, { w: 0.044, h: 0.084, d: 0.016 }, 0, -0.032, -0.402, darkSteel);

    const grip = this.addCapsule('ak-grip', scene, group, 0.02, 0.115, 0, -0.082, -0.095, akWood);
    grip.rotation.x = -0.28;
    grip.scaling.set(0.84, 1.0, 1.18);
    this.addBox('ak-triggerguard', scene, group, { w: 0.016, h: 0.007, d: 0.064 }, 0, -0.055, -0.035, darkSteel);

    // 6) Yuvarlatılmış, dokulu koyu taktik eldivenli sol el (avuç, eklem koruma pedi, kıvrık parmaklar, bilek, kol)
    const leftPalm = this.addSphere('ak-l-palm', scene, group, 0.088, -0.022, -0.034, 0.268, gloveMat);
    leftPalm.scaling.set(0.82, 0.64, 1.08);
    leftPalm.rotation.set(0.1, 0.16, -0.22);

    const leftKnuckle = this.addCapsule('ak-l-knuckle', scene, group, 0.014, 0.068, -0.045, -0.022, 0.275, glovePad);
    leftKnuckle.rotation.set(Math.PI / 2 + 0.08, 0.16, -0.42);
    leftKnuckle.scaling.set(1.0, 1.0, 0.72);

    const leftThumb = this.addCapsule('ak-l-thumb', scene, group, 0.013, 0.062, -0.035, 0.018, 0.272, gloveMat);
    leftThumb.rotation.set(Math.PI / 2 - 0.22, 0.34, 0.12);

    // El kundağını saran 4 yuvarlatılmış parmak
    for (let f = 0; f < 4; f += 1) {
      const finger = this.addCapsule(
        `ak-l-finger-${f}`,
        scene,
        group,
        0.0098,
        0.052,
        0.014,
        -0.026 + (f === 0 ? 0.003 : 0),
        0.236 + f * 0.021,
        gloveMat,
      );
      finger.rotation.set(0.08, 0.05, Math.PI / 2 + 0.32);
    }

    const leftWrist = this.addTaperedLimb(
      'ak-l-wrist',
      scene,
      group,
      0.064,
      0.056,
      0.082,
      -0.066,
      -0.078,
      0.184,
      skinMat,
    );
    leftWrist.rotation.set(Math.PI / 2 + 0.3, 0.4, -0.18);

    const leftCuff = this.addTaperedLimb(
      'ak-l-cuff',
      scene,
      group,
      0.076,
      0.068,
      0.048,
      -0.094,
      -0.104,
      0.138,
      glovePad,
    );
    leftCuff.rotation.set(Math.PI / 2 + 0.32, 0.42, -0.18);

    const leftForearm = this.addTaperedLimb(
      'ak-l-forearm',
      scene,
      group,
      0.096,
      0.076,
      0.27,
      -0.168,
      -0.172,
      0.022,
      sleeveMat,
    );
    leftForearm.rotation.set(Math.PI / 2 + 0.34, 0.46, -0.18);

    // 7) Yuvarlatılmış koyu taktik eldivenli sağ el (kabza tutuşu + tetik parmağı + bilek)
    const rightHand = this.addSphere('ak-r-hand', scene, group, 0.08, 0.008, -0.086, -0.094, gloveMat);
    rightHand.scaling.set(0.76, 0.92, 0.96);
    rightHand.rotation.x = -0.24;

    const rightKnuckle = this.addCapsule('ak-r-knuckle', scene, group, 0.014, 0.058, 0.017, -0.078, -0.066, glovePad);
    rightKnuckle.rotation.x = -0.24;

    const triggerFinger = this.addCapsule('ak-r-trigger', scene, group, 0.0085, 0.05, 0.02, -0.05, -0.052, gloveMat);
    triggerFinger.rotation.set(Math.PI / 2, -0.22, 0);

    const rightForearm = this.addTaperedLimb(
      'ak-r-forearm',
      scene,
      group,
      0.088,
      0.068,
      0.22,
      0.048,
      -0.155,
      -0.215,
      sleeveMat,
    );
    rightForearm.rotation.set(Math.PI / 2 + 0.32, -0.22, 0.14);

    // Çok katmanlı parıltılı namlu alevi
    this.muzzleFlashes.set('rifle_ak', this.createMuzzleFlash(scene, group, 0, 0.006, 0.74, 0.22));
  }

  private buildPistolModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    skinMat: PBRMaterial,
  ): void {
    const group = new TransformNode('vm-pistol-9mm', scene);
    group.parent = this.root;
    this.weaponGroups.set('pistol_9mm', group);

    // Metalik sürgü, alt gövde, namlu ucu ve nişangah
    this.addBox('pistol-slide', scene, group, { w: 0.044, h: 0.046, d: 0.24 }, 0, 0.026, 0.05, gunMetal);
    this.addBox('pistol-frame', scene, group, { w: 0.04, h: 0.028, d: 0.21 }, 0, -0.01, 0.035, darkSteel);
    this.addBarrel('pistol-barrel', scene, group, 0.018, 0.04, 0, 0.022, 0.18, darkSteel);
    this.addBox('pistol-sight', scene, group, { w: 0.012, h: 0.014, d: 0.012 }, 0, 0.054, 0.155, darkSteel);
    const grip = this.addCapsule('pistol-grip', scene, group, 0.022, 0.115, 0, -0.072, -0.045, darkSteel);
    grip.rotation.x = -0.22;
    grip.scaling.set(0.85, 1, 1.2);

    // Yuvarlatılmış taktik eldivenli çift el destek tutuşu
    const hand = this.addSphere('pistol-hand', scene, group, 0.09, -0.006, -0.074, -0.045, gloveMat);
    hand.scaling.set(0.88, 0.92, 0.95);
    hand.rotation.x = -0.2;
    const knuckle = this.addCapsule('pistol-knuckle', scene, group, 0.014, 0.064, -0.006, -0.064, -0.008, glovePad);
    knuckle.rotation.z = Math.PI / 2;
    const wrist = this.addTaperedLimb('pistol-wrist', scene, group, 0.066, 0.058, 0.085, -0.028, -0.112, -0.118, skinMat);
    wrist.rotation.set(Math.PI / 2 + 0.28, 0.15, 0);
    const forearm = this.addTaperedLimb('pistol-forearm', scene, group, 0.092, 0.074, 0.24, -0.058, -0.182, -0.238, sleeveMat);
    forearm.rotation.set(Math.PI / 2 + 0.32, 0.18, 0);

    this.muzzleFlashes.set('pistol_9mm', this.createMuzzleFlash(scene, group, 0, 0.022, 0.22, 0.15));
  }

  private buildSniperModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    awpOlive: PBRMaterial,
    scopeLens: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    skinMat: PBRMaterial,
  ): void {
    const group = new TransformNode('vm-sniper-awp', scene);
    group.parent = this.root;
    this.weaponGroups.set('sniper_awp', group);

    // Zeytin yeşili taktik AWP şasisi, dipçik ve el kundağı
    this.addBox('awp-chassis', scene, group, { w: 0.068, h: 0.072, d: 0.44 }, 0, -0.008, 0.08, awpOlive);
    this.addBox('awp-stock', scene, group, { w: 0.056, h: 0.105, d: 0.26 }, 0, -0.024, -0.25, awpOlive);
    this.addBox('awp-cheek', scene, group, { w: 0.058, h: 0.024, d: 0.12 }, 0, 0.036, -0.22, darkSteel);
    this.addBox('awp-receiver', scene, group, { w: 0.054, h: 0.048, d: 0.26 }, 0, 0.034, 0.04, darkSteel);
    // Kurma kolu (bolt handle)
    this.addBox('awp-bolt-arm', scene, group, { w: 0.042, h: 0.014, d: 0.014 }, 0.042, 0.036, -0.02, gunMetal);
    this.addSphere('awp-bolt-knob', scene, group, 0.024, 0.062, 0.032, -0.02, darkSteel);

    // Uzun ağır namlu + büyük namlu freni + 5'lik kompakt şarjör
    this.addBarrel('awp-barrel', scene, group, 0.028, 0.48, 0, 0.028, 0.5, darkSteel, 14);
    this.addBox('awp-muzzle-brake', scene, group, { w: 0.042, h: 0.036, d: 0.075 }, 0, 0.028, 0.76, gunMetal);
    this.addBox('awp-mag', scene, group, { w: 0.042, h: 0.085, d: 0.082 }, 0, -0.072, 0.08, darkSteel);

    // Üst teleskopik dürbün (montaj halkaları + gövde + ön/arka mercek çanı)
    this.addBox('awp-ring-1', scene, group, { w: 0.036, h: 0.032, d: 0.02 }, 0, 0.068, -0.02, darkSteel);
    this.addBox('awp-ring-2', scene, group, { w: 0.036, h: 0.032, d: 0.02 }, 0, 0.068, 0.13, darkSteel);
    this.addBarrel('awp-scope-tube', scene, group, 0.036, 0.28, 0, 0.092, 0.06, darkSteel, 14);
    this.addBarrel('awp-scope-front', scene, group, 0.052, 0.08, 0, 0.092, 0.22, darkSteel, 14);
    this.addBarrel('awp-scope-rear', scene, group, 0.044, 0.05, 0, 0.092, -0.09, darkSteel, 14);
    this.addBarrel('awp-scope-lens', scene, group, 0.038, 0.01, 0, 0.092, -0.114, scopeLens, 14);

    // Yuvarlatılmış eldivenli sol el ve kol
    const leftHand = this.addSphere('awp-left-hand', scene, group, 0.092, -0.022, -0.04, 0.24, gloveMat);
    leftHand.scaling.set(0.88, 0.72, 1.04);
    leftHand.rotation.set(0.12, 0.18, -0.2);
    const leftCuff = this.addTaperedLimb('awp-left-cuff', scene, group, 0.076, 0.068, 0.045, -0.098, -0.115, 0.115, glovePad);
    leftCuff.rotation.set(Math.PI / 2 + 0.32, 0.42, -0.2);
    const leftWrist = this.addTaperedLimb('awp-left-wrist', scene, group, 0.068, 0.06, 0.09, -0.075, -0.092, 0.15, skinMat);
    leftWrist.rotation.set(Math.PI / 2 + 0.32, 0.4, -0.2);
    const leftForearm = this.addTaperedLimb('awp-left-forearm', scene, group, 0.096, 0.078, 0.28, -0.165, -0.18, 0.01, sleeveMat);
    leftForearm.rotation.set(Math.PI / 2 + 0.35, 0.44, -0.2);

    this.muzzleFlashes.set('sniper_awp', this.createMuzzleFlash(scene, group, 0, 0.028, 0.82, 0.28));
  }

  private buildKnifeModel(
    scene: Scene,
    brightBlade: PBRMaterial,
    darkSteel: PBRMaterial,
    gloveMat: PBRMaterial,
    glovePad: PBRMaterial,
    sleeveMat: PBRMaterial,
    skinMat: PBRMaterial,
  ): void {
    const group = new TransformNode('vm-knife-tactical', scene);
    group.parent = this.root;
    group.position.set(-0.02, 0.02, -0.04);
    group.rotation.set(0.14, -0.35, 0.22);
    this.weaponGroups.set('knife_tactical', group);

    // Kabza, balçak (guard) ve parlak çelik taktik bıçak namlusu
    const handle = this.addCapsule('knife-handle', scene, group, 0.017, 0.125, 0, -0.02, 0.02, darkSteel);
    handle.rotation.x = Math.PI / 2;
    this.addBox('knife-guard', scene, group, { w: 0.048, h: 0.052, d: 0.014 }, 0, -0.012, 0.086, darkSteel);
    this.addBox('knife-blade-main', scene, group, { w: 0.008, h: 0.036, d: 0.17 }, 0, -0.004, 0.175, brightBlade);
    const tip = this.addBox('knife-blade-tip', scene, group, { w: 0.007, h: 0.026, d: 0.065 }, 0, 0.003, 0.28, brightBlade);
    tip.rotation.x = -0.22;

    // Yuvarlatılmış taktik eldivenli sağ el ve önkol
    const hand = this.addSphere('knife-hand', scene, group, 0.084, 0.004, -0.032, 0.01, gloveMat);
    hand.scaling.set(0.84, 0.88, 1.05);
    hand.rotation.set(0.18, 0.1, 0);
    const knuckle = this.addCapsule('knife-knuckle', scene, group, 0.013, 0.056, 0.024, -0.02, 0.022, glovePad);
    knuckle.rotation.x = Math.PI / 2;
    const wrist = this.addTaperedLimb('knife-wrist', scene, group, 0.064, 0.056, 0.085, 0.02, -0.07, -0.07, skinMat);
    wrist.rotation.set(Math.PI / 2 + 0.28, -0.1, 0);
    const forearm = this.addTaperedLimb('knife-forearm', scene, group, 0.092, 0.074, 0.25, 0.055, -0.14, -0.2, sleeveMat);
    forearm.rotation.set(Math.PI / 2 + 0.32, -0.14, 0);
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

    // 1) Kameraya dönük yıldız parıltısı diski
    const frontDisc = MeshBuilder.CreatePlane('flash-front', { size: size * 1.35 }, scene);
    frontDisc.parent = flashRoot;
    frontDisc.material = this.flashMaterial;

    // 2) Yatay ve dikey ileri uzanan alev kanatları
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

    // 3) Namlu çıkışındaki beyaz-sarı parlak çekirdek
    const core = MeshBuilder.CreateSphere('flash-core', { diameter: size * 0.36, segments: 6 }, scene);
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

  private addSphere(
    name: string,
    scene: Scene,
    parent: TransformNode,
    diameter: number,
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
  ): Mesh {
    const mesh = MeshBuilder.CreateSphere(name, { diameter, segments: 10 }, scene);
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
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoColor = color;
    mat.metallic = metallic;
    mat.roughness = roughness;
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
    ctx.fillStyle = '#24272c';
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
    mat.albedoColor = new Color3(0.88, 0.9, 0.94);
    mat.metallic = 0.08;
    mat.roughness = 0.76;
    mat.environmentIntensity = 0.6;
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

    // 6 kollu alev yıldızı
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

    // Sıcak radyal parıltı halesi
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

  private createTexturedWoodPbr(name: string, scene: Scene): PBRMaterial {
    const diff = new Texture('./assets/textures/weathered_planks/diff.jpg', scene, false, true);
    const norm = new Texture('./assets/textures/weathered_planks/nor_gl.jpg', scene, false, true);
    diff.uScale = 1.5;
    diff.vScale = 1.5;
    norm.uScale = 1.5;
    norm.vScale = 1.5;
    this.textures.push(diff, norm);

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(2.45, 1.44, 0.7); // Klasik sıcak kızıl-kahve AK lamine ahşabı
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.65;
    mat.metallic = 0.0;
    mat.roughness = 0.6;
    mat.environmentIntensity = 0.65;
    this.pbrMaterials.push(mat);
    return mat;
  }

  private hideAllMuzzleFlashes(): void {
    for (const flash of this.muzzleFlashes.values()) {
      flash.setEnabled(false);
    }
  }
}
