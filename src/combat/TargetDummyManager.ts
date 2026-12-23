import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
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
  parts: Mesh[];
  hp: number;
  maxHp: number;
  respawnTimer: number;
  flashTimer: number;
  bodyMaterial: StandardMaterial;
  headMaterial: StandardMaterial;
}

const DEFAULT_DUMMY_HP = 100;
const RESPAWN_DELAY_SECONDS = 3.0;

/**
 * Oyuncunun başlangıç görüş alanı ve orta avluda 3 farklı mesafede sabit test hedef mankenleri.
 * Her mankende KAFA, GÖVDE ve BACAK çarpışma/vuruş bölgeleri ayrıdır; canı 0 olunca 3 saniye sonra yenilenir.
 */
export class TargetDummyManager {
  private readonly dummies = new Map<string, DummyInstance>();
  private readonly sharedLegMaterial: StandardMaterial;
  private readonly baseMaterial: StandardMaterial;
  private disposed = false;

  constructor(scene: Scene) {
    this.sharedLegMaterial = new StandardMaterial('dummy-legs-mat', scene);
    this.sharedLegMaterial.diffuseColor = new Color3(0.24, 0.27, 0.22);
    this.sharedLegMaterial.specularColor = new Color3(0.06, 0.06, 0.06);

    this.baseMaterial = new StandardMaterial('dummy-base-mat', scene);
    this.baseMaterial.diffuseColor = new Color3(0.32, 0.3, 0.28);
    this.baseMaterial.specularColor = new Color3(0.05, 0.05, 0.05);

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
      dummy.bodyMaterial.emissiveColor.set(0.45, 0.08, 0.06);
      dummy.headMaterial.emissiveColor.set(0.55, 0.1, 0.08);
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
      for (const part of dummy.parts) {
        part.dispose();
      }
      dummy.bodyMaterial.dispose();
      dummy.headMaterial.dispose();
      dummy.root.dispose();
    }
    this.dummies.clear();
    this.sharedLegMaterial.dispose();
    this.baseMaterial.dispose();
  }

  private createDummy(scene: Scene, id: string, x: number, y: number, z: number): void {
    const root = new TransformNode(id, scene);
    root.position.set(x, y, z);

    const headMaterial = new StandardMaterial(`${id}-head-mat`, scene);
    headMaterial.diffuseColor = new Color3(0.84, 0.72, 0.56);
    headMaterial.specularColor = new Color3(0.08, 0.08, 0.08);

    const bodyMaterial = new StandardMaterial(`${id}-body-mat`, scene);
    bodyMaterial.diffuseColor = new Color3(0.32, 0.38, 0.28);
    bodyMaterial.specularColor = new Color3(0.08, 0.08, 0.08);

    const parts: Mesh[] = [];

    // Taban plakası (pickable değil, görsel destek)
    const base = MeshBuilder.CreateCylinder(
      `${id}-base`,
      { diameter: 0.75, height: 0.08, tessellation: 12 },
      scene,
    );
    base.parent = root;
    base.position.set(0, 0.04, 0);
    base.material = this.baseMaterial;
    base.isPickable = false;
    base.checkCollisions = false;
    parts.push(base);

    // BACAKLAR (ayrı hitbox: legs)
    const leftLeg = this.createHitboxPart(
      `${id}-leg-l`,
      scene,
      root,
      { width: 0.2, height: 0.78, depth: 0.22 },
      -0.14,
      0.47,
      0,
      this.sharedLegMaterial,
      { dummyId: id, hitZone: 'legs' },
    );
    const rightLeg = this.createHitboxPart(
      `${id}-leg-r`,
      scene,
      root,
      { width: 0.2, height: 0.78, depth: 0.22 },
      0.14,
      0.47,
      0,
      this.sharedLegMaterial,
      { dummyId: id, hitZone: 'legs' },
    );
    parts.push(leftLeg, rightLeg);

    // GÖVDE (ayrı hitbox: body)
    const torso = this.createHitboxPart(
      `${id}-body`,
      scene,
      root,
      { width: 0.54, height: 0.66, depth: 0.28 },
      0,
      1.19,
      0,
      bodyMaterial,
      { dummyId: id, hitZone: 'body' },
    );
    parts.push(torso);

    // KAFA (ayrı hitbox: head)
    const head = this.createHitboxPart(
      `${id}-head`,
      scene,
      root,
      { width: 0.28, height: 0.3, depth: 0.28 },
      0,
      1.68,
      0,
      headMaterial,
      { dummyId: id, hitZone: 'head' },
    );
    parts.push(head);

    this.dummies.set(id, {
      id,
      root,
      parts,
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
    material: StandardMaterial,
    metadata: TargetDummyMetadata,
  ): Mesh {
    const mesh = MeshBuilder.CreateBox(name, size, scene);
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.metadata = metadata;
    mesh.isPickable = true;
    mesh.checkCollisions = true;
    return mesh;
  }

  private setDummyActive(dummy: DummyInstance, active: boolean): void {
    for (const part of dummy.parts) {
      part.isVisible = active;
      if (part.metadata) {
        part.isPickable = active;
        part.checkCollisions = active;
      }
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
