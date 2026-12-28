import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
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
 * Oyuncunun başlangıç görüş alanı ve orta avluda 3 farklı mesafede sabit poligon hedef tahtaları.
 * Mevcut KAFA, GÖVDE ve BACAK hitbox ölçüleri birebir korunur; görsel olarak ahşap zemin ve
 * iç içe halkalı bullseye dokulu ince düz hedef tahtası ile ahşap ayak düzeneği kurulur.
 */
export class TargetDummyManager {
  private readonly dummies = new Map<string, DummyInstance>();
  private readonly woodStandMaterial: PBRMaterial;
  private readonly darkWoodFootMaterial: PBRMaterial;
  private readonly sharedBodyTexture: DynamicTexture;
  private readonly sharedHeadTexture: DynamicTexture;
  private readonly sharedWoodTexture: DynamicTexture;
  private externalTargetHandler:
    | ((targetId: string, hitZone: HitZone, damage: number) => TargetHitOutcome | null)
    | null = null;
  private visible = true;
  private disposed = false;

  constructor(scene: Scene) {
    this.sharedWoodTexture = this.createWoodPlankTexture('dummy-wood-stand-tex', scene);
    this.sharedBodyTexture = this.createBullseyeTexture('dummy-bullseye-body-tex', scene, false);
    this.sharedHeadTexture = this.createBullseyeTexture('dummy-bullseye-head-tex', scene, true);

    this.woodStandMaterial = this.createWoodPbr(
      'dummy-wood-stand-mat',
      scene,
      this.sharedWoodTexture,
      new Color3(0.95, 0.9, 0.84),
    );
    this.darkWoodFootMaterial = this.createWoodPbr(
      'dummy-wood-foot-mat',
      scene,
      this.sharedWoodTexture,
      new Color3(0.68, 0.62, 0.56),
    );

    // 3 farklı mesafede (yakın ~9.5m, orta ~17.5m, uzak ~27.5m) açık görüş hattında hedef tahtaları
    this.createDummy(scene, 'dummy-near', 0.85, 0, -1.0);
    this.createDummy(scene, 'dummy-mid', -1.2, 0, 7.0);
    this.createDummy(scene, 'dummy-far', 0.25, 0, 17.2);
  }

  public setExternalTargetHandler(
    handler:
      | ((targetId: string, hitZone: HitZone, damage: number) => TargetHitOutcome | null)
      | null,
  ): void {
    this.externalTargetHandler = handler;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    for (const dummy of this.dummies.values()) {
      const shouldEnable = visible && dummy.hp > 0;
      this.setDummyActive(dummy, shouldEnable);
    }
  }

  public applyDamage(dummyId: string, hitZone: HitZone, damage: number): TargetHitOutcome | null {
    const dummy = this.dummies.get(dummyId);
    if (!dummy) {
      return this.externalTargetHandler ? this.externalTargetHandler(dummyId, hitZone, damage) : null;
    }
    if (!this.visible || dummy.hp <= 0) {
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
    if (this.disposed || !this.visible) {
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
    this.woodStandMaterial.dispose();
    this.darkWoodFootMaterial.dispose();
    this.sharedBodyTexture.dispose();
    this.sharedHeadTexture.dispose();
    this.sharedWoodTexture.dispose();
  }

  private createDummy(scene: Scene, id: string, x: number, y: number, z: number): void {
    const root = new TransformNode(id, scene);
    root.position.set(x, y, z);

    const headMaterial = this.createBoardMaterial(`${id}-head-mat`, scene, this.sharedHeadTexture);
    const bodyMaterial = this.createBoardMaterial(`${id}-body-mat`, scene, this.sharedBodyTexture);

    const hitboxes: Mesh[] = [];
    const visuals: Mesh[] = [];

    // ------------------------------------------------------------------
    // 1) Sabit ölçülü görünmez hitbox kutuları (ölçüler ve pozisyonlar değişmez)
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
    // 2) Hitbox sınırlarıyla hizalı ince düz ahşap hedef tahtası ve ayak
    // ------------------------------------------------------------------
    // Zemin ayak kızakları ve yatay bağlantı çıtası
    for (const [sideTag, lx] of [
      ['l', -0.15],
      ['r', 0.15],
    ] as const) {
      const skid = MeshBuilder.CreateBox(
        `${id}-vis-skid-${sideTag}`,
        { width: 0.1, height: 0.055, depth: 0.56 },
        scene,
      );
      this.attachVisual(skid, root, lx, 0.0275, 0, this.darkWoodFootMaterial, visuals);

      // İnce dikey ahşap destek ayağı (legs hitbox hizalı: x=±0.14, y=0.47, h=0.78)
      const post = MeshBuilder.CreateBox(
        `${id}-vis-post-${sideTag}`,
        { width: 0.064, height: 0.78, depth: 0.05 },
        scene,
      );
      this.attachVisual(post, root, lx > 0 ? 0.14 : -0.14, 0.47, 0, this.woodStandMaterial, visuals);
    }

    const baseTie = MeshBuilder.CreateBox(
      `${id}-vis-base-tie`,
      { width: 0.44, height: 0.05, depth: 0.12 },
      scene,
    );
    this.attachVisual(baseTie, root, 0, 0.045, 0, this.darkWoodFootMaterial, visuals);

    const upperRail = MeshBuilder.CreateBox(
      `${id}-vis-rail`,
      { width: 0.48, height: 0.055, depth: 0.048 },
      scene,
    );
    this.attachVisual(upperRail, root, 0, 0.84, 0, this.woodStandMaterial, visuals);

    // İnce düz gövde hedef tahtası (body hitbox hizalı: w=0.54, h=0.66, y=1.19)
    const torsoBoard = MeshBuilder.CreateBox(
      `${id}-vis-torso-board`,
      { width: 0.54, height: 0.66, depth: 0.045 },
      scene,
    );
    this.attachVisual(torsoBoard, root, 0, 1.19, 0, bodyMaterial, visuals);

    // Kafa tahtası boyun bağlantı çıtası
    const neckStrip = MeshBuilder.CreateBox(
      `${id}-vis-neck-strip`,
      { width: 0.1, height: 0.08, depth: 0.04 },
      scene,
    );
    this.attachVisual(neckStrip, root, 0, 1.52, 0, this.woodStandMaterial, visuals);

    // İnce düz kafa hedef tahtası (head hitbox hizalı: w=0.28, h=0.30, y=1.68)
    const headBoard = MeshBuilder.CreateBox(
      `${id}-vis-head-board`,
      { width: 0.28, height: 0.3, depth: 0.045 },
      scene,
    );
    this.attachVisual(headBoard, root, 0, 1.68, 0, headMaterial, visuals);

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

  private createWoodPbr(
    name: string,
    scene: Scene,
    texture: DynamicTexture,
    tint: Color3,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = texture;
    mat.albedoColor = tint;
    mat.metallic = 0.0;
    mat.roughness = 0.86;
    mat.environmentIntensity = 0.42;
    return mat;
  }

  private createBoardMaterial(
    name: string,
    scene: Scene,
    texture: DynamicTexture,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = texture;
    mat.albedoColor = new Color3(0.98, 0.96, 0.92);
    mat.metallic = 0.0;
    mat.roughness = 0.84;
    mat.environmentIntensity = 0.4;
    return mat;
  }

  /**
   * Prosedürel sıcak kontrplak/ahşap zemin dokusu (ayak ve tahta kenarları için).
   */
  private createWoodPlankTexture(name: string, scene: Scene): DynamicTexture {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext();
    this.paintWoodGrain(ctx, 256, 256);
    tex.update();
    return tex;
  }

  /**
   * Ahşap zemin üzerine iç içe halkalı poligon bullseye dokusu (gövde veya kafa).
   */
  private createBullseyeTexture(
    name: string,
    scene: Scene,
    isHead: boolean,
  ): DynamicTexture {
    const size = 256;
    const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
    const ctx = tex.getContext();

    // 1) Ahşap tahta zemin ve koyu ahşap kenar çerçevesi
    this.paintWoodGrain(ctx, size, size);
    ctx.strokeStyle = '#4f321c';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, size - 14, size - 14);

    // 2) Kağıt hedef paneli (ahşap kenarlar görünür kalır)
    const pad = isHead ? 22 : 20;
    ctx.fillStyle = '#ece3d0';
    ctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);
    ctx.strokeStyle = '#332c24';
    ctx.lineWidth = 3;
    ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

    // 3) İç içe bullseye halkaları
    const cx = size / 2;
    const cy = size / 2;
    const rings: Array<{ radius: number; fill: string; stroke: string }> = isHead
      ? [
          { radius: 82, fill: '#dfd4be', stroke: '#2c2722' },
          { radius: 58, fill: '#2c2f34', stroke: '#ece3d0' },
          { radius: 36, fill: '#ece3d0', stroke: '#2c2722' },
          { radius: 19, fill: '#c82b24', stroke: '#7a1712' },
        ]
      : [
          { radius: 92, fill: '#dfd4be', stroke: '#2c2722' },
          { radius: 72, fill: '#ece3d0', stroke: '#2c2722' },
          { radius: 54, fill: '#2c2f34', stroke: '#ece3d0' },
          { radius: 36, fill: '#3c4046', stroke: '#ece3d0' },
          { radius: 20, fill: '#c82b24', stroke: '#ece3d0' },
          { radius: 8, fill: '#f4e8d2', stroke: '#c82b24' },
        ];

    for (const ring of rings) {
      ctx.beginPath();
      ctx.arc(cx, cy, ring.radius, 0, Math.PI * 2);
      ctx.fillStyle = ring.fill;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = ring.stroke;
      ctx.stroke();
    }

    // 4) İnce nişan eksen çizgileri
    ctx.strokeStyle = 'rgba(40, 34, 28, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad + 6, cy);
    ctx.lineTo(size - pad - 6, cy);
    ctx.moveTo(cx, pad + 6);
    ctx.lineTo(cx, size - pad - 6);
    ctx.stroke();

    tex.update();
    return tex;
  }

  private paintWoodGrain(
    ctx: ReturnType<DynamicTexture['getContext']>,
    width: number,
    height: number,
  ): void {
    ctx.fillStyle = '#9c6e42';
    ctx.fillRect(0, 0, width, height);

    for (let x = 0; x < width; x += 3) {
      const shade = Math.sin(x * 0.14) * 0.5 + Math.cos(x * 0.37) * 0.5;
      ctx.fillStyle = shade > 0 ? 'rgba(128, 86, 46, 0.25)' : 'rgba(72, 44, 22, 0.22)';
      ctx.fillRect(x, 0, 2, height);
    }
    for (let i = 0; i < 64; i += 1) {
      const y = (i * 19) % height;
      const x = (i * 41) % width;
      ctx.fillStyle = 'rgba(64, 38, 18, 0.22)';
      ctx.fillRect(x, y, 2, 24 + (i % 30));
    }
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
