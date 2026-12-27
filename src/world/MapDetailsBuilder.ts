import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { Material } from '@babylonjs/core/Materials/material';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { BoxBlockData, MaterialKind } from '../data/desertMap.data';
import { MaterialLibrary } from './MaterialLibrary';

export type WorldUvApplier = (mesh: Mesh, material: MaterialKind) => void;

/**
 * "Kum Hisarı" haritasını düz kutu görünümünden kurtaran mimari zenginleştirme kurucusu:
 * - Duvar üstü taş pervaz/şapka (coping) ve alt taş süpürgelik (wainscoting)
 * - Köşe destek sütunları, gömülü ahşap kepenkli pencereler
 * - Kumaş güneş tenteleri (awning), ahşap kirişler ve havai elektrik kabloları
 * - Eğimli Jersey beton bariyer detayı, metal variller, kum torbaları
 * - Harita dışı uzak çöl şehri silüetleri ve duvar üstünden taşan yeşil palmiye/ağaçlar
 *
 * Tüm dekoratif detaylar çarpışmasızdır; oyuncu hareketi ve hitbox'lar etkilenmez.
 */
export class MapDetailsBuilder {
  private readonly scene: Scene;
  private readonly materials: MaterialLibrary;
  private readonly shadowGenerator: ShadowGenerator;
  private readonly applyWorldUvs: WorldUvApplier;
  private readonly meshes: Mesh[] = [];

  constructor(
    scene: Scene,
    materials: MaterialLibrary,
    shadowGenerator: ShadowGenerator,
    applyWorldUvs: WorldUvApplier,
  ) {
    this.scene = scene;
    this.materials = materials;
    this.shadowGenerator = shadowGenerator;
    this.applyWorldUvs = applyWorldUvs;
  }

  public getMeshes(): readonly Mesh[] {
    return this.meshes;
  }

  /**
   * Ana sıvalı duvarlara üst taş pervaz ve alt taş süpürgelik ekler.
   */
  public decorateWalls(blocks: readonly BoxBlockData[]): void {
    for (const block of blocks) {
      if (block.material !== 'plaster' || block.size.height < 4.5) {
        continue;
      }
      if (block.rotationX || block.rotationY || block.rotationZ) {
        continue;
      }

      const topY = block.position.y + block.size.height / 2;
      const bottomY = block.position.y - block.size.height / 2;

      // 1) Duvar üstü taş şapka / pervaz (coping)
      const capH = 0.24;
      const cap = MeshBuilder.CreateBox(
        `${block.id}-coping`,
        {
          width: block.size.width + 0.22,
          height: capH,
          depth: block.size.depth + 0.22,
        },
        this.scene,
      );
      cap.position.set(block.position.x, topY + capH / 2, block.position.z);
      cap.material = this.materials.get('trim');
      this.applyWorldUvs(cap, 'trim');
      this.finalize(cap, true);

      // 2) Duvar dibi taş süpürgelik (alt 1.05m taş, üst kısım sıcak sıva)
      const baseH = 1.05;
      const plinth = MeshBuilder.CreateBox(
        `${block.id}-plinth`,
        {
          width: block.size.width + 0.1,
          height: baseH,
          depth: block.size.depth + 0.1,
        },
        this.scene,
      );
      plinth.position.set(block.position.x, bottomY + baseH / 2, block.position.z);
      plinth.material = this.materials.get('sandstone');
      this.applyWorldUvs(plinth, 'sandstone');
      this.finalize(plinth, false);
    }
  }

  /**
   * Beton siper bloklarının etrafına eğimli Jersey bariyer eteği ve sarı-siyah şerit ekler.
   */
  public decorateConcreteBarrier(block: BoxBlockData): void {
    const rotY = block.rotationY ?? 0;
    const { width, height, depth } = block.size;
    const baseY = block.position.y - height / 2;

    // Geniş eğimli alt taban (Jersey bariyer profili)
    const footH = Math.min(0.42, height * 0.28);
    const foot = MeshBuilder.CreateBox(
      `${block.id}-foot`,
      { width: width + 0.12, height: footH, depth: depth + 0.36 },
      this.scene,
    );
    foot.position.set(block.position.x, baseY + footH / 2, block.position.z);
    foot.rotation.y = rotY;
    foot.material = this.materials.get('concrete');
    this.applyWorldUvs(foot, 'concrete');
    this.finalize(foot, true);

    // Üst pahlı taş kapak
    const topH = 0.14;
    const topCap = MeshBuilder.CreateBox(
      `${block.id}-cap`,
      { width: width - 0.08, height: topH, depth: Math.max(0.28, depth * 0.62) },
      this.scene,
    );
    topCap.position.set(block.position.x, baseY + height + topH / 2, block.position.z);
    topCap.rotation.y = rotY;
    topCap.material = this.materials.get('concrete');
    this.applyWorldUvs(topCap, 'concrete');
    this.finalize(topCap, true);

    // Ön ve arka yüzde boyalı sarı-siyah uyarı şeridi
    const stripeH = 0.2;
    const stripe = MeshBuilder.CreateBox(
      `${block.id}-hazard`,
      { width: width * 0.92, height: stripeH, depth: depth + 0.03 },
      this.scene,
    );
    stripe.position.set(block.position.x, baseY + height * 0.72, block.position.z);
    stripe.rotation.y = rotY;
    stripe.material = this.materials.hazardStripe;
    this.finalize(stripe, false);
  }

  /**
   * Tüm mimari detayları, avlu aksesuarlarını ve uzak çöl şehrini kurar.
   */
  public buildAll(): void {
    this.buildCornerPilasters();
    this.buildWindows();
    this.buildAwningsAndBeams();
    this.buildOverheadCables();
    this.buildTacticalProps();
    this.buildDistantTownAndTrees();
  }

  public dispose(): void {
    for (const mesh of this.meshes) {
      mesh.dispose();
    }
    this.meshes.length = 0;
  }

  private buildCornerPilasters(): void {
    const columns: Array<[number, number, number]> = [
      [-12, -15, 5.8],
      [-12, 14, 5.8],
      [16, -15, 6.2],
      [16, 11, 6.2],
      [-10, 14, 5.8],
      [-10, 32, 6.0],
      [8.6, -1.2, 3.5],
      [8.6, 11.2, 3.5],
    ];
    columns.forEach(([x, z, h], idx) => {
      const col = MeshBuilder.CreateBox(
        `pilaster-${idx}`,
        { width: 0.95, height: h, depth: 0.95 },
        this.scene,
      );
      col.position.set(x, h / 2, z);
      col.material = this.materials.get('sandstone');
      this.applyWorldUvs(col, 'sandstone');
      this.finalize(col, true);
    });
  }

  private buildWindows(): void {
    // [x, y, z, rotY, width, height]
    const specs: Array<[number, number, number, number, number, number]> = [
      // Mid sol duvar pencereleri (B Tunnels doğu yüzü)
      [-11.15, 3.5, 4.0, Math.PI / 2, 1.3, 1.5],
      [-11.15, 3.5, 9.2, Math.PI / 2, 1.3, 1.5],
      [-11.15, 3.5, -8.5, Math.PI / 2, 1.3, 1.5],
      // Mid kuzey arka duvar pencereleri (kemerin iki yanı)
      [-7.2, 3.6, 13.15, 0, 1.4, 1.55],
      [7.2, 3.6, 13.15, 0, 1.4, 1.55],
      // Sağ A Long duvarı üst pencereleri
      [15.15, 4.1, -6.5, Math.PI / 2, 1.4, 1.45],
      [15.15, 4.1, 3.5, Math.PI / 2, 1.4, 1.45],
      // A Site & B Site arka duvar pencereleri
      [25.5, 4.2, 31.9, 0, 1.5, 1.5],
      [-16.5, 4.0, 31.9, 0, 1.4, 1.5],
    ];

    specs.forEach(([x, y, z, rotY, w, h], idx) => {
      const cos = Math.cos(rotY);
      const sin = Math.sin(rotY);

      // Koyu pencere boşluğu
      const recess = MeshBuilder.CreateBox(
        `win-recess-${idx}`,
        { width: w, height: h, depth: 0.14 },
        this.scene,
      );
      recess.position.set(x, y, z);
      recess.rotation.y = rotY;
      recess.material = this.materials.darkIron;
      this.finalize(recess, false);

      // Taş denizlik ve üst lento
      const sill = MeshBuilder.CreateBox(
        `win-sill-${idx}`,
        { width: w + 0.34, height: 0.16, depth: 0.34 },
        this.scene,
      );
      sill.position.set(x, y - h / 2 - 0.08, z);
      sill.rotation.y = rotY;
      sill.material = this.materials.get('trim');
      this.applyWorldUvs(sill, 'trim');
      this.finalize(sill, true);

      const header = MeshBuilder.CreateBox(
        `win-header-${idx}`,
        { width: w + 0.3, height: 0.18, depth: 0.28 },
        this.scene,
      );
      header.position.set(x, y + h / 2 + 0.09, z);
      header.rotation.y = rotY;
      header.material = this.materials.get('trim');
      this.applyWorldUvs(header, 'trim');
      this.finalize(header, true);

      // İki yanda açık ahşap kepenk kanatları
      const shutterOffset = w / 2 + 0.28;
      for (const side of [-1, 1]) {
        const shutter = MeshBuilder.CreateBox(
          `win-shutter-${idx}-${side}`,
          { width: 0.48, height: h - 0.06, depth: 0.1 },
          this.scene,
        );
        shutter.position.set(
          x + cos * (side * shutterOffset),
          y,
          z - sin * (side * shutterOffset),
        );
        shutter.rotation.y = rotY;
        shutter.material = this.materials.get('woodDark');
        this.finalize(shutter, true);
      }
    });
  }

  private buildAwningsAndBeams(): void {
    // 1) Mid sol duvar üzerinde güneş tenteleri (sıcak kiremit & krem kumaş)
    this.createAwning('awning-mid-west-1', -10.1, 3.8, 3.8, 2.4, 4.4, 0, 0.28, this.materials.fabricTerracotta);
    this.createAwning('awning-mid-west-2', -10.1, 3.8, 8.8, 2.4, 3.8, 0, 0.28, this.materials.fabricCream);

    // 2) Mid kuzey geçit sol yanı tente
    this.createAwning('awning-mid-north', -6.8, 3.7, 12.1, 4.2, 2.2, Math.PI / 2, 0.26, this.materials.fabricBlue);

    // 3) Short geçidi üstünde gölge düşüren ahşap pergola kirişleri
    for (let i = 0; i < 4; i += 1) {
      const z = 0.5 + i * 2.8;
      const beam = MeshBuilder.CreateBox(
        `short-beam-${i}`,
        { width: 6.4, height: 0.2, depth: 0.22 },
        this.scene,
      );
      beam.position.set(12.2, 5.15, z);
      beam.material = this.materials.get('woodDark');
      this.finalize(beam, true);
    }

    // 4) A Long girişinde güneş tentesi
    this.createAwning('awning-along', 17.8, 4.2, -5.0, 2.6, 5.0, 0, -0.25, this.materials.fabricTerracotta);
  }

  private createAwning(
    id: string,
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    rotY: number,
    tiltZ: number,
    material: Material,
  ): void {
    const canopy = MeshBuilder.CreateBox(id, { width, height: 0.06, depth }, this.scene);
    canopy.position.set(x, y, z);
    canopy.rotation.y = rotY;
    canopy.rotation.z = tiltZ;
    canopy.material = material;
    this.finalize(canopy, true);

    // Kumaşı tutan iki ahşap destek direği
    for (const sign of [-1, 1]) {
      const spar = MeshBuilder.CreateBox(
        `${id}-spar-${sign}`,
        { width: width * 0.96, height: 0.1, depth: 0.1 },
        this.scene,
      );
      const dz = sign * (depth * 0.42);
      spar.position.set(
        x - Math.sin(rotY) * dz,
        y - 0.08,
        z + Math.cos(rotY) * dz,
      );
      spar.rotation.y = rotY;
      spar.rotation.z = tiltZ;
      spar.material = this.materials.get('woodDark');
      this.finalize(spar, true);
    }
  }

  private buildOverheadCables(): void {
    const spans: Array<[Vector3, Vector3]> = [
      [new Vector3(-11.2, 5.35, -7.5), new Vector3(15.2, 5.75, -4.5)],
      [new Vector3(-11.2, 5.35, 3.5), new Vector3(15.2, 5.75, 6.2)],
      [new Vector3(-11.2, 5.3, 12.8), new Vector3(8.5, 5.2, 13.2)],
    ];

    spans.forEach(([a, b], idx) => {
      const points: Vector3[] = [];
      const steps = 10;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const sag = Math.sin(t * Math.PI) * 0.72;
        points.push(
          new Vector3(
            a.x + (b.x - a.x) * t,
            a.y + (b.y - a.y) * t - sag,
            a.z + (b.z - a.z) * t,
          ),
        );
      }
      const tube = MeshBuilder.CreateTube(
        `power-cable-${idx}`,
        { path: points, radius: 0.028, tessellation: 5 },
        this.scene,
      );
      tube.material = this.materials.darkIron;
      this.finalize(tube, false);
    });
  }

  private buildTacticalProps(): void {
    // 1) Metal variller (kırmızı ve mavi endüstriyel yağ varilleri — Mirage havası)
    const barrels: Array<[number, number, number, boolean]> = [
      [-4.6, 0, -2.9, true],
      [-5.25, 0, -2.15, false],
      [4.2, 0, 2.6, false],
      [7.4, 0, -8.8, true],
      [-8.5, 0, 11.4, true],
      [18.2, 0, -8.5, false],
    ];
    barrels.forEach(([x, y, z, isRed], idx) => {
      const mat = isRed ? this.materials.barrelRed : this.materials.barrelBlue;
      const body = MeshBuilder.CreateCylinder(
        `barrel-${idx}`,
        { diameter: 0.68, height: 1.02, tessellation: 12 },
        this.scene,
      );
      body.position.set(x, y + 0.51, z);
      body.material = mat;
      this.finalize(body, true);

      // Varil üst ve orta metal çemberleri
      for (const ry of [0.28, 0.74]) {
        const ring = MeshBuilder.CreateCylinder(
          `barrel-ring-${idx}-${ry}`,
          { diameter: 0.71, height: 0.05, tessellation: 12 },
          this.scene,
        );
        ring.position.set(x, y + ry, z);
        ring.material = this.materials.darkIron;
        this.finalize(ring, false);
      }
    });

    // 2) Bariyer çevresinde yığılı kum torbaları (çarpışmasız görsel zenginlik)
    const sandbags: Array<[number, number, number, number]> = [
      [-1.05, 0.16, -2.15, 0.24],
      [-1.15, 0.44, -2.2, 0.18],
      [-4.1, 0.16, -1.75, -0.35],
      [6.4, 0.16, 12.6, 0.12],
      [7.15, 0.16, 12.7, -0.08],
      [6.75, 0.42, 12.65, 0.05],
    ];
    sandbags.forEach(([x, y, z, rotY], idx) => {
      const bag = MeshBuilder.CreateBox(
        `sandbag-${idx}`,
        { width: 0.76, height: 0.28, depth: 0.42 },
        this.scene,
      );
      bag.position.set(x, y, z);
      bag.rotation.y = rotY;
      bag.material = this.materials.get('woodCrate');
      this.finalize(bag, true);
    });
  }

  private buildDistantTownAndTrees(): void {
    // 1) Harita dışı uzak çöl şehri bina silüetleri (boşlukta yüzen kutu hissini yok eder)
    const buildings: Array<[number, number, number, number, number]> = [
      // Kuzey ufku (Mid kemerinin arkasından görünen çok katlı çöl evleri + kule)
      [-18, 44, 14, 13, 10],
      [-2, 46, 12, 15, 10],
      [14, 45, 15, 12, 11],
      [29, 44, 13, 14, 10],
      [5, 52, 4.6, 22, 4.6], // Uzak kule / minare silüeti
      // Batı ufku
      [-44, 12, 11, 13, 16],
      [-45, -10, 12, 11, 15],
      // Doğu ufku
      [44, 16, 11, 14, 15],
      [45, -8, 12, 12, 16],
      // Güney ufku
      [-16, -45, 14, 11, 10],
      [14, -46, 16, 12, 10],
    ];
    buildings.forEach(([x, z, w, h, d], idx) => {
      const bldg = MeshBuilder.CreateBox(
        `distant-bldg-${idx}`,
        { width: w, height: h, depth: d },
        this.scene,
      );
      bldg.position.set(x, h / 2, z);
      bldg.material = this.materials.distantBuilding;
      this.finalize(bldg, false);

      // Bina üstü parapet kenarı
      const rim = MeshBuilder.CreateBox(
        `distant-rim-${idx}`,
        { width: w + 0.4, height: 0.45, depth: d + 0.4 },
        this.scene,
      );
      rim.position.set(x, h + 0.22, z);
      rim.material = this.materials.get('trim');
      this.finalize(rim, false);
    });

    // 2) Duvar üstlerinden taşan çarpışmasız palmiye, zeytin ağaçları ve duvar üstü yeşillikleri
    const palms: Array<[number, number, number, number]> = [
      // [x, z, height, leanDir]
      [-14.6, 10.2, 8.2, 1], // Mid sol duvar arkasından avluya uzanan palmiye
      [-14.2, -7.2, 7.6, 1],
      [18.2, 12.8, 8.6, -1], // Sağ duvar arkasından taşan palmiye
      [-6.8, 19.6, 8.8, 0.5], // Mid kemer arkasından görünen yeşil tepe
      [8.2, 20.8, 9.2, -0.5],
      [28.0, 35.5, 9.5, -0.7],
      [-25.5, 35.8, 9.0, 0.7],
      [18.4, -5.8, 7.9, -1], // A Long duvarı üstünden sarkan palmiye
    ];
    palms.forEach(([x, z, height, leanDir], idx) => {
      const trunk = MeshBuilder.CreateCylinder(
        `palm-trunk-${idx}`,
        { diameterBottom: 0.52, diameterTop: 0.26, height, tessellation: 8 },
        this.scene,
      );
      trunk.position.set(x, height / 2, z);
      trunk.rotation.z = leanDir * 0.1;
      trunk.material = this.materials.palmTrunk;
      this.finalize(trunk, false);

      // Taç merkezi (gövde eğimine göre duvar üstüne doğru taşar)
      const topX = x - leanDir * height * 0.095;
      const topY = height + 0.15;

      // 6 adet yay şeklinde uzanan palmiye yaprağı (çarpışmasız, hafif gölge düşürür)
      const frondCount = 6;
      for (let f = 0; f < frondCount; f += 1) {
        const angle = (f / frondCount) * Math.PI * 2 + idx * 0.55;
        const frond = MeshBuilder.CreateBox(
          `palm-frond-${idx}-${f}`,
          { width: 0.52, height: 0.09, depth: 2.85 },
          this.scene,
        );
        frond.position.set(
          topX + Math.sin(angle) * 1.28,
          topY + 0.12 - (f % 2) * 0.16,
          z + Math.cos(angle) * 1.28,
        );
        frond.rotation.y = angle;
        frond.rotation.x = 0.28 + (f % 2) * 0.14;
        frond.material = f % 2 === 0 ? this.materials.foliage : this.materials.foliageLight;
        this.finalize(frond, true);
      }

      // Palmiye merkezi yumuşak yaprak kümesi
      const core = MeshBuilder.CreateIcoSphere(
        `palm-core-${idx}`,
        { radius: 0.85, subdivisions: 1 },
        this.scene,
      );
      core.position.set(topX, topY + 0.28, z);
      core.scaling.set(1.2, 0.72, 1.2);
      core.material = this.materials.foliageLight;
      this.finalize(core, true);
    });

    // 3) Duvar üstlerinden taşan zeytin ağacı ve Akdeniz çalı/sarmaşık kümeleri (tamamen çarpışmasız)
    const wallBushes: Array<[number, number, number, number, boolean]> = [
      // [x, y, z, radius, hasBlossom]
      [-11.4, 5.5, 1.2, 1.35, true],
      [-11.3, 5.35, 6.6, 1.2, false],
      [-11.4, 5.4, -10.8, 1.25, false],
      [15.4, 5.95, -1.8, 1.45, true],
      [15.3, 5.85, 7.6, 1.3, false],
      [-6.2, 5.55, 13.6, 1.35, true],
      [6.4, 5.55, 13.6, 1.25, false],
      [-18.5, 5.8, 32.0, 1.5, false],
      [23.5, 5.9, 32.0, 1.45, true],
    ];
    wallBushes.forEach(([x, y, z, radius, hasBlossom], idx) => {
      const mainCluster = MeshBuilder.CreateIcoSphere(
        `wall-foliage-${idx}`,
        { radius, subdivisions: 1 },
        this.scene,
      );
      mainCluster.position.set(x, y, z);
      mainCluster.scaling.set(1.3, 0.78, 1.25);
      mainCluster.material = idx % 2 === 0 ? this.materials.foliage : this.materials.foliageLight;
      this.finalize(mainCluster, true);

      // Duvar kenarından hafifçe sarkan alt yaprak kümesi
      const overhang = MeshBuilder.CreateIcoSphere(
        `wall-foliage-drop-${idx}`,
        { radius: radius * 0.68, subdivisions: 1 },
        this.scene,
      );
      overhang.position.set(
        x + (x < 0 ? 0.55 : -0.55),
        y - 0.55,
        z + (idx % 2 === 0 ? 0.45 : -0.45),
      );
      overhang.scaling.set(1.1, 0.85, 1.1);
      overhang.material = idx % 2 === 0 ? this.materials.foliageLight : this.materials.foliage;
      this.finalize(overhang, true);

      if (hasBlossom) {
        const blossom = MeshBuilder.CreateIcoSphere(
          `wall-foliage-blossom-${idx}`,
          { radius: radius * 0.42, subdivisions: 1 },
          this.scene,
        );
        blossom.position.set(x + (x < 0 ? 0.42 : -0.42), y + 0.12, z + 0.35);
        blossom.scaling.set(1.2, 0.7, 1.1);
        blossom.material = this.materials.foliageAccent;
        this.finalize(blossom, false);
      }
    });
  }

  private finalize(mesh: Mesh, castShadow: boolean): void {
    mesh.receiveShadows = true;
    mesh.checkCollisions = false;
    mesh.isPickable = false;
    if (castShadow) {
      this.shadowGenerator.addShadowCaster(mesh);
    }
    mesh.computeWorldMatrix(true);
    mesh.freezeWorldMatrix();
    this.meshes.push(mesh);
  }
}
