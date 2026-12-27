import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Axis, Space } from '@babylonjs/core/Maths/math.axis';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { EffectDensityId } from '../settings/settingsStore';

interface PooledMark {
  mesh: Mesh;
  remainingSeconds: number;
}

interface PooledParticle {
  mesh: Mesh;
  velocity: Vector3;
  remainingSeconds: number;
  lifetimeSeconds: number;
  startScale: number;
  endScale: number;
}

interface PooledDebris extends PooledParticle {
  spinX: number;
  spinY: number;
  spinZ: number;
}

interface PooledTracer {
  mesh: Mesh;
  remainingSeconds: number;
  lifetimeSeconds: number;
}

interface PooledShell {
  mesh: Mesh;
  velocity: Vector3;
  remainingSeconds: number;
  lifetimeSeconds: number;
  spinX: number;
  spinY: number;
  spinZ: number;
}

const MARK_POOL_SIZE = 36;
const MARK_LIFETIME_SECONDS = 10.0;
const MARK_FADE_SECONDS = 2.8;

const SPARK_POOL_SIZE = 28;
const SPARKS_PER_IMPACT = 6;
const SPARK_GRAVITY = -11.5;

const DUST_POOL_SIZE = 20;
const DUST_PER_IMPACT = 4;

const DEBRIS_POOL_SIZE = 30;
const DEBRIS_PER_IMPACT = 5;
const DEBRIS_GRAVITY = -14.5;

const TRACER_POOL_SIZE = 10;
const SHELL_POOL_SIZE = 18;
const SHELL_GRAVITY = -11.8;

/**
 * Duvar ve siperlerde solan mermi izi (decal) + çarpma anında çoklu toz ve kıvılcım
 * parçacıkları için mobil dostu nesne havuzu (Object Pool).
 */
export class ImpactPool {
  private readonly marks: PooledMark[] = [];
  private readonly sparks: PooledParticle[] = [];
  private readonly dustPuffs: PooledParticle[] = [];
  private readonly debrisChunks: PooledDebris[] = [];
  private readonly tracers: PooledTracer[] = [];
  private readonly shells: PooledShell[] = [];

  private readonly markMaterial: StandardMaterial;
  private readonly sparkMaterial: StandardMaterial;
  private readonly dustMaterial: StandardMaterial;
  private readonly debrisMaterial: StandardMaterial;
  private readonly tracerMaterial: StandardMaterial;
  private readonly shellMaterial: StandardMaterial;
  private readonly textures: DynamicTexture[] = [];

  private readonly offsetVec = new Vector3();
  private readonly targetVec = new Vector3();
  private readonly tangentA = new Vector3();
  private readonly tangentB = new Vector3();
  private readonly tracerMid = new Vector3();

  private markCursor = 0;
  private sparkCursor = 0;
  private dustCursor = 0;
  private debrisCursor = 0;
  private tracerCursor = 0;
  private shellCursor = 0;
  private effectDensity: EffectDensityId = 'high';
  private disposed = false;

  constructor(scene: Scene) {
    // 1) Şeffaf, çatlak/is halkalı mermi deliği decal malzemesi
    const holeTex = this.createBulletHoleTexture(scene);
    this.markMaterial = new StandardMaterial('mat-bullet-mark', scene);
    this.markMaterial.diffuseTexture = holeTex;
    this.markMaterial.useAlphaFromDiffuseTexture = true;
    this.markMaterial.specularColor = Color3.Black();
    this.markMaterial.backFaceCulling = false;
    this.markMaterial.zOffset = -2;

    // 2) Parlak additive kıvılcım malzemesi
    this.sparkMaterial = new StandardMaterial('mat-bullet-spark', scene);
    this.sparkMaterial.emissiveColor = new Color3(1.0, 0.78, 0.3);
    this.sparkMaterial.diffuseColor = Color3.Black();
    this.sparkMaterial.disableLighting = true;
    this.sparkMaterial.alphaMode = Constants.ALPHA_ADD;

    // 3) Yumuşak radyal toz bulutu malzemesi
    const dustTex = this.createDustTexture(scene);
    this.dustMaterial = new StandardMaterial('mat-bullet-dust', scene);
    this.dustMaterial.diffuseTexture = dustTex;
    this.dustMaterial.useAlphaFromDiffuseTexture = true;
    this.dustMaterial.emissiveColor = new Color3(0.24, 0.2, 0.15);
    this.dustMaterial.specularColor = Color3.Black();
    this.dustMaterial.backFaceCulling = false;

    // 4) Koyu taş/kıymık parçacığı malzemesi
    this.debrisMaterial = new StandardMaterial('mat-bullet-debris', scene);
    this.debrisMaterial.diffuseColor = new Color3(0.18, 0.15, 0.12);
    this.debrisMaterial.specularColor = new Color3(0.04, 0.04, 0.04);

    // 5) CS2 süpersonik mermi izi (tracer) malzemesi
    this.tracerMaterial = new StandardMaterial('mat-bullet-tracer', scene);
    this.tracerMaterial.emissiveColor = new Color3(1.0, 0.9, 0.62);
    this.tracerMaterial.diffuseColor = Color3.Black();
    this.tracerMaterial.disableLighting = true;
    this.tracerMaterial.alphaMode = Constants.ALPHA_ADD;

    // 6) Boş pirinç kovan malzemesi
    this.shellMaterial = new StandardMaterial('mat-brass-shell', scene);
    this.shellMaterial.diffuseColor = new Color3(0.84, 0.65, 0.24);
    this.shellMaterial.specularColor = new Color3(1.0, 0.88, 0.5);
    this.shellMaterial.emissiveColor = new Color3(0.18, 0.13, 0.04);
    this.shellMaterial.specularPower = 48;

    for (let i = 0; i < MARK_POOL_SIZE; i += 1) {
      const mesh = MeshBuilder.CreatePlane(`bullet-mark-${i}`, { size: 0.13 }, scene);
      mesh.material = this.markMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.isVisible = false;
      this.marks.push({ mesh, remainingSeconds: 0 });
    }

    for (let i = 0; i < SPARK_POOL_SIZE; i += 1) {
      const mesh = MeshBuilder.CreateBox(
        `bullet-spark-${i}`,
        { width: 0.016, height: 0.016, depth: 0.11 },
        scene,
      );
      mesh.material = this.sparkMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.isVisible = false;
      this.sparks.push({
        mesh,
        velocity: new Vector3(),
        remainingSeconds: 0,
        lifetimeSeconds: 0.18,
        startScale: 1,
        endScale: 0.2,
      });
    }

    for (let i = 0; i < DUST_POOL_SIZE; i += 1) {
      const mesh = MeshBuilder.CreatePlane(`bullet-dust-${i}`, { size: 0.24 }, scene);
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
      mesh.material = this.dustMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.isVisible = false;
      this.dustPuffs.push({
        mesh,
        velocity: new Vector3(),
        remainingSeconds: 0,
        lifetimeSeconds: 0.4,
        startScale: 0.5,
        endScale: 1.9,
      });
    }

    for (let i = 0; i < DEBRIS_POOL_SIZE; i += 1) {
      const mesh = MeshBuilder.CreateBox(
        `bullet-debris-${i}`,
        { width: 0.026, height: 0.018, depth: 0.036 },
        scene,
      );
      mesh.material = this.debrisMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.isVisible = false;
      this.debrisChunks.push({
        mesh,
        velocity: new Vector3(),
        remainingSeconds: 0,
        lifetimeSeconds: 0.3,
        startScale: 1,
        endScale: 0.35,
        spinX: 0,
        spinY: 0,
        spinZ: 0,
      });
    }

    for (let i = 0; i < TRACER_POOL_SIZE; i += 1) {
      const mesh = MeshBuilder.CreateBox(
        `bullet-tracer-${i}`,
        { width: 0.009, height: 0.009, depth: 1.0 },
        scene,
      );
      mesh.material = this.tracerMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.isVisible = false;
      this.tracers.push({ mesh, remainingSeconds: 0, lifetimeSeconds: 0.05 });
    }

    for (let i = 0; i < SHELL_POOL_SIZE; i += 1) {
      const mesh = MeshBuilder.CreateCylinder(
        `brass-shell-${i}`,
        { diameter: 0.0085, height: 0.028, tessellation: 7 },
        scene,
      );
      mesh.material = this.shellMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.isVisible = false;
      this.shells.push({
        mesh,
        velocity: new Vector3(),
        remainingSeconds: 0,
        lifetimeSeconds: 0.55,
        spinX: 0,
        spinY: 0,
        spinZ: 0,
      });
    }
  }

  /**
   * Mermi izi, kovan ve çarpma parçacığı yoğunluğunu anlık ayarlar.
   */
  public setEffectDensity(density: EffectDensityId): void {
    this.effectDensity = density;
  }

  /**
   * Namludan hedef noktaya kısa ömürlü CS2 mermi izi (tracer) fırlatır.
   */
  public spawnTracer(start: Vector3, end: Vector3, heavy: boolean = false): void {
    if (this.disposed || (this.effectDensity === 'low' && !heavy)) {
      return;
    }
    const dist = Vector3.Distance(start, end);
    if (dist < 0.8) {
      return;
    }
    const tracer = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % TRACER_POOL_SIZE;
    if (!tracer) {
      return;
    }

    const clampedLen = Math.min(dist, 95);
    this.tracerMid.copyFrom(start).scaleInPlace(0.5);
    this.offsetVec.copyFrom(end).subtractInPlace(start).normalize().scaleInPlace(clampedLen * 0.5);
    tracer.mesh.position.copyFrom(start).addInPlace(this.offsetVec);
    tracer.mesh.lookAt(end);
    const thickness = heavy ? 1.55 : 0.95;
    tracer.mesh.scaling.set(thickness, thickness, clampedLen);
    tracer.lifetimeSeconds = heavy ? 0.075 : 0.044;
    tracer.remainingSeconds = tracer.lifetimeSeconds;
    tracer.mesh.visibility = heavy ? 0.92 : 0.62;
    tracer.mesh.isVisible = true;
  }

  /**
   * Kovan atma penceresinden sağ-yukarı dönerek fırlayan boş pirinç kovan oluşturur.
   */
  public spawnShellCasing(
    origin: Vector3,
    right: Vector3,
    up: Vector3,
    forward: Vector3,
    scale: number = 1.0,
  ): void {
    if (this.disposed || this.effectDensity === 'low') {
      return;
    }
    const shell = this.shells[this.shellCursor];
    this.shellCursor = (this.shellCursor + 1) % SHELL_POOL_SIZE;
    if (!shell) {
      return;
    }

    shell.mesh.position.copyFrom(origin);
    shell.mesh.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI,
    );
    shell.mesh.scaling.set(scale, scale, scale);

    const rightSpd = 1.55 + Math.random() * 0.75;
    const upSpd = 1.25 + Math.random() * 0.65;
    const fwdSpd = 0.2 + Math.random() * 0.35;
    shell.velocity.set(
      right.x * rightSpd + up.x * upSpd + forward.x * fwdSpd,
      right.y * rightSpd + up.y * upSpd + forward.y * fwdSpd,
      right.z * rightSpd + up.z * upSpd + forward.z * fwdSpd,
    );
    shell.spinX = 18 + Math.random() * 14;
    shell.spinY = (Math.random() - 0.5) * 22;
    shell.spinZ = 14 + Math.random() * 16;
    shell.lifetimeSeconds = 0.52 + Math.random() * 0.16;
    shell.remainingSeconds = shell.lifetimeSeconds;
    shell.mesh.visibility = 1;
    shell.mesh.isVisible = true;
  }

  public spawnImpact(point: Vector3, normal: Vector3): void {
    if (this.disposed) {
      return;
    }

    // Yüzeye paralel ortogonal teğet vektörleri (parçacık saçılımı için)
    if (Math.abs(normal.y) < 0.92) {
      Vector3.CrossToRef(normal, Vector3.UpReadOnly, this.tangentA);
    } else {
      Vector3.CrossToRef(normal, Vector3.RightReadOnly, this.tangentA);
    }
    this.tangentA.normalize();
    Vector3.CrossToRef(normal, this.tangentA, this.tangentB).normalize();

    // 1) Solan mermi deliği izi (decal)
    const slot = this.marks[this.markCursor];
    this.markCursor = (this.markCursor + 1) % MARK_POOL_SIZE;
    if (slot) {
      this.offsetVec.copyFrom(normal).scaleInPlace(0.009);
      slot.mesh.position.copyFrom(point).addInPlace(this.offsetVec);
      this.targetVec.copyFrom(slot.mesh.position).addInPlace(normal);
      slot.mesh.lookAt(this.targetVec);
      slot.mesh.rotate(Axis.Z, Math.random() * Math.PI * 2, Space.LOCAL);
      const scale = 0.85 + Math.random() * 0.35;
      slot.mesh.scaling.set(scale, scale, 1);
      slot.mesh.visibility = 1;
      slot.mesh.isVisible = true;
      slot.remainingSeconds = MARK_LIFETIME_SECONDS;
    }

    // 2) Kıvılcım parçacıkları (hızlı saçılım + yerçekimi)
    const sparkCount =
      this.effectDensity === 'low' ? 2 : this.effectDensity === 'medium' ? 4 : SPARKS_PER_IMPACT;
    for (let i = 0; i < sparkCount; i += 1) {
      const spark = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_POOL_SIZE;
      if (!spark) {
        continue;
      }

      const angle = Math.random() * Math.PI * 2;
      const spread = 0.35 + Math.random() * 0.85;
      const speed = 2.6 + Math.random() * 3.4;
      const cosA = Math.cos(angle) * spread;
      const sinA = Math.sin(angle) * spread;

      spark.velocity
        .set(
          normal.x + this.tangentA.x * cosA + this.tangentB.x * sinA,
          normal.y + this.tangentA.y * cosA + this.tangentB.y * sinA + 0.25,
          normal.z + this.tangentA.z * cosA + this.tangentB.z * sinA,
        )
        .normalize()
        .scaleInPlace(speed);

      this.offsetVec.copyFrom(normal).scaleInPlace(0.02);
      spark.mesh.position.copyFrom(point).addInPlace(this.offsetVec);
      this.targetVec.copyFrom(spark.mesh.position).addInPlace(spark.velocity);
      spark.mesh.lookAt(this.targetVec);
      spark.lifetimeSeconds = 0.14 + Math.random() * 0.1;
      spark.remainingSeconds = spark.lifetimeSeconds;
      spark.startScale = 0.75 + Math.random() * 0.5;
      spark.endScale = 0.15;
      spark.mesh.scaling.set(spark.startScale, spark.startScale, spark.startScale);
      spark.mesh.visibility = 1;
      spark.mesh.isVisible = true;
    }

    // 3) Toz bulutu parçacıkları (genişleyerek yükselir ve solar)
    const dustCount =
      this.effectDensity === 'low' ? 1 : this.effectDensity === 'medium' ? 2 : DUST_PER_IMPACT;
    for (let i = 0; i < dustCount; i += 1) {
      const puff = this.dustPuffs[this.dustCursor];
      this.dustCursor = (this.dustCursor + 1) % DUST_POOL_SIZE;
      if (!puff) {
        continue;
      }

      const angle = (i / DUST_PER_IMPACT) * Math.PI * 2 + Math.random() * 0.8;
      const lateral = 0.3 + Math.random() * 0.55;
      const cosA = Math.cos(angle) * lateral;
      const sinA = Math.sin(angle) * lateral;
      const speed = 0.55 + Math.random() * 0.75;

      puff.velocity.set(
        (normal.x * 0.85 + this.tangentA.x * cosA + this.tangentB.x * sinA) * speed,
        (normal.y * 0.85 + this.tangentA.y * cosA + this.tangentB.y * sinA) * speed + 0.45,
        (normal.z * 0.85 + this.tangentA.z * cosA + this.tangentB.z * sinA) * speed,
      );

      puff.mesh.position.set(
        point.x + normal.x * 0.03 + this.tangentA.x * cosA * 0.06,
        point.y + normal.y * 0.03 + this.tangentA.y * cosA * 0.06,
        point.z + normal.z * 0.03 + this.tangentA.z * cosA * 0.06,
      );
      puff.lifetimeSeconds = 0.32 + Math.random() * 0.18;
      puff.remainingSeconds = puff.lifetimeSeconds;
      puff.startScale = 0.45 + Math.random() * 0.25;
      puff.endScale = 1.6 + Math.random() * 0.6;
      puff.mesh.scaling.set(puff.startScale, puff.startScale, puff.startScale);
      puff.mesh.visibility = 0.72;
      puff.mesh.isVisible = true;
    }

    // 4) 4-6 küçük koyu taş/kıymık parçacığı (kısa ömürlü, yerçekimli ve dönerek saçılır)
    const debrisCount =
      this.effectDensity === 'low' ? 2 : this.effectDensity === 'medium' ? 3 : DEBRIS_PER_IMPACT;
    for (let i = 0; i < debrisCount; i += 1) {
      const chunk = this.debrisChunks[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % DEBRIS_POOL_SIZE;
      if (!chunk) {
        continue;
      }

      const angle = (i / DEBRIS_PER_IMPACT) * Math.PI * 2 + Math.random() * 0.9;
      const spread = 0.35 + Math.random() * 0.85;
      const speed = 1.6 + Math.random() * 2.2;
      const cosA = Math.cos(angle) * spread;
      const sinA = Math.sin(angle) * spread;

      chunk.velocity
        .set(
          normal.x + this.tangentA.x * cosA + this.tangentB.x * sinA,
          normal.y + this.tangentA.y * cosA + this.tangentB.y * sinA + 0.45,
          normal.z + this.tangentA.z * cosA + this.tangentB.z * sinA,
        )
        .normalize()
        .scaleInPlace(speed);
      chunk.velocity.y += 0.6 + Math.random() * 0.8;

      chunk.mesh.position.set(
        point.x + normal.x * 0.025 + this.tangentA.x * cosA * 0.03,
        point.y + normal.y * 0.025 + this.tangentA.y * cosA * 0.03,
        point.z + normal.z * 0.025 + this.tangentA.z * cosA * 0.03,
      );
      chunk.mesh.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI,
      );
      chunk.spinX = (Math.random() - 0.5) * 18;
      chunk.spinY = (Math.random() - 0.5) * 18;
      chunk.spinZ = (Math.random() - 0.5) * 18;
      chunk.lifetimeSeconds = 0.22 + Math.random() * 0.16;
      chunk.remainingSeconds = chunk.lifetimeSeconds;
      chunk.startScale = 0.7 + Math.random() * 0.65;
      chunk.endScale = 0.25;
      chunk.mesh.scaling.set(
        chunk.startScale * (0.7 + Math.random() * 0.6),
        chunk.startScale * (0.6 + Math.random() * 0.6),
        chunk.startScale,
      );
      chunk.mesh.visibility = 1;
      chunk.mesh.isVisible = true;
    }
  }

  public update(deltaSeconds: number): void {
    if (this.disposed) {
      return;
    }

    // Kıvılcımlar
    for (const spark of this.sparks) {
      if (spark.remainingSeconds <= 0) {
        continue;
      }
      spark.remainingSeconds -= deltaSeconds;
      if (spark.remainingSeconds <= 0) {
        spark.mesh.isVisible = false;
        continue;
      }

      spark.velocity.y += SPARK_GRAVITY * deltaSeconds;
      spark.mesh.position.addInPlaceFromFloats(
        spark.velocity.x * deltaSeconds,
        spark.velocity.y * deltaSeconds,
        spark.velocity.z * deltaSeconds,
      );
      this.targetVec.copyFrom(spark.mesh.position).addInPlace(spark.velocity);
      spark.mesh.lookAt(this.targetVec);

      const t = 1 - spark.remainingSeconds / spark.lifetimeSeconds;
      const s = spark.startScale + (spark.endScale - spark.startScale) * t;
      spark.mesh.scaling.set(s, s, s);
      spark.mesh.visibility = 1 - t;
    }

    // Toz bulutları
    for (const puff of this.dustPuffs) {
      if (puff.remainingSeconds <= 0) {
        continue;
      }
      puff.remainingSeconds -= deltaSeconds;
      if (puff.remainingSeconds <= 0) {
        puff.mesh.isVisible = false;
        continue;
      }

      const drag = Math.max(0, 1 - deltaSeconds * 3.2);
      puff.velocity.x *= drag;
      puff.velocity.z *= drag;
      puff.mesh.position.addInPlaceFromFloats(
        puff.velocity.x * deltaSeconds,
        puff.velocity.y * deltaSeconds,
        puff.velocity.z * deltaSeconds,
      );

      const t = 1 - puff.remainingSeconds / puff.lifetimeSeconds;
      const s = puff.startScale + (puff.endScale - puff.startScale) * t;
      puff.mesh.scaling.set(s, s, s);
      puff.mesh.visibility = 0.72 * (1 - t) * (1 - t);
    }

    // Koyu taş/kıymık parçacıkları
    for (const chunk of this.debrisChunks) {
      if (chunk.remainingSeconds <= 0) {
        continue;
      }
      chunk.remainingSeconds -= deltaSeconds;
      if (chunk.remainingSeconds <= 0) {
        chunk.mesh.isVisible = false;
        continue;
      }

      chunk.velocity.y += DEBRIS_GRAVITY * deltaSeconds;
      chunk.mesh.position.addInPlaceFromFloats(
        chunk.velocity.x * deltaSeconds,
        chunk.velocity.y * deltaSeconds,
        chunk.velocity.z * deltaSeconds,
      );
      chunk.mesh.rotation.x += chunk.spinX * deltaSeconds;
      chunk.mesh.rotation.y += chunk.spinY * deltaSeconds;
      chunk.mesh.rotation.z += chunk.spinZ * deltaSeconds;

      const t = 1 - chunk.remainingSeconds / chunk.lifetimeSeconds;
      const scaleDecay = 1 - t * 0.55;
      chunk.mesh.scaling.scaleInPlace(1 - deltaSeconds * 0.6);
      chunk.mesh.visibility = Math.max(0, 1 - t * t) * scaleDecay;
    }

    // Solan mermi izleri (son 2.8 saniyede yumuşakça kaybolur)
    for (const slot of this.marks) {
      if (slot.remainingSeconds <= 0) {
        continue;
      }
      slot.remainingSeconds -= deltaSeconds;
      if (slot.remainingSeconds <= 0) {
        slot.mesh.isVisible = false;
        slot.mesh.visibility = 0;
      } else if (slot.remainingSeconds < MARK_FADE_SECONDS) {
        slot.mesh.visibility = slot.remainingSeconds / MARK_FADE_SECONDS;
      }
    }

    // Süpersonik mermi izleri (tracers)
    for (const tracer of this.tracers) {
      if (tracer.remainingSeconds <= 0) {
        continue;
      }
      tracer.remainingSeconds -= deltaSeconds;
      if (tracer.remainingSeconds <= 0) {
        tracer.mesh.isVisible = false;
        continue;
      }
      const ratio = tracer.remainingSeconds / tracer.lifetimeSeconds;
      tracer.mesh.visibility = ratio * ratio * 0.85;
    }

    // Boş pirinç kovanlar
    for (const shell of this.shells) {
      if (shell.remainingSeconds <= 0) {
        continue;
      }
      shell.remainingSeconds -= deltaSeconds;
      if (shell.remainingSeconds <= 0) {
        shell.mesh.isVisible = false;
        continue;
      }
      shell.velocity.y += SHELL_GRAVITY * deltaSeconds;
      shell.mesh.position.addInPlaceFromFloats(
        shell.velocity.x * deltaSeconds,
        shell.velocity.y * deltaSeconds,
        shell.velocity.z * deltaSeconds,
      );
      shell.mesh.rotation.x += shell.spinX * deltaSeconds;
      shell.mesh.rotation.y += shell.spinY * deltaSeconds;
      shell.mesh.rotation.z += shell.spinZ * deltaSeconds;
      const t = 1 - shell.remainingSeconds / shell.lifetimeSeconds;
      shell.mesh.visibility = t > 0.72 ? (1 - t) / 0.28 : 1;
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

    for (const spark of this.sparks) {
      spark.mesh.dispose();
    }
    this.sparks.length = 0;

    for (const puff of this.dustPuffs) {
      puff.mesh.dispose();
    }
    this.dustPuffs.length = 0;

    for (const chunk of this.debrisChunks) {
      chunk.mesh.dispose();
    }
    this.debrisChunks.length = 0;

    for (const tracer of this.tracers) {
      tracer.mesh.dispose();
    }
    this.tracers.length = 0;

    for (const shell of this.shells) {
      shell.mesh.dispose();
    }
    this.shells.length = 0;

    this.markMaterial.dispose();
    this.sparkMaterial.dispose();
    this.dustMaterial.dispose();
    this.debrisMaterial.dispose();
    this.tracerMaterial.dispose();
    this.shellMaterial.dispose();
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
  }

  private createBulletHoleTexture(scene: Scene): DynamicTexture {
    const tex = new DynamicTexture('tex-bullet-hole', { width: 128, height: 128 }, scene, true);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, 128, 128);

    const cx = 64;
    const cy = 64;

    // Dış toz/is halesi
    const soot = ctx.createRadialGradient(cx, cy, 10, cx, cy, 56);
    soot.addColorStop(0, 'rgba(18, 15, 12, 0.92)');
    soot.addColorStop(0.36, 'rgba(38, 32, 26, 0.68)');
    soot.addColorStop(0.68, 'rgba(62, 54, 44, 0.24)');
    soot.addColorStop(1, 'rgba(62, 54, 44, 0)');
    ctx.fillStyle = soot;
    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fill();

    // Küçük radyal çatlak çizgileri
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.72)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2 + 0.25;
      const len = 28 + (i % 3) * 11;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
      ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      ctx.stroke();
    }

    // Koyu mermi krateri çekirdeği
    ctx.fillStyle = 'rgba(8, 7, 6, 0.96)';
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();

    // Kenar taş kırığı vurgusu
    ctx.strokeStyle = 'rgba(175, 155, 125, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 19, 0.4, 2.5);
    ctx.stroke();

    tex.hasAlpha = true;
    tex.update();
    this.textures.push(tex);
    return tex;
  }

  private createDustTexture(scene: Scene): DynamicTexture {
    const tex = new DynamicTexture('tex-impact-dust', { width: 64, height: 64 }, scene, true);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, 64, 64);

    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(222, 198, 162, 0.9)');
    grad.addColorStop(0.5, 'rgba(196, 172, 138, 0.52)');
    grad.addColorStop(1, 'rgba(182, 158, 126, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.fill();

    tex.hasAlpha = true;
    tex.update();
    this.textures.push(tex);
    return tex;
  }
}
