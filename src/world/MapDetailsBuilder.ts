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
   * Duvar üst kenarlarına ince taş pervaz/bordür şeridi, duvar diplerine ve siper altlarına
   * yarı saydam temas gölgesi (Fake AO) şeritleri ekler.
   */
  public decorateWalls(blocks: readonly BoxBlockData[]): void {
    for (const block of blocks) {
      const isTilted = Boolean(block.rotationX || block.rotationZ);
      const topY = block.position.y + block.size.height / 2;
      const bottomY = block.position.y - block.size.height / 2;
      const isRoofSlab = block.size.width > 12 && block.size.depth > 12;

      // 1) Duvar üst kenarı taş pervaz / bordür şeridi (keskin duvar çizgisini yumuşatır)
      if (
        !isTilted &&
        !isRoofSlab &&
        block.size.height >= 1.0 &&
        (block.material === 'plaster' ||
          block.material === 'sandstone' ||
          block.material === 'sandstoneDark')
      ) {
        const rotY = block.rotationY ?? 0;

        // İnce girintili alt bordür şeridi
        const lipH = 0.1;
        const lip = MeshBuilder.CreateBox(
          `${block.id}-border-lip`,
          {
            width: block.size.width + 0.12,
            height: lipH,
            depth: block.size.depth + 0.12,
          },
          this.scene,
        );
        lip.position.set(block.position.x, topY - lipH * 0.3, block.position.z);
        lip.rotation.y = rotY;
        lip.material = this.materials.get('sandstoneDark');
        this.applyWorldUvs(lip, 'sandstoneDark');
        this.finalize(lip, false, true);

        // Üst taş pervaz / şapka (coping)
        const capH = block.size.height >= 4.5 ? 0.24 : 0.16;
        const cap = MeshBuilder.CreateBox(
          `${block.id}-coping`,
          {
            width: block.size.width + 0.24,
            height: capH,
            depth: block.size.depth + 0.24,
          },
          this.scene,
        );
        cap.position.set(block.position.x, topY + capH / 2, block.position.z);
        cap.rotation.y = rotY;
        cap.material = this.materials.get('trim');
        this.applyWorldUvs(cap, 'trim');
        this.finalize(cap, true, true);

        // Yüksek sıvalı duvarlarda alt taş süpürgelik (plinth)
        if (block.material === 'plaster' && block.size.height >= 4.5 && !block.rotationY) {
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
          this.finalize(plinth, false, true);
        }
      }

      // 2) Zeminle temas eden duvar dipleri ve siper/kasa altlarına yarı saydam temas gölgesi (Fake AO)
      if (!isTilted && !isRoofSlab && bottomY <= 0.12) {
        if (block.material === 'concrete' || block.material === 'woodCrate') {
          this.addCoverContactAo(
            `${block.id}-ao`,
            block.position.x,
            block.position.z,
            block.size.width + 0.85,
            block.size.depth + 0.85,
            block.rotationY ?? 0,
            Math.max(0.014, bottomY + 0.014),
          );
        } else if (
          !block.rotationY &&
          block.size.height >= 1.2 &&
          (block.material === 'plaster' ||
            block.material === 'sandstone' ||
            block.material === 'sandstoneDark' ||
            block.material === 'trim')
        ) {
          this.addWallBaseContactAo(block);
        }
      }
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
    this.finalize(foot, true, true);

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
    this.finalize(topCap, true, true, true);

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
    this.finalize(stripe, false, true);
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
      this.finalize(col, true, true, true);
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
      this.finalize(recess, false, true);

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
      this.finalize(sill, true, true);

      const header = MeshBuilder.CreateBox(
        `win-header-${idx}`,
        { width: w + 0.3, height: 0.18, depth: 0.28 },
        this.scene,
      );
      header.position.set(x, y + h / 2 + 0.09, z);
      header.rotation.y = rotY;
      header.material = this.materials.get('trim');
      this.applyWorldUvs(header, 'trim');
      this.finalize(header, true, true);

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
        this.finalize(shutter, true, true);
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
      this.finalize(beam, true, true);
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
    this.finalize(canopy, true, true);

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
      this.finalize(spar, true, true);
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
      this.finalize(body, true, true, true);

      // Varil alt temas gölgesi (Fake AO)
      this.addCoverContactAo(`barrel-ao-${idx}`, x, z, 1.12, 1.12, 0, y + 0.015);

      // Varil üst ve orta metal çemberleri
      for (const ry of [0.28, 0.74]) {
        const ring = MeshBuilder.CreateCylinder(
          `barrel-ring-${idx}-${ry}`,
          { diameter: 0.71, height: 0.05, tessellation: 12 },
          this.scene,
        );
        ring.position.set(x, y + ry, z);
        ring.material = this.materials.darkIron;
        this.finalize(ring, false, true);
      }
    });

    // 2) Bariyer çevresinde yığılı ahşap sandık siperleri (mermiyi durdurur)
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
      this.finalize(bag, true, true);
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

    // 2) Hafif kavisli, kabuk bump'lı palmiyeler (7-9 kıvrımlı, şeffaf tırtıklı yapraklı dal)
    const palms: Array<[number, number, number, number, number]> = [
      // [x, z, height, leanX, leanZ]
      [-14.6, 10.2, 8.2, 1.25, -0.35],
      [-14.2, -7.2, 7.6, 1.15, 0.3],
      [18.2, 12.8, 8.6, -1.3, -0.25],
      [-6.8, 19.6, 8.8, 0.75, -0.9],
      [8.2, 20.8, 9.2, -0.8, -0.85],
      [28.0, 35.5, 9.5, -1.0, -1.1],
      [-25.5, 35.8, 9.0, 1.05, -1.0],
      [18.4, -5.8, 7.9, -1.25, 0.25],
    ];
    palms.forEach(([x, z, height, leanX, leanZ], idx) => {
      this.buildCurvedPalmTree(idx, x, z, height, leanX, leanZ);
    });

    // 3) Kısa dallı + çapraz alpha-cutout yaprak kartlı Akdeniz ağaçları/çalıları (köşeli küreler kaldırıldı)
    const wallBushes: Array<[number, number, number, number, boolean]> = [
      // [x, y, z, scale, hasBlossom]
      [-11.3, 5.45, 1.2, 1.18, true],
      [-11.2, 5.35, 6.6, 1.05, false],
      [-11.3, 5.4, -10.8, 1.1, false],
      [15.3, 5.9, -1.8, 1.25, true],
      [15.2, 5.8, 7.6, 1.12, false],
      [-6.2, 5.5, 13.5, 1.18, true],
      [6.4, 5.5, 13.5, 1.1, false],
      [-18.5, 5.75, 32.0, 1.28, false],
      [23.5, 5.85, 32.0, 1.24, true],
    ];
    wallBushes.forEach(([x, y, z, scale, hasBlossom], idx) => {
      this.buildMediterraneanBush(idx, x, y, z, scale, hasBlossom);
    });
  }

  /**
   * Hafif kavisli, yukarı incelen, kabuk bump dokulu gövde + yay şeklinde sarkan
   * 8-9 adet kıvrımlı ve şeffaf tırtıklı yapraklı palmiye dalı kurar.
   */
  private buildCurvedPalmTree(
    idx: number,
    x: number,
    z: number,
    height: number,
    leanX: number,
    leanZ: number,
  ): void {
    const trunkSteps = 9;
    const spine: Vector3[] = [];
    for (let i = 0; i <= trunkSteps; i += 1) {
      const t = i / trunkSteps;
      // Tabandan yukarı doğru yumuşak yay eğimi (S-benzeri doğal palmiye kıvrımı)
      const curve = Math.pow(t, 1.45);
      const sway = Math.sin(t * Math.PI) * 0.24;
      spine.push(
        new Vector3(
          x + leanX * curve + (leanX >= 0 ? sway : -sway) * 0.35,
          t * height,
          z + leanZ * curve,
        ),
      );
    }

    const trunk = MeshBuilder.CreateTube(
      `palm-trunk-${idx}`,
      {
        path: spine,
        radiusFunction: (_i: number, dist: number) => {
          const t = Math.min(1, dist / Math.max(0.1, height));
          // Kökte hafif şişkinlik, gövdede yukarı doğru incelme
          const rootFlare = Math.pow(1 - t, 5) * 0.14;
          return 0.25 * (1 - t * 0.44) + rootFlare;
        },
        tessellation: 10,
        cap: Mesh.CAP_END,
      },
      this.scene,
    );
    trunk.material = this.materials.palmTrunk;
    this.finalize(trunk, true, true);

    const crownPos = spine[spine.length - 1] ?? new Vector3(x, height, z);

    // Tepede lifli küçük dal bağlantı başlığı
    const crownBase = MeshBuilder.CreateCylinder(
      `palm-crownbase-${idx}`,
      { diameterBottom: 0.3, diameterTop: 0.2, height: 0.48, tessellation: 9 },
      this.scene,
    );
    crownBase.position.set(crownPos.x, crownPos.y + 0.14, crownPos.z);
    crownBase.material = this.materials.palmTrunk;
    this.finalize(crownBase, false);

    // 9 kıvrımlı, yay şeklinde sarkan palmiye dalı (6 uzun dış + 3 yüksek güneşli üst taç)
    const outerCount = 6;
    const innerCount = 3;

    for (let f = 0; f < outerCount; f += 1) {
      const yaw = (f / outerCount) * Math.PI * 2 + idx * 0.62;
      const length = 2.65 + (f % 2) * 0.42;
      const lift = 0.48 + (f % 3) * 0.12;
      const droop = 1.15 + (f % 2) * 0.35;
      const mat = f % 2 === 0 ? this.materials.palmFrond : this.materials.palmFrondSunlit;
      this.buildPalmFrondRibbon(
        `palm-frond-out-${idx}-${f}`,
        crownPos,
        yaw,
        length,
        lift,
        droop,
        1.15,
        mat,
      );
    }

    for (let f = 0; f < innerCount; f += 1) {
      const yaw = (f / innerCount) * Math.PI * 2 + idx * 0.9 + 0.45;
      const length = 2.05 + (f % 2) * 0.28;
      const lift = 0.92 + (f % 2) * 0.14;
      const droop = 0.45;
      this.buildPalmFrondRibbon(
        `palm-frond-top-${idx}-${f}`,
        crownPos,
        yaw,
        length,
        lift,
        droop,
        0.96,
        this.materials.palmFrondSunlit,
      );
    }
  }

  /**
   * Yay şeklinde yükselip aşağı sarkan, V-kesitli 3D şerit (Ribbon) palmiye dalı üretir.
   */
  private buildPalmFrondRibbon(
    name: string,
    origin: Vector3,
    yaw: number,
    length: number,
    lift: number,
    droop: number,
    width: number,
    material: Material,
  ): void {
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const segments = 6;
    const crossSections: Vector3[][] = [];

    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const horiz = t * length;
      // Parabolik yay: önce yukarı kalkar, sonra zarifçe aşağı sarkar
      const yOffset = Math.sin(t * Math.PI * 0.85) * lift - t * t * droop;
      const halfW = width * 0.5 * (0.45 + Math.sin(t * Math.PI) * 0.55);
      const vDrop = halfW * 0.24; // Doğal hafif V-katlanma hacmi

      const cx = origin.x + dirX * horiz;
      const cy = origin.y + 0.22 + yOffset;
      const cz = origin.z + dirZ * horiz;

      // Her satır enine (u: 0..1 sol->sağ), satırlar boyunca (v: 0..1 taban->uç) hizalanır
      crossSections.push([
        new Vector3(cx - rightX * halfW, cy - vDrop, cz - rightZ * halfW),
        new Vector3(cx, cy + vDrop * 0.35, cz),
        new Vector3(cx + rightX * halfW, cy - vDrop, cz + rightZ * halfW),
      ]);
    }

    const frond = MeshBuilder.CreateRibbon(
      name,
      {
        pathArray: crossSections,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      this.scene,
    );
    frond.material = material;
    // transparencyShadow=false olduğu için alpha-cutout dal düzlemleri kutu gölge bırakmaz
    this.finalize(frond, false);
  }

  /**
   * Kısa ahşap dallar + iç içe çapraz yerleştirilmiş renk varyasyonlu alpha-cutout
   * yaprak kümesi kartlarıyla doğal Akdeniz çalısı/ağacı kurar.
   */
  private buildMediterraneanBush(
    idx: number,
    x: number,
    y: number,
    z: number,
    scale: number,
    hasBlossom: boolean,
  ): void {
    const inwardX = x < 0 ? 1 : -1;

    // 1) Kısa odunsu dal iskeleti (3 dallı küçük kök/gövde)
    for (let b = 0; b < 3; b += 1) {
      const a = b * 2.1 + idx * 0.7;
      const branch = MeshBuilder.CreateTube(
        `bush-branch-${idx}-${b}`,
        {
          path: [
            new Vector3(x, y - 0.55, z),
            new Vector3(x + Math.cos(a) * 0.32 * scale, y - 0.12, z + Math.sin(a) * 0.32 * scale),
            new Vector3(
              x + Math.cos(a) * 0.65 * scale + inwardX * 0.22,
              y + 0.24 * scale,
              z + Math.sin(a) * 0.62 * scale,
            ),
          ],
          radius: 0.055 * scale,
          tessellation: 6,
        },
        this.scene,
      );
      branch.material = this.materials.palmTrunk;
      this.finalize(branch, false);
    }

    // 2) İç içe çapraz yerleştirilmiş 7 adet şeffaf yaprak kümesi kartı
    const cardSpecs: Array<[number, number, number, number, number, number]> = [
      // [ox, oy, oz, size, rotY, rotX]
      [0, 0.2, 0, 1.85, 0.2 + idx * 0.4, 0.08],
      [0, 0.22, 0, 1.8, 1.25 + idx * 0.4, -0.1],
      [0, 0.18, 0, 1.75, 2.3 + idx * 0.4, 0.14],
      [inwardX * 0.48, -0.18, 0.32, 1.48, 0.65 + idx * 0.3, 0.28],
      [inwardX * 0.42, -0.22, -0.35, 1.45, 2.0 + idx * 0.3, -0.24],
      [-inwardX * 0.25, 0.36, 0.24, 1.5, 0.95 + idx * 0.5, 0.22],
      [inwardX * 0.22, 0.42, -0.18, 1.4, 1.75 + idx * 0.5, -0.2],
    ];

    cardSpecs.forEach(([ox, oy, oz, size, rotY, rotX], cIdx) => {
      const card = MeshBuilder.CreatePlane(
        `bush-card-${idx}-${cIdx}`,
        { size: size * scale, sideOrientation: Mesh.DOUBLESIDE },
        this.scene,
      );
      card.position.set(x + ox * scale, y + oy * scale, z + oz * scale);
      card.rotation.set(rotX, rotY, (cIdx % 2 === 0 ? 1 : -1) * 0.12);

      if (hasBlossom && (cIdx === 3 || cIdx === 6)) {
        card.material = this.materials.bushCardBlossom;
      } else if ((cIdx + idx) % 2 === 0) {
        card.material = this.materials.bushCardDark;
      } else {
        card.material = this.materials.bushCardLight;
      }
      this.finalize(card, false);
    });
  }

  /**
   * Duvarların zeminle birleşen uzun kenarlarına ince yarı saydam temas gölgesi (Fake AO) şeritleri ekler.
   */
  private addWallBaseContactAo(block: BoxBlockData): void {
    const stripDepth = 0.68;
    const y = 0.015;
    const halfW = block.size.width / 2;
    const halfD = block.size.depth / 2;

    // Uzun kenar(lar) boyunca koyu kenar (v=1 / +Z) duvara yaslanacak şekilde ön ve arka AO şeritleri
    if (block.size.width >= block.size.depth) {
      const len = block.size.width + 0.3;
      this.createAoEdgeStrip(`${block.id}-ao-n`, block.position.x, y, block.position.z + halfD + stripDepth / 2, len, stripDepth, Math.PI);
      this.createAoEdgeStrip(`${block.id}-ao-s`, block.position.x, y, block.position.z - halfD - stripDepth / 2, len, stripDepth, 0);
    } else {
      const len = block.size.depth + 0.3;
      this.createAoEdgeStrip(`${block.id}-ao-e`, block.position.x + halfW + stripDepth / 2, y, block.position.z, len, stripDepth, -Math.PI / 2);
      this.createAoEdgeStrip(`${block.id}-ao-w`, block.position.x - halfW - stripDepth / 2, y, block.position.z, len, stripDepth, Math.PI / 2);
    }
  }

  private createAoEdgeStrip(
    name: string,
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    rotY: number,
  ): void {
    const strip = MeshBuilder.CreateGround(name, { width, height: depth }, this.scene);
    strip.position.set(x, y, z);
    strip.rotation.y = rotY;
    strip.material = this.materials.contactAoEdge;
    strip.receiveShadows = false;
    strip.checkCollisions = false;
    strip.isPickable = false;
    strip.computeWorldMatrix(true);
    strip.freezeWorldMatrix();
    this.meshes.push(strip);
  }

  private addCoverContactAo(
    name: string,
    x: number,
    z: number,
    width: number,
    depth: number,
    rotY: number,
    y: number,
  ): void {
    const apron = MeshBuilder.CreateGround(name, { width, height: depth }, this.scene);
    apron.position.set(x, y, z);
    apron.rotation.y = rotY;
    apron.material = this.materials.contactAoRect;
    apron.receiveShadows = false;
    apron.checkCollisions = false;
    apron.isPickable = false;
    apron.computeWorldMatrix(true);
    apron.freezeWorldMatrix();
    this.meshes.push(apron);
  }

  private finalize(
    mesh: Mesh,
    castShadow: boolean,
    pickable: boolean = false,
    collidable: boolean = false,
  ): void {
    mesh.receiveShadows = true;
    mesh.checkCollisions = collidable;
    mesh.isPickable = pickable;
    if (castShadow) {
      this.shadowGenerator.addShadowCaster(mesh);
    }
    mesh.computeWorldMatrix(true);
    mesh.refreshBoundingInfo(true);
    mesh.freezeWorldMatrix();
    this.meshes.push(mesh);
  }
}
