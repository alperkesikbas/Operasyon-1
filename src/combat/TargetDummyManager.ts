import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { HitZone } from '../data/weapons';

export interface TargetDummyMetadata {
  dummyId: string;
  hitZone: HitZone;
}

export interface TargetHitOutcome {
  dummyId: string;
  hitZone: HitZone;
  damage: number;
  remainingHp: number;
  eliminated: boolean;
}

interface DummyInstance {
  id: string;
  root: TransformNode;
  hitboxes: Mesh[];
  visuals: Mesh[];
  hp: number;
  maxHp: number;
  respawnTimer: number;
  flashTimer: number;
  bodyMaterial: PBRMaterial;
  headMaterial: PBRMaterial;
}

const DEFAULT_DUMMY_HP = 100;
const RESPAWN_DELAY_SECONDS = 3.0;

/**
 * Oyuncunun başlangıç görüş alanı ve orta avluda 3 farklı mesafede sabit test hedef mankenleri.
 * Her mankende KAFA, GÖVDE ve BACAK çarpışma/vuruş bölgeleri (hitbox ölçüleri sabit) ayrıdır;
 * görsel model mevcut hitbox'larla hizalı, silindirik gövde/kafa ve ince ayaklı temiz yapıdadır.
 */
export class TargetDummyManager {
  private readonly dummies = new Map<string, DummyInstance>();
  private readonly sharedLegMaterial: PBRMaterial;
  private readonly sharedBootMaterial: PBRMaterial;
  private readonly sharedVestTrimMaterial: PBRMaterial;
  private readonly sharedHelmetMaterial: PBRMaterial;
  private readonly baseMaterial: PBRMaterial;
  private disposed = false;

  constructor(scene: Scene) {
    this.sharedLegMaterial = this.createPbr(
      'dummy-legs-mat',
      scene,
      new Color3(0.22, 0.25, 0.21),
      0.08,
      0.78,
    );
    this.sharedBootMaterial = this.createPbr(
      'dummy-boots-mat',
      scene,
      new Color3(0.12, 0.12, 0.13),
      0.18,
      0.62,
    );
    this.sharedVestTrimMaterial = this.createPbr(
      'dummy-vest-trim-mat',
      scene,
      new Color3(0.18, 0.2, 0.17),
      0.1,
      0.76,
    );
    this.sharedHelmetMaterial = this.createPbr(
      'dummy-helmet-mat',
      scene,
      new Color3(0.25, 0.29, 0.22),
      0.14,
      0.66,
    );
    this.baseMaterial = this.createPbr(
      'dummy-base-mat',
      scene,
      new Color3(0.26, 0.26, 0.27),
      0.52,
      0.48,
    );

    // 3 farklı mesafede (yakın ~9.5m, orta ~17.5m, uzak ~27.5m) açık görüş hattında hedef mankenleri
    this.createDummy(scene, 'dummy-near', 0.85, 0, -1.0);
    this.createDummy(scene, 'dummy-mid', -1.2, 0, 7.0);
    this.createDummy(scene, 'dummy-far', 0.25, 0, 17.2);
  }

  public applyDamage(dummyId: string, hitZone: HitZone, damage: number): TargetHitOutcome | null {
    const dummy = this.dummies.get(dummyId);
    if (!dummy || dummy.hp <= 0) {
      return null;
    }

    dummy.hp = Math.max(0, dummy.hp - damage);
    const eliminated = dummy.hp === 0;

    if (eliminated) {
      dummy.respawnTimer = RESPAWN_DELAY_SECONDS;
      this.setDummyActive(dummy, false);
    } else {
      dummy.flashTimer = 0.12;
      dummy.bodyMaterial.emissiveColor.set(0.55, 0.1, 0.07);
      dummy.headMaterial.emissiveColor.set(0.68, 0.12, 0.08);
    }

    return {
      dummyId,
      hitZone,
      damage,
      remainingHp: dummy.hp,
      eliminated,
    };
  }

  public update(deltaSeconds: number): void {
    if (this.disposed) {
      return;
    }

    for (const dummy of this.dummies.values()) {
      if (dummy.flashTimer > 0) {
        dummy.flashTimer -= deltaSeconds;
        if (dummy.flashTimer <= 0) {
          dummy.bodyMaterial.emissiveColor.set(0, 0, 0);
          dummy.headMaterial.emissiveColor.set(0, 0, 0);
        }
      }

      if (dummy.hp <= 0 && dummy.respawnTimer > 0) {
        dummy.respawnTimer -= deltaSeconds;
        if (dummy.respawnTimer <= 0) {
          dummy.hp = dummy.maxHp;
          dummy.respawnTimer = 0;
          dummy.bodyMaterial.emissiveColor.set(0, 0, 0);
          dummy.headMaterial.emissiveColor.set(0, 0, 0);
          this.setDummyActive(dummy, true);
        }
      }
    }
  }

  public getDummyCount(): number {
    return this.dummies.size;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    for (const dummy of this.dummies.values()) {
      for (const hitbox of dummy.hitboxes) {
        hitbox.dispose();
      }
      for (const visual of dummy.visuals) {
        visual.dispose();
      }
      dummy.bodyMaterial.dispose();
      dummy.headMaterial.dispose();
      dummy.root.dispose();
    }
    this.dummies.clear();
    this.sharedLegMaterial.dispose();
    this.sharedBootMaterial.dispose();
    this.sharedVestTrimMaterial.dispose();
    this.sharedHelmetMaterial.dispose();
    this.baseMaterial.dispose();
  }

  private createDummy(scene: Scene, id: string, x: number, y: number, z: number): void {
    const root = new TransformNode(id, scene);
    root.position.set(x, y, z);

    const headMaterial = this.createPbr(
      `${id}-head-mat`,
      scene,
      new Color3(0.82, 0.68, 0.54),
      0.0,
      0.74,
    );
    const bodyMaterial = this.createPbr(
      `${id}-body-mat`,
      scene,
      new Color3(0.32, 0.39, 0.28),
      0.06,
      0.78,
    );

    const hitboxes: Mesh[] = [];
    const visuals: Mesh[] = [];

    // ------------------------------------------------------------------
    // 1) Sabit ölçülü görünmez hitbox kutuları (ölçüler ve pozisyonlar korunur)
    // ------------------------------------------------------------------
    const leftLegHitbox = this.createHitboxPart(
      `${id}-leg-l`,
      scene,
      root,
      { width: 0.2, height: 0.78, depth: 0.22 },
      -0.14,
      0.47,
      0,
      { dummyId: id, hitZone: 'legs' },
    );
    const rightLegHitbox = this.createHitboxPart(
      `${id}-leg-r`,
      scene,
      root,
      { width: 0.2, height: 0.78, depth: 0.22 },
      0.14,
      0.47,
      0,
      { dummyId: id, hitZone: 'legs' },
    );
    const torsoHitbox = this.createHitboxPart(
      `${id}-body`,
      scene,
      root,
      { width: 0.54, height: 0.66, depth: 0.28 },
      0,
      1.19,
      0,
      { dummyId: id, hitZone: 'body' },
    );
    const headHitbox = this.createHitboxPart(
      `${id}-head`,
      scene,
      root,
      { width: 0.28, height: 0.3, depth: 0.28 },
      0,
      1.68,
      0,
      { dummyId: id, hitZone: 'head' },
    );
    hitboxes.push(leftLegHitbox, rightLegHitbox, torsoHitbox, headHitbox);

    // ------------------------------------------------------------------
    // 2) Hitbox'larla hizalı, silindirik gövde/kafa ve ince ayaklı temiz görsel model
    // ------------------------------------------------------------------
    // Çelik taban diski
    const base = MeshBuilder.CreateCylinder(
      `${id}-base`,
      { diameterBottom: 0.74, diameterTop: 0.68, height: 0.06, tessellation: 18 },
      scene,
    );
    this.attachVisual(base, root, 0, 0.03, 0, this.baseMaterial, visuals);

    // İnce silindirik bacaklar, diz halkaları ve taktik botlar (legs hitbox hizalı: x=±0.14, y=0.47, h=0.78)
    for (const [sideTag, lx] of [
      ['l', -0.14],
      ['r', 0.14],
    ] as const) {
      const leg = MeshBuilder.CreateCylinder(
        `${id}-vis-leg-${sideTag}`,
        { diameterTop: 0.135, diameterBottom: 0.095, height: 0.72, tessellation: 14 },
        scene,
      );
      this.attachVisual(leg, root, lx, 0.47, 0, this.sharedLegMaterial, visuals);

      const knee = MeshBuilder.CreateCylinder(
        `${id}-vis-knee-${sideTag}`,
        { diameter: 0.125, height: 0.075, tessellation: 12 },
        scene,
      );
      this.attachVisual(knee, root, lx, 0.48, 0, this.sharedVestTrimMaterial, visuals);

      const boot = MeshBuilder.CreateCylinder(
        `${id}-vis-boot-${sideTag}`,
        { diameterTop: 0.11, diameterBottom: 0.125, height: 0.14, tessellation: 12 },
        scene,
      );
      boot.scaling.set(0.95, 1, 1.35);
      this.attachVisual(boot, root, lx, 0.13, -0.02, this.sharedBootMaterial, visuals);
    }

    // İnce bel / kalça bağlantısı
    const pelvis = MeshBuilder.CreateCylinder(
      `${id}-vis-pelvis`,
      { diameterTop: 0.36, diameterBottom: 0.34, height: 0.14, tessellation: 14 },
      scene,
    );
    pelvis.scaling.set(1.0, 1.0, 0.64);
    this.attachVisual(pelvis, root, 0, 0.87, 0, this.sharedVestTrimMaterial, visuals);

    // Silindirik gövde + taktik yelek + yuvarlatılmış omuzlar (body hitbox hizalı: y=1.19, w=0.54, h=0.66, d=0.28)
    const torso = MeshBuilder.CreateCylinder(
      `${id}-vis-torso`,
      { diameterTop: 0.46, diameterBottom: 0.37, height: 0.58, tessellation: 16 },
      scene,
    );
    torso.scaling.set(1.0, 1.0, 0.6);
    this.attachVisual(torso, root, 0, 1.19, 0, bodyMaterial, visuals);

    // Omuz köprüsü (silindirik kapsül)
    const shoulders = MeshBuilder.CreateCapsule(
      `${id}-vis-shoulders`,
      { radius: 0.088, height: 0.52, tessellation: 12 },
      scene,
    );
    shoulders.rotation.z = Math.PI / 2;
    this.attachVisual(shoulders, root, 0, 1.43, 0, bodyMaterial, visuals);

    // Göğüs zırh plakası (ön ve arka, gövde silüetini belirginleştirir)
    const chestPlate = MeshBuilder.CreateCylinder(
      `${id}-vis-vest`,
      { diameterTop: 0.38, diameterBottom: 0.34, height: 0.36, tessellation: 14 },
      scene,
    );
    chestPlate.scaling.set(1.02, 1.0, 0.72);
    this.attachVisual(chestPlate, root, 0, 1.23, 0, this.sharedVestTrimMaterial, visuals);

    // Boyun silindiri
    const neck = MeshBuilder.CreateCylinder(
      `${id}-vis-neck`,
      { diameter: 0.115, height: 0.11, tessellation: 12 },
      scene,
    );
    this.attachVisual(neck, root, 0, 1.53, 0, headMaterial, visuals);

    // Silindirik / yuvarlatılmış kafa + taktik miğfer (head hitbox hizalı: y=1.68, w=0.28, h=0.30, d=0.28)
    const head = MeshBuilder.CreateCapsule(
      `${id}-vis-head`,
      { radius: 0.115, height: 0.27, tessellation: 16 },
      scene,
    );
    this.attachVisual(head, root, 0, 1.675, 0, headMaterial, visuals);

    const helmet = MeshBuilder.CreateSphere(
      `${id}-vis-helmet`,
      { diameter: 0.258, segments: 12, slice: 0.56 },
      scene,
    );
    this.attachVisual(helmet, root, 0, 1.71, 0, this.sharedHelmetMaterial, visuals);

    const helmetRim = MeshBuilder.CreateCylinder(
      `${id}-vis-helmet-rim`,
      { diameter: 0.256, height: 0.032, tessellation: 14 },
      scene,
    );
    this.attachVisual(helmetRim, root, 0, 1.715, 0, this.sharedVestTrimMaterial, visuals);

    this.dummies.set(id, {
      id,
      root,
      hitboxes,
      visuals,
      hp: DEFAULT_DUMMY_HP,
      maxHp: DEFAULT_DUMMY_HP,
      respawnTimer: 0,
      flashTimer: 0,
      bodyMaterial,
      headMaterial,
    });
  }

  private createHitboxPart(
    name: string,
    scene: Scene,
    parent: TransformNode,
    size: { width: number; height: number; depth: number },
    x: number,
    y: number,
    z: number,
    metadata: TargetDummyMetadata,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(name, size, scene);
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.metadata = metadata;
    mesh.isPickable = true;
    mesh.checkCollisions = true;
    // Görünmez hitbox: isVisible=true kalır (raycast çalışır), visibility=0 ile çizilmez
    mesh.visibility = 0;
    return mesh;
  }

  private attachVisual(
    mesh: Mesh,
    parent: TransformNode,
    x: number,
    y: number,
    z: number,
    material: PBRMaterial,
    list: Mesh[],
  ): void {
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
    list.push(mesh);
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
    mat.environmentIntensity = 0.65;
    return mat;
  }

  private setDummyActive(dummy: DummyInstance, active: boolean): void {
    for (const hitbox of dummy.hitboxes) {
      hitbox.isVisible = active;
      hitbox.isPickable = active;
      hitbox.checkCollisions = active;
    }
    for (const visual of dummy.visuals) {
      visual.isVisible = active;
    }
  }
}

export function extractTargetDummyMetadata(metadata: unknown): TargetDummyMetadata | null {
  if (typeof metadata !== 'object' || metadata === null) {
    return null;
  }
  const candidate = metadata as Partial<TargetDummyMetadata>;
  if (
    typeof candidate.dummyId === 'string' &&
    (candidate.hitZone === 'head' ||
      candidate.hitZone === 'body' ||
      candidate.hitZone === 'legs')
  ) {
    return { dummyId: candidate.dummyId, hitZone: candidate.hitZone };
  }
  return null;
}
