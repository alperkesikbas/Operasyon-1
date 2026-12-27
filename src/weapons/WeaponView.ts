import { Camera } from '@babylonjs/core/Cameras/camera';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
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
 * Detaylı PBR birinci şahıs silah görünümü (Viewmodel) ve taktik eldivenli eller.
 * AK-47M (silindirik namlu/gaz borusu, ExtrudeShape kavisli şarjör, ahşap PBR el kundağı),
 * 9mm Tabanca, AWP-M Keskin Nişancı ve Taktik Bıçak modellerini içerir.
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

  private activeWeapon: WeaponId = 'rifle_ak';
  private bobTimer = 0;
  private kickOffsetZ = 0;
  private kickPitchX = 0;
  private equipDip = 0;
  private slashProgress = 0;
  private muzzleFlashTimer = 0;
  private disposed = false;

  // Yatay mobil ve masaüstünde sağ altı CS tarzı doğal dolduran tutuş konumu
  private readonly baseX = 0.21;
  private readonly baseY = -0.21;
  private readonly baseZ = 0.45;

  constructor(scene: Scene, camera: Camera) {
    this.root = new TransformNode('viewmodel-root', scene);
    this.root.parent = camera;
    this.root.position.set(this.baseX, this.baseY, this.baseZ);

    // PBR Malzemeler
    const gunMetal = this.createPbr('vm-gun-metal', scene, new Color3(0.26, 0.27, 0.3), 0.88, 0.28);
    const darkSteel = this.createPbr('vm-dark-steel', scene, new Color3(0.14, 0.15, 0.17), 0.84, 0.34);
    const brightBlade = this.createPbr('vm-blade-steel', scene, new Color3(0.72, 0.75, 0.79), 0.94, 0.16);
    const awpOlive = this.createPbr('vm-awp-olive', scene, new Color3(0.24, 0.3, 0.21), 0.08, 0.68);
    const scopeLens = this.createPbr('vm-scope-lens', scene, new Color3(0.08, 0.22, 0.34), 0.3, 0.12);
    const akWood = this.createTexturedWoodPbr('vm-ak-wood', scene);
    const gloveMat = this.createPbr('vm-glove', scene, new Color3(0.15, 0.16, 0.18), 0.05, 0.82);
    const glovePad = this.createPbr('vm-glove-pad', scene, new Color3(0.09, 0.1, 0.11), 0.12, 0.62);
    const sleeveMat = this.createPbr('vm-sleeve', scene, new Color3(0.26, 0.29, 0.22), 0.0, 0.88);
    const skinMat = this.createPbr('vm-skin', scene, new Color3(0.76, 0.57, 0.43), 0.0, 0.76);

    this.flashMaterial = new StandardMaterial('vm-muzzle-flash-mat', scene);
    this.flashMaterial.emissiveColor = new Color3(1.0, 0.82, 0.32);
    this.flashMaterial.diffuseColor = new Color3(1.0, 0.92, 0.6);
    this.flashMaterial.disableLighting = true;

    // Ateş anında çevreyi ve silahı anlık aydınlatan namlu ışığı
    this.muzzleLight = new PointLight('vm-muzzle-light', new Vector3(0, 0.02, 0.68), scene);
    this.muzzleLight.parent = this.root;
    this.muzzleLight.diffuse = new Color3(1.0, 0.78, 0.36);
    this.muzzleLight.range = 6.5;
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
    this.buildPistolModel(scene, gunMetal, darkSteel, gloveMat, sleeveMat, skinMat);
    this.buildSniperModel(scene, gunMetal, darkSteel, awpOlive, scopeLens, gloveMat, sleeveMat, skinMat);
    this.buildKnifeModel(scene, brightBlade, darkSteel, gloveMat, sleeveMat, skinMat);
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
    this.muzzleFlashTimer = isSniper ? 0.065 : 0.048;
    this.muzzleLight.intensity = isSniper ? 6.0 : isRifle ? 4.2 : 2.6;

    const flashNode = this.muzzleFlashes.get(this.activeWeapon);
    if (flashNode) {
      flashNode.setEnabled(true);
      flashNode.rotation.z = Math.random() * Math.PI * 2;
      const scale = (isSniper ? 1.2 : 0.85) + Math.random() * 0.4;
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

    // 4. Namlu alevi ve anlık ışık sönümü
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.hideAllMuzzleFlashes();
        this.muzzleLight.intensity = 0;
      }
    }

    this.root.position.set(
      this.baseX + xOffset + bobX + slashX,
      this.baseY - bobY - reloadDropY - this.equipDip * 0.18 + slashY,
      this.baseZ - this.kickOffsetZ + slashZ,
    );
    this.root.rotation.set(
      -this.kickPitchX + this.equipDip * 0.28 + slashRotX,
      -0.04 + slashRotY,
      reloadTiltZ + slashRotZ,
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

    // 1) Ana çelik gövde (stamped receiver), nervürlü üst kapak ve sürgü taşıyıcı
    this.addBox('ak-receiver', scene, group, { w: 0.056, h: 0.062, d: 0.33 }, 0, 0, -0.01, darkSteel);
    this.addBarrel('ak-dustcover-round', scene, group, 0.05, 0.28, 0, 0.032, -0.02, gunMetal);
    // Üst kapak kaburga çizgileri
    for (const rz of [-0.09, -0.03, 0.03]) {
      this.addBox(`ak-rib-${rz}`, scene, group, { w: 0.052, h: 0.006, d: 0.012 }, 0, 0.054, rz, darkSteel);
    }
    // Parlak çelik sürgü + kurma kolu + emniyet mandalı
    this.addBox('ak-bolt-carrier', scene, group, { w: 0.014, h: 0.02, d: 0.11 }, 0.026, 0.022, 0.06, chromeSteel);
    this.addBox('ak-charging', scene, group, { w: 0.032, h: 0.012, d: 0.014 }, 0.042, 0.02, 0.09, chromeSteel);
    this.addBox('ak-selector', scene, group, { w: 0.008, h: 0.016, d: 0.075 }, 0.031, 0.002, -0.03, gunMetal);

    // Arka tanjant gez bloğu
    this.addBox('ak-rearsight-base', scene, group, { w: 0.04, h: 0.03, d: 0.062 }, 0, 0.044, 0.145, darkSteel);
    this.addBox('ak-rearsight-leaf', scene, group, { w: 0.022, h: 0.01, d: 0.052 }, 0, 0.062, 0.145, gunMetal);

    // 2) Dokulu sıcak ahşap el kundağı (alt + üst) ve çelik yüksükler
    this.addBox('ak-handguard-low', scene, group, { w: 0.054, h: 0.042, d: 0.21 }, 0, -0.008, 0.275, akWood);
    this.addBarrel('ak-handguard-top', scene, group, 0.042, 0.17, 0, 0.032, 0.265, akWood);
    this.addBox('ak-ferrule', scene, group, { w: 0.044, h: 0.048, d: 0.018 }, 0, 0.01, 0.382, darkSteel);

    // 3) Silindirik namlu, gaz borusu, gaz bloğu, temizleme çubuğu, eğimli namlu freni ve korumalı arpacık
    this.addBarrel('ak-barrel', scene, group, 0.022, 0.34, 0, 0.006, 0.51, darkSteel);
    this.addBarrel('ak-gastube', scene, group, 0.019, 0.12, 0, 0.034, 0.4, gunMetal);
    this.addBox('ak-gasblock', scene, group, { w: 0.026, h: 0.052, d: 0.028 }, 0, 0.02, 0.46, darkSteel);
    this.addBarrel('ak-cleaning-rod', scene, group, 0.007, 0.27, 0, -0.014, 0.49, gunMetal);
    const slantBrake = this.addBarrel('ak-muzzlebrake', scene, group, 0.027, 0.052, 0, 0.006, 0.695, gunMetal);
    slantBrake.rotation.z = 0.14;
    // Korumalı ön arpacık (front sight hood + post)
    this.addBox('ak-fs-base', scene, group, { w: 0.02, h: 0.052, d: 0.022 }, 0, 0.034, 0.635, darkSteel);
    this.addBox('ak-fs-wing-l', scene, group, { w: 0.005, h: 0.032, d: 0.012 }, -0.012, 0.068, 0.635, darkSteel);
    this.addBox('ak-fs-wing-r', scene, group, { w: 0.005, h: 0.032, d: 0.012 }, 0.012, 0.068, 0.635, darkSteel);
    this.addBox('ak-fs-post', scene, group, { w: 0.004, h: 0.026, d: 0.005 }, 0, 0.064, 0.635, darkSteel);

    // 4) ExtrudeShape ile kavisli gerçek AK-47 muz şarjörü
    const magProfile: Vector3[] = [
      new Vector3(-0.016, -0.03, 0),
      new Vector3(0.016, -0.03, 0),
      new Vector3(0.016, 0.03, 0),
      new Vector3(-0.016, 0.03, 0),
      new Vector3(-0.016, -0.03, 0),
    ];
    const magPath: Vector3[] = [
      new Vector3(0, -0.022, 0.085),
      new Vector3(0, -0.085, 0.095),
      new Vector3(0, -0.148, 0.118),
      new Vector3(0, -0.205, 0.155),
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

    // 5) Ahşap dipçik + metal dipçik tabanı + ergonomik kabza + tetik korkuluğu
    const stock = this.addBox('ak-stock', scene, group, { w: 0.046, h: 0.088, d: 0.25 }, 0, -0.026, -0.28, akWood);
    stock.rotation.x = 0.06;
    this.addBox('ak-buttplate', scene, group, { w: 0.048, h: 0.092, d: 0.016 }, 0, -0.033, -0.405, darkSteel);
    const grip = this.addBox('ak-grip', scene, group, { w: 0.034, h: 0.11, d: 0.048 }, 0, -0.084, -0.095, akWood);
    grip.rotation.x = -0.28;
    this.addBox('ak-triggerguard', scene, group, { w: 0.018, h: 0.008, d: 0.065 }, 0, -0.056, -0.035, darkSteel);

    // 6) Detaylı koyu taktik eldivenli sol el (parmaklar, eklem koruma, bilek, önkol)
    const leftPalm = this.addBox('ak-l-palm', scene, group, { w: 0.072, h: 0.056, d: 0.088 }, -0.02, -0.036, 0.265, gloveMat);
    leftPalm.rotation.set(0.1, 0.16, -0.22);
    const leftKnuckle = this.addBox('ak-l-knuckle', scene, group, { w: 0.068, h: 0.018, d: 0.046 }, -0.046, -0.024, 0.275, glovePad);
    leftKnuckle.rotation.set(0.1, 0.16, -0.45);
    const leftThumb = this.addBox('ak-l-thumb', scene, group, { w: 0.024, h: 0.022, d: 0.056 }, -0.036, 0.018, 0.27, gloveMat);
    leftThumb.rotation.set(-0.18, 0.32, 0.12);
    // El kundağını kavrayan 3 parmak silindiri
    for (let f = 0; f < 3; f += 1) {
      const finger = this.addBox(
        `ak-l-finger-${f}`,
        scene,
        group,
        { w: 0.042, h: 0.018, d: 0.02 },
        0.012,
        -0.028,
        0.245 + f * 0.024,
        gloveMat,
      );
      finger.rotation.z = 0.28;
    }
    const leftWrist = this.addBox('ak-l-wrist', scene, group, { w: 0.062, h: 0.054, d: 0.075 }, -0.068, -0.082, 0.18, skinMat);
    leftWrist.rotation.set(0.3, 0.4, -0.18);
    const leftCuff = this.addBox('ak-l-cuff', scene, group, { w: 0.076, h: 0.068, d: 0.042 }, -0.095, -0.108, 0.135, glovePad);
    leftCuff.rotation.set(0.32, 0.42, -0.18);
    const leftForearm = this.addBox('ak-l-forearm', scene, group, { w: 0.084, h: 0.078, d: 0.26 }, -0.165, -0.175, 0.02, sleeveMat);
    leftForearm.rotation.set(0.34, 0.46, -0.18);

    // 7) Taktik eldivenli sağ el (kabza tutuşu + tetik parmağı)
    const rightHand = this.addBox('ak-r-hand', scene, group, { w: 0.056, h: 0.072, d: 0.074 }, 0.008, -0.09, -0.095, gloveMat);
    rightHand.rotation.x = -0.24;
    this.addBox('ak-r-knuckle', scene, group, { w: 0.058, h: 0.022, d: 0.032 }, 0.016, -0.078, -0.068, glovePad);
    const triggerFinger = this.addBox('ak-r-trigger', scene, group, { w: 0.014, h: 0.014, d: 0.046 }, 0.02, -0.05, -0.052, gloveMat);
    triggerFinger.rotation.y = -0.2;

    // Çok katmanlı yıldız namlu alevi
    this.muzzleFlashes.set('rifle_ak', this.createMuzzleFlash(scene, group, 0, 0.006, 0.76, 0.17));
  }

  private buildPistolModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    gloveMat: PBRMaterial,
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
    const grip = this.addBox('pistol-grip', scene, group, { w: 0.038, h: 0.115, d: 0.056 }, 0, -0.072, -0.045, darkSteel);
    grip.rotation.x = -0.22;

    // Eldivenli çift el destek tutuşu
    const hand = this.addBox('pistol-hand', scene, group, { w: 0.078, h: 0.082, d: 0.082 }, -0.006, -0.075, -0.045, gloveMat);
    hand.rotation.x = -0.2;
    const wrist = this.addBox('pistol-wrist', scene, group, { w: 0.068, h: 0.06, d: 0.08 }, -0.03, -0.115, -0.12, skinMat);
    wrist.rotation.set(0.28, 0.15, 0);
    const forearm = this.addBox('pistol-forearm', scene, group, { w: 0.086, h: 0.08, d: 0.24 }, -0.06, -0.185, -0.24, sleeveMat);
    forearm.rotation.set(0.32, 0.18, 0);

    this.muzzleFlashes.set('pistol_9mm', this.createMuzzleFlash(scene, group, 0, 0.022, 0.23, 0.12));
  }

  private buildSniperModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    awpOlive: PBRMaterial,
    scopeLens: PBRMaterial,
    gloveMat: PBRMaterial,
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
    this.addBox('awp-bolt-knob', scene, group, { w: 0.022, h: 0.022, d: 0.022 }, 0.062, 0.032, -0.02, darkSteel);

    // Uzun ağır namlu + büyük namlu freni + 5'lik kompakt şarjör
    this.addBarrel('awp-barrel', scene, group, 0.028, 0.48, 0, 0.028, 0.5, darkSteel);
    this.addBox('awp-muzzle-brake', scene, group, { w: 0.042, h: 0.036, d: 0.075 }, 0, 0.028, 0.76, gunMetal);
    this.addBox('awp-mag', scene, group, { w: 0.042, h: 0.085, d: 0.082 }, 0, -0.072, 0.08, darkSteel);

    // Üst teleskopik dürbün (montaj halkaları + gövde + ön/arka mercek çanı)
    this.addBox('awp-ring-1', scene, group, { w: 0.036, h: 0.032, d: 0.02 }, 0, 0.068, -0.02, darkSteel);
    this.addBox('awp-ring-2', scene, group, { w: 0.036, h: 0.032, d: 0.02 }, 0, 0.068, 0.13, darkSteel);
    this.addBarrel('awp-scope-tube', scene, group, 0.036, 0.28, 0, 0.092, 0.06, darkSteel);
    this.addBarrel('awp-scope-front', scene, group, 0.052, 0.08, 0, 0.092, 0.22, darkSteel);
    this.addBarrel('awp-scope-rear', scene, group, 0.044, 0.05, 0, 0.092, -0.09, darkSteel);
    this.addBarrel('awp-scope-lens', scene, group, 0.038, 0.01, 0, 0.092, -0.114, scopeLens);

    // Eldivenli eller
    const leftHand = this.addBox('awp-left-hand', scene, group, { w: 0.082, h: 0.068, d: 0.095 }, -0.022, -0.04, 0.24, gloveMat);
    leftHand.rotation.set(0.12, 0.18, -0.2);
    const leftWrist = this.addBox('awp-left-wrist', scene, group, { w: 0.066, h: 0.058, d: 0.09 }, -0.075, -0.092, 0.15, skinMat);
    leftWrist.rotation.set(0.32, 0.4, -0.2);
    const leftForearm = this.addBox('awp-left-forearm', scene, group, { w: 0.088, h: 0.082, d: 0.28 }, -0.165, -0.18, 0.01, sleeveMat);
    leftForearm.rotation.set(0.35, 0.44, -0.2);

    this.muzzleFlashes.set('sniper_awp', this.createMuzzleFlash(scene, group, 0, 0.028, 0.83, 0.22));
  }

  private buildKnifeModel(
    scene: Scene,
    brightBlade: PBRMaterial,
    darkSteel: PBRMaterial,
    gloveMat: PBRMaterial,
    sleeveMat: PBRMaterial,
    skinMat: PBRMaterial,
  ): void {
    const group = new TransformNode('vm-knife-tactical', scene);
    group.parent = this.root;
    group.position.set(-0.02, 0.02, -0.04);
    group.rotation.set(0.14, -0.35, 0.22);
    this.weaponGroups.set('knife_tactical', group);

    // Kabza, balçak (guard) ve parlak çelik taktik bıçak namlusu
    this.addBox('knife-handle', scene, group, { w: 0.028, h: 0.034, d: 0.12 }, 0, -0.02, 0.02, darkSteel);
    this.addBox('knife-guard', scene, group, { w: 0.048, h: 0.052, d: 0.014 }, 0, -0.012, 0.086, darkSteel);
    this.addBox('knife-blade-main', scene, group, { w: 0.008, h: 0.036, d: 0.17 }, 0, -0.004, 0.175, brightBlade);
    const tip = this.addBox('knife-blade-tip', scene, group, { w: 0.007, h: 0.026, d: 0.065 }, 0, 0.003, 0.28, brightBlade);
    tip.rotation.x = -0.22;

    // Eldivenli sağ el ve önkol
    const hand = this.addBox('knife-hand', scene, group, { w: 0.068, h: 0.072, d: 0.09 }, 0.004, -0.032, 0.01, gloveMat);
    hand.rotation.set(0.18, 0.1, 0);
    const wrist = this.addBox('knife-wrist', scene, group, { w: 0.062, h: 0.058, d: 0.085 }, 0.02, -0.07, -0.07, skinMat);
    wrist.rotation.set(0.28, -0.1, 0);
    const forearm = this.addBox('knife-forearm', scene, group, { w: 0.084, h: 0.078, d: 0.25 }, 0.055, -0.14, -0.2, sleeveMat);
    forearm.rotation.set(0.32, -0.14, 0);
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

    const hBar = MeshBuilder.CreateBox(
      'flash-h',
      { width: size * 1.4, height: size * 0.34, depth: size * 0.45 },
      scene,
    );
    const vBar = MeshBuilder.CreateBox(
      'flash-v',
      { width: size * 0.34, height: size * 1.4, depth: size * 0.45 },
      scene,
    );
    for (const bar of [hBar, vBar]) {
      bar.parent = flashRoot;
      bar.material = this.flashMaterial;
      bar.isPickable = false;
      bar.checkCollisions = false;
      this.meshes.push(bar);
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
  ): Mesh {
    const mesh = MeshBuilder.CreateCylinder(
      name,
      { diameter, height: length, tessellation: 10 },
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
    this.pbrMaterials.push(mat);
    return mat;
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
    mat.albedoColor = new Color3(2.5, 1.48, 0.72); // Klasik sıcak kızıl-kahve AK lamine ahşabı
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.65;
    mat.metallic = 0.0;
    mat.roughness = 0.62;
    this.pbrMaterials.push(mat);
    return mat;
  }

  private hideAllMuzzleFlashes(): void {
    for (const flash of this.muzzleFlashes.values()) {
      flash.setEnabled(false);
    }
  }
}
