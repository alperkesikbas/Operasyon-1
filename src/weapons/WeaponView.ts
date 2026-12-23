import { Camera } from '@babylonjs/core/Cameras/camera';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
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
  viewportAspect?: number;
}

/**
 * Detaylı PBR birinci şahıs silah görünümü (Viewmodel) ve taktik eldivenli el/önkol.
 * Metal parçalarda yüksek metallic / düşük roughness, ahşap ve eldivenlerde mat PBR yüzeyler kullanılır.
 * Ateş anında kısa namlu alevi + anlık nokta ışığı (PointLight) patlar.
 */
export class WeaponView {
  private readonly root: TransformNode;
  private readonly weaponGroups = new Map<WeaponId, TransformNode>();
  private readonly muzzleFlashes = new Map<WeaponId, TransformNode>();
  private readonly muzzleLight: PointLight;
  private readonly meshes: Mesh[] = [];
  private readonly pbrMaterials: PBRMaterial[] = [];
  private readonly flashMaterial: StandardMaterial;

  private activeWeapon: WeaponId = 'rifle_ak';
  private bobTimer = 0;
  private kickOffsetZ = 0;
  private kickPitchX = 0;
  private equipDip = 0;
  private muzzleFlashTimer = 0;
  private disposed = false;

  // Yatay mobil ve masaüstünde sağ altı tok dolduran temel tutuş konumu
  private readonly baseX = 0.23;
  private readonly baseY = -0.22;
  private readonly baseZ = 0.48;

  constructor(scene: Scene, camera: Camera) {
    this.root = new TransformNode('viewmodel-root', scene);
    this.root.parent = camera;
    this.root.position.set(this.baseX, this.baseY, this.baseZ);

    // PBR Malzemeler
    const gunMetal = this.createPbr('vm-gun-metal', scene, new Color3(0.24, 0.25, 0.28), 0.86, 0.3);
    const darkSteel = this.createPbr('vm-dark-steel', scene, new Color3(0.13, 0.14, 0.16), 0.8, 0.38);
    const akWood = this.createPbr('vm-ak-wood', scene, new Color3(0.5, 0.28, 0.13), 0.02, 0.72);
    const gloveMat = this.createPbr('vm-glove', scene, new Color3(0.12, 0.13, 0.15), 0.04, 0.84);
    const sleeveMat = this.createPbr('vm-sleeve', scene, new Color3(0.24, 0.27, 0.21), 0.0, 0.9);
    const skinMat = this.createPbr('vm-skin', scene, new Color3(0.76, 0.58, 0.44), 0.0, 0.78);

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

    this.buildRifleModel(scene, gunMetal, darkSteel, akWood, gloveMat, sleeveMat, skinMat);
    this.buildPistolModel(scene, gunMetal, darkSteel, gloveMat, sleeveMat, skinMat);
    this.setActiveWeapon('rifle_ak');
  }

  public setActiveWeapon(id: WeaponId): void {
    this.activeWeapon = id;
    for (const [key, node] of this.weaponGroups.entries()) {
      node.setEnabled(key === id);
    }
    this.equipDip = 1;
    this.muzzleFlashTimer = 0;
    this.muzzleLight.intensity = 0;
    this.hideAllMuzzleFlashes();
  }

  public triggerFireVisual(): void {
    const isRifle = this.activeWeapon === 'rifle_ak';
    this.kickOffsetZ = isRifle ? 0.068 : 0.048;
    this.kickPitchX = isRifle ? 0.115 : 0.088;
    this.muzzleFlashTimer = 0.048;
    this.muzzleLight.intensity = isRifle ? 4.2 : 2.6;

    const flashNode = this.muzzleFlashes.get(this.activeWeapon);
    if (flashNode) {
      flashNode.setEnabled(true);
      flashNode.rotation.z = Math.random() * Math.PI * 2;
      const scale = 0.85 + Math.random() * 0.4;
      flashNode.scaling.set(scale, scale, scale);
    }
  }

  public update(params: WeaponViewUpdate): void {
    if (this.disposed) {
      return;
    }

    const dt = params.deltaSeconds;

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

    // 2. Ateş geri tepmesi ve çekme animasyonu sönümlemesi
    this.kickOffsetZ = Math.max(0, this.kickOffsetZ - dt * 0.55);
    this.kickPitchX = Math.max(0, this.kickPitchX - dt * 0.98);
    this.equipDip = Math.max(0, this.equipDip - dt * 5.0);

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
      this.baseX + xOffset + bobX,
      this.baseY - bobY - reloadDropY - this.equipDip * 0.18,
      this.baseZ - this.kickOffsetZ,
    );
    this.root.rotation.set(
      -this.kickPitchX + this.equipDip * 0.28,
      -0.04,
      reloadTiltZ,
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
    this.flashMaterial.dispose();
  }

  private buildRifleModel(
    scene: Scene,
    gunMetal: PBRMaterial,
    darkSteel: PBRMaterial,
    akWood: PBRMaterial,
    gloveMat: PBRMaterial,
    sleeveMat: PBRMaterial,
    skinMat: PBRMaterial,
  ): void {
    const group = new TransformNode('vm-rifle-ak', scene);
    group.parent = this.root;
    this.weaponGroups.set('rifle_ak', group);

    // Metalik ana gövde (receiver) ve üst kapak (dust cover)
    this.addBox('ak-receiver', scene, group, { w: 0.068, h: 0.072, d: 0.35 }, 0, 0, 0, gunMetal);
    this.addBox('ak-dustcover', scene, group, { w: 0.056, h: 0.026, d: 0.29 }, 0, 0.044, -0.01, darkSteel);
    // Kurma kolu (charging handle) ve arka gez (rear sight)
    this.addBox('ak-charging', scene, group, { w: 0.028, h: 0.014, d: 0.018 }, 0.045, 0.018, 0.08, gunMetal);
    this.addBox('ak-rearsight', scene, group, { w: 0.032, h: 0.022, d: 0.042 }, 0, 0.056, 0.12, darkSteel);

    // Ahşap alt ve üst el kundağı (handguard)
    this.addBox('ak-handguard-low', scene, group, { w: 0.062, h: 0.046, d: 0.22 }, 0, -0.008, 0.27, akWood);
    this.addBox('ak-handguard-top', scene, group, { w: 0.048, h: 0.028, d: 0.16 }, 0, 0.028, 0.25, akWood);

    // Silindirik namlu, gaz borusu, alev gizleyen ve ön arpacık (front sight)
    this.addBarrel('ak-barrel', scene, group, 0.024, 0.32, 0, 0.008, 0.48, darkSteel);
    this.addBarrel('ak-gastube', scene, group, 0.018, 0.18, 0, 0.036, 0.34, gunMetal);
    this.addBarrel('ak-muzzlebrake', scene, group, 0.032, 0.055, 0, 0.008, 0.65, gunMetal);
    this.addBox('ak-frontsight-base', scene, group, { w: 0.022, h: 0.046, d: 0.024 }, 0, 0.036, 0.59, darkSteel);
    this.addBox('ak-frontsight-post', scene, group, { w: 0.007, h: 0.026, d: 0.008 }, 0, 0.062, 0.59, darkSteel);

    // Kavisli çift parçalı şarjör
    const magUpper = this.addBox('ak-mag-up', scene, group, { w: 0.04, h: 0.11, d: 0.072 }, 0, -0.078, 0.09, darkSteel);
    magUpper.rotation.x = 0.16;
    const magLower = this.addBox('ak-mag-low', scene, group, { w: 0.038, h: 0.1, d: 0.068 }, 0, -0.155, 0.12, darkSteel);
    magLower.rotation.x = 0.36;

    // Ahşap dipçik ve kabza
    this.addBox('ak-stock', scene, group, { w: 0.054, h: 0.098, d: 0.24 }, 0, -0.024, -0.27, akWood);
    const grip = this.addBox('ak-grip', scene, group, { w: 0.038, h: 0.115, d: 0.052 }, 0, -0.088, -0.09, akWood);
    grip.rotation.x = -0.26;

    // Eldivenli sol el ve önkol (el kundağını alttan/sol yandan doğal kavrar)
    const leftHand = this.addBox('ak-left-hand', scene, group, { w: 0.082, h: 0.068, d: 0.095 }, -0.024, -0.032, 0.25, gloveMat);
    leftHand.rotation.set(0.12, 0.18, -0.22);
    const leftWrist = this.addBox('ak-left-wrist', scene, group, { w: 0.066, h: 0.058, d: 0.09 }, -0.075, -0.085, 0.17, skinMat);
    leftWrist.rotation.set(0.32, 0.42, -0.2);
    const leftForearm = this.addBox('ak-left-forearm', scene, group, { w: 0.088, h: 0.082, d: 0.28 }, -0.165, -0.175, 0.03, sleeveMat);
    leftForearm.rotation.set(0.35, 0.46, -0.2);

    // Eldivenli sağ el (kabza tutuşu)
    const rightHand = this.addBox('ak-right-hand', scene, group, { w: 0.062, h: 0.078, d: 0.078 }, 0.008, -0.095, -0.095, gloveMat);
    rightHand.rotation.x = -0.22;

    // Çok katmanlı yıldız namlu alevi
    this.muzzleFlashes.set('rifle_ak', this.createMuzzleFlash(scene, group, 0, 0.008, 0.72, 0.17));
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

  private hideAllMuzzleFlashes(): void {
    for (const flash of this.muzzleFlashes.values()) {
      flash.setEnabled(false);
    }
  }
}
