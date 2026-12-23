import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';

interface PooledMark {
  mesh: Mesh;
  remainingSeconds: number;
}

const POOL_SIZE = 28;
const MARK_LIFETIME_SECONDS = 8.0;

/**
 * Duvar ve siperlerde küçük mermi deliği izi (decal) + kısa toz/kıvılcım efekti
 * için nesne havuzu (Object Pool).
 */
export class ImpactPool {
  private readonly marks: PooledMark[] = [];
  private readonly sparkMesh: Mesh;
  private readonly dustMesh: Mesh;
  private readonly markMaterial: StandardMaterial;
  private readonly sparkMaterial: StandardMaterial;
  private readonly dustMaterial: StandardMaterial;
  private readonly offsetVec = new Vector3();
  private readonly dustVelocity = new Vector3();

  private cursor = 0;
  private sparkTimer = 0;
  private dustTimer = 0;
  private disposed = false;

  constructor(scene: Scene) {
    this.markMaterial = new StandardMaterial('mat-bullet-mark', scene);
    this.markMaterial.diffuseColor = new Color3(0.06, 0.05, 0.04);
    this.markMaterial.specularColor = Color3.Black();

    this.sparkMaterial = new StandardMaterial('mat-bullet-spark', scene);
    this.sparkMaterial.emissiveColor = new Color3(1.0, 0.85, 0.35);
    this.sparkMaterial.disableLighting = true;

    this.dustMaterial = new StandardMaterial('mat-bullet-dust', scene);
    this.dustMaterial.diffuseColor = new Color3(0.84, 0.74, 0.58);
    this.dustMaterial.specularColor = Color3.Black();
    this.dustMaterial.alpha = 0.55;

    for (let i = 0; i < POOL_SIZE; i += 1) {
      const mesh = MeshBuilder.CreateCylinder(
        `bullet-mark-${i}`,
        { diameter: 0.08, height: 0.014, tessellation: 8 },
        scene,
      );
      mesh.material = this.markMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.isVisible = false;
      this.marks.push({ mesh, remainingSeconds: 0 });
    }

    this.sparkMesh = MeshBuilder.CreateBox(
      'bullet-spark',
      { width: 0.13, height: 0.13, depth: 0.13 },
      scene,
    );
    this.sparkMesh.material = this.sparkMaterial;
    this.sparkMesh.isPickable = false;
    this.sparkMesh.checkCollisions = false;
    this.sparkMesh.isVisible = false;

    this.dustMesh = MeshBuilder.CreateSphere(
      'bullet-dust',
      { diameter: 0.24, segments: 6 },
      scene,
    );
    this.dustMesh.material = this.dustMaterial;
    this.dustMesh.isPickable = false;
    this.dustMesh.checkCollisions = false;
    this.dustMesh.isVisible = false;
  }

  public spawnImpact(point: Vector3, normal: Vector3): void {
    if (this.disposed) {
      return;
    }

    const slot = this.marks[this.cursor];
    this.cursor = (this.cursor + 1) % POOL_SIZE;
    if (!slot) {
      return;
    }

    this.offsetVec.copyFrom(normal).scaleInPlace(0.01);
    slot.mesh.position.copyFrom(point).addInPlace(this.offsetVec);
    slot.mesh.lookAt(slot.mesh.position.add(normal));
    slot.mesh.rotation.x += Math.PI / 2;
    slot.mesh.isVisible = true;
    slot.remainingSeconds = MARK_LIFETIME_SECONDS;

    // Kısa parlak kıvılcım
    this.sparkMesh.position.copyFrom(slot.mesh.position);
    this.sparkMesh.rotation.z = Math.random() * Math.PI;
    this.sparkMesh.isVisible = true;
    this.sparkTimer = 0.065;

    // Hafif toz bulutu
    this.dustMesh.position.copyFrom(slot.mesh.position);
    this.dustMesh.scaling.set(0.6, 0.6, 0.6);
    this.dustMesh.isVisible = true;
    this.dustVelocity.copyFrom(normal).scaleInPlace(0.9);
    this.dustVelocity.y += 0.6;
    this.dustTimer = 0.26;
  }

  public update(deltaSeconds: number): void {
    if (this.disposed) {
      return;
    }

    if (this.sparkTimer > 0) {
      this.sparkTimer -= deltaSeconds;
      if (this.sparkTimer <= 0) {
        this.sparkMesh.isVisible = false;
      }
    }

    if (this.dustTimer > 0) {
      this.dustTimer -= deltaSeconds;
      if (this.dustTimer <= 0) {
        this.dustMesh.isVisible = false;
      } else {
        this.dustMesh.position.addInPlaceFromFloats(
          this.dustVelocity.x * deltaSeconds,
          this.dustVelocity.y * deltaSeconds,
          this.dustVelocity.z * deltaSeconds,
        );
        const s = 0.6 + (0.26 - this.dustTimer) * 4.5;
        this.dustMesh.scaling.set(s, s, s);
      }
    }

    for (const slot of this.marks) {
      if (slot.remainingSeconds > 0) {
        slot.remainingSeconds -= deltaSeconds;
        if (slot.remainingSeconds <= 0) {
          slot.mesh.isVisible = false;
        }
      }
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    for (const slot of this.marks) {
      slot.mesh.dispose();
    }
    this.marks.length = 0;
    this.sparkMesh.dispose();
    this.dustMesh.dispose();
    this.markMaterial.dispose();
    this.sparkMaterial.dispose();
    this.dustMaterial.dispose();
  }
}
