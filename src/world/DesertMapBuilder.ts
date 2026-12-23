import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import {
  ArchwayData,
  BoxBlockData,
  DESERT_MAP_DATA,
  DesertMapDefinition,
} from '../data/desertMap.data';
import { MaterialLibrary } from './MaterialLibrary';

/**
 * "Kum Hisarı" — Modüler 3 Koridorlu Taktiksel Çöl Haritası.
 * Önbellekli PBR malzemeler, CS2 tarzı açılı güneş ışığı/gölge, gradyan gökyüzü kubbesi,
 * ACES tone mapping ve uzak çöl dağları ile haritayı kurar.
 */
export class DesertMapBuilder {
  public readonly camera: FreeCamera | null;
  public readonly mapData: DesertMapDefinition;

  private readonly materials: MaterialLibrary;
  private readonly meshes: Mesh[] = [];
  private readonly nodes: TransformNode[] = [];
  private readonly hemiLight: HemisphericLight;
  private readonly sunLight: DirectionalLight;
  private readonly shadowGenerator: ShadowGenerator;
  private disposed = false;

  constructor(
    scene: Scene,
    mapData: DesertMapDefinition = DESERT_MAP_DATA,
    createPreviewCamera: boolean = true,
  ) {
    this.mapData = mapData;
    this.materials = new MaterialLibrary(scene);

    // Sıcak çöl atmosferi ve uzak mesafe yumuşak çöl sisi
    scene.clearColor = new Color4(0.68, 0.79, 0.9, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.0046;
    scene.fogColor = new Color3(0.86, 0.78, 0.66);

    // CS2 tarzı temiz sinematik renk dengesi (ACES Tone Mapping)
    const imgProc = scene.imageProcessingConfiguration;
    imgProc.toneMappingEnabled = true;
    imgProc.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    imgProc.contrast = 1.15;
    imgProc.exposure = 1.08;

    if (createPreviewCamera) {
      this.camera = new FreeCamera('desert-preview-camera', new Vector3(-5.2, 3.6, -12.8), scene);
      this.camera.setTarget(new Vector3(4.5, 2.0, 12));
      this.camera.fov = 1.05;
      this.camera.minZ = 0.15;
      this.camera.maxZ = 380;
      scene.activeCamera = this.camera;
    } else {
      this.camera = null;
    }

    // Gölgelerin kararmaması için gökyüzü mavisi + sıcak kum yansıması dengesi
    this.hemiLight = new HemisphericLight('desert-sky-light', new Vector3(0.2, 1, -0.15), scene);
    this.hemiLight.intensity = 0.82;
    this.hemiLight.diffuse = new Color3(0.84, 0.91, 1.0);
    this.hemiLight.groundColor = new Color3(0.64, 0.52, 0.36);

    // Sıcak, açılı güneş ışığı (zeminde ve duvarlarda belirgin çapraz gölgeler)
    this.sunLight = new DirectionalLight('desert-sun-light', new Vector3(-0.62, -0.88, 0.48), scene);
    this.sunLight.position = new Vector3(42, 54, -32);
    this.sunLight.intensity = 2.6;
    this.sunLight.diffuse = new Color3(1.0, 0.93, 0.79);
    this.sunLight.specular = new Color3(0.95, 0.88, 0.74);

    // Mobil uyumlu yumuşak gölge haritası (1024px PCF)
    this.shadowGenerator = new ShadowGenerator(1024, this.sunLight);
    this.shadowGenerator.usePercentageCloserFiltering = true;
    this.shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_LOW;
    this.shadowGenerator.bias = 0.0008;
    this.shadowGenerator.normalBias = 0.02;
    this.shadowGenerator.darkness = 0.18;

    this.buildSkyDome(scene);
    this.buildGround(scene);
    this.buildBlocks(scene);
    this.buildArches(scene);
    this.buildEdgeRubble(scene);
    this.buildDistantMountains(scene);
  }

  public getMeshCount(): number {
    return this.meshes.length;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.shadowGenerator.dispose();
    this.sunLight.dispose();
    this.hemiLight.dispose();
    this.camera?.dispose();

    for (const mesh of this.meshes) {
      mesh.dispose();
    }
    this.meshes.length = 0;

    for (const node of this.nodes) {
      node.dispose();
    }
    this.nodes.length = 0;

    this.materials.dispose();
  }

  private buildSkyDome(scene: Scene): void {
    const sky = MeshBuilder.CreateSphere(
      'desert-sky-dome',
      { diameter: 340, segments: 14, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    sky.material = this.materials.skyDome;
    sky.infiniteDistance = true;
    sky.isPickable = false;
    sky.checkCollisions = false;
    sky.applyFog = false;
    this.meshes.push(sky);
  }

  private buildEdgeRubble(scene: Scene): void {
    // Duvar diplerinde hafif moloz/çakıl detayları (çarpışma ve hareket yolunu etkilemez)
    const stones: Array<[number, number, number, number]> = [
      [-9.8, -6.5, 0.45, 0.2],
      [-9.4, -5.8, 0.28, 0.14],
      [7.4, -7.2, 0.4, 0.18],
      [-5.6, 12.2, 0.5, 0.22],
      [6.2, 12.4, 0.36, 0.16],
      [17.8, -2.2, 0.42, 0.2],
      [-14.2, 15.0, 0.44, 0.18],
      [15.4, 24.0, 0.48, 0.22],
    ];
    const stoneMat = this.materials.get('sandstoneDark');
    stones.forEach(([x, z, w, h], idx) => {
      const rock = MeshBuilder.CreateBox(
        `edge-rubble-${idx}`,
        { width: w, height: h, depth: w * 0.78 },
        scene,
      );
      rock.position.set(x, h / 2, z);
      rock.rotation.y = idx * 0.85;
      rock.material = stoneMat;
      rock.receiveShadows = true;
      rock.isPickable = false;
      rock.checkCollisions = false;
      rock.freezeWorldMatrix();
      this.meshes.push(rock);
    });
  }

  private buildGround(scene: Scene): void {
    const mainGround = MeshBuilder.CreateGround(
      'desert-ground-main',
      { width: this.mapData.groundSize, height: this.mapData.groundSize },
      scene,
    );
    mainGround.material = this.materials.ground;
    mainGround.receiveShadows = true;
    mainGround.checkCollisions = true;
    mainGround.freezeWorldMatrix();
    this.meshes.push(mainGround);

    // Harita dışından ufka kadar uzanan geniş çöl ovası (gölge almaz, çok hafif)
    const outerDesert = MeshBuilder.CreateGround(
      'desert-ground-outer',
      { width: 420, height: 420 },
      scene,
    );
    outerDesert.position.y = -0.08;
    outerDesert.material = this.materials.mountain;
    outerDesert.freezeWorldMatrix();
    this.meshes.push(outerDesert);
  }

  private buildBlocks(scene: Scene): void {
    for (const block of this.mapData.blocks) {
      this.createBoxBlock(scene, block);
    }
  }

  private createBoxBlock(scene: Scene, block: BoxBlockData): void {
    const mesh = MeshBuilder.CreateBox(block.id, block.size, scene);
    mesh.position.set(block.position.x, block.position.y, block.position.z);

    if (block.rotationX !== undefined) {
      mesh.rotation.x = block.rotationX;
    }
    if (block.rotationY !== undefined) {
      mesh.rotation.y = block.rotationY;
    }
    if (block.rotationZ !== undefined) {
      mesh.rotation.z = block.rotationZ;
    }

    mesh.material = this.materials.get(block.material);
    mesh.receiveShadows = true;
    mesh.checkCollisions = block.collidable ?? true;

    if (block.castShadow !== false) {
      this.shadowGenerator.addShadowCaster(mesh);
    }

    mesh.freezeWorldMatrix();
    this.meshes.push(mesh);
  }

  private buildArches(scene: Scene): void {
    for (const arch of this.mapData.arches) {
      this.createArchway(scene, arch);
    }
  }

  /**
   * Eski Orta Doğu mimarisinden esinlenen düşük poligonlu modüler kemerli geçit.
   * İki taş sütun + kavisli üst taş kemer + üst korniş başlığından oluşur.
   */
  private createArchway(scene: Scene, arch: ArchwayData): void {
    const root = new TransformNode(arch.id, scene);
    root.position.set(arch.position.x, arch.position.y, arch.position.z);
    if (arch.rotationY !== undefined) {
      root.rotation.y = arch.rotationY;
    }
    this.nodes.push(root);

    const stoneMat = this.materials.get('sandstone');
    const trimMat = this.materials.get('trim');
    const halfSpan = arch.openingWidth / 2;
    const pillarOffsetX = halfSpan + arch.pillarWidth / 2;

    // Sol ve sağ taş sütunlar
    const leftPillar = MeshBuilder.CreateBox(
      `${arch.id}-pillar-l`,
      { width: arch.pillarWidth, height: arch.pillarHeight, depth: arch.depth },
      scene,
    );
    leftPillar.parent = root;
    leftPillar.position.set(-pillarOffsetX, arch.pillarHeight / 2, 0);
    leftPillar.material = stoneMat;
    this.finalizeArchPiece(leftPillar, true);

    const rightPillar = MeshBuilder.CreateBox(
      `${arch.id}-pillar-r`,
      { width: arch.pillarWidth, height: arch.pillarHeight, depth: arch.depth },
      scene,
    );
    rightPillar.parent = root;
    rightPillar.position.set(pillarOffsetX, arch.pillarHeight / 2, 0);
    rightPillar.material = stoneMat;
    this.finalizeArchPiece(rightPillar, true);

    // Kavisli kemer taşları (pürüzsüz Orta Doğu kemeri kavisi + kilit taşı)
    const archRise = Math.min(1.35, arch.openingWidth * 0.22);
    const segmentCount = 7;
    const segWidth = (arch.openingWidth / segmentCount) * 1.45;

    for (let i = 0; i < segmentCount; i += 1) {
      const t = (i + 0.5) / segmentCount; // 0..1
      const angle = Math.PI * (1 - t); // soldan sağa yay (PI .. 0)
      const segX = Math.cos(angle) * (halfSpan * 0.94);
      const segY = arch.pillarHeight - 0.15 + Math.sin(angle) * archRise;

      // Yayın teğet eğimi: dx/dt ~ sin(angle), dy/dt ~ cos(angle) * (archRise / halfSpan)
      const tangentAngle = Math.atan2(
        Math.cos(angle) * archRise,
        Math.sin(angle) * halfSpan,
      );

      const seg = MeshBuilder.CreateBox(
        `${arch.id}-voussoir-${i}`,
        { width: segWidth, height: 0.68, depth: arch.depth * 1.04 },
        scene,
      );
      seg.parent = root;
      seg.position.set(segX, segY, 0);
      seg.rotation.z = tangentAngle;
      seg.material = i === Math.floor(segmentCount / 2) ? trimMat : stoneMat;
      this.finalizeArchPiece(seg, false);
    }

    // Kemer üstü yatay taş duvar başlığı (spandrel + korniş)
    const totalWidth = arch.openingWidth + arch.pillarWidth * 2;
    const crownY = arch.pillarHeight + archRise + 0.28;
    const lintel = MeshBuilder.CreateBox(
      `${arch.id}-lintel`,
      { width: totalWidth, height: 0.85, depth: arch.depth },
      scene,
    );
    lintel.parent = root;
    lintel.position.set(0, crownY, 0);
    lintel.material = stoneMat;
    this.finalizeArchPiece(lintel, true);

    const cornice = MeshBuilder.CreateBox(
      `${arch.id}-cornice`,
      { width: totalWidth + 0.35, height: 0.26, depth: arch.depth + 0.28 },
      scene,
    );
    cornice.parent = root;
    cornice.position.set(0, crownY + 0.52, 0);
    cornice.material = trimMat;
    this.finalizeArchPiece(cornice, false);
  }

  private finalizeArchPiece(mesh: Mesh, collidable: boolean): void {
    mesh.receiveShadows = true;
    mesh.checkCollisions = collidable;
    this.shadowGenerator.addShadowCaster(mesh);
    mesh.computeWorldMatrix(true);
    mesh.freezeWorldMatrix();
    this.meshes.push(mesh);
  }

  /**
   * Haritanın dört bir yanında ufukta görünen düşük poligonlu çöl dağları ve yayvan mesa sırtları.
   */
  private buildDistantMountains(scene: Scene): void {
    const ridges: Array<{
      x: number;
      z: number;
      diameterBottom: number;
      diameterTop: number;
      height: number;
      tessellation: number;
    }> = [
      { x: -135, z: 175, diameterBottom: 150, diameterTop: 55, height: 26, tessellation: 7 },
      { x: -15, z: 195, diameterBottom: 185, diameterTop: 78, height: 32, tessellation: 8 },
      { x: 115, z: 180, diameterBottom: 165, diameterTop: 50, height: 28, tessellation: 7 },
      { x: 190, z: 65, diameterBottom: 155, diameterTop: 58, height: 24, tessellation: 7 },
      { x: 185, z: -75, diameterBottom: 160, diameterTop: 62, height: 22, tessellation: 7 },
      { x: -190, z: 45, diameterBottom: 160, diameterTop: 52, height: 26, tessellation: 7 },
      { x: -185, z: -90, diameterBottom: 150, diameterTop: 56, height: 22, tessellation: 7 },
      { x: 15, z: -195, diameterBottom: 190, diameterTop: 72, height: 24, tessellation: 8 },
    ];

    ridges.forEach((ridge, idx) => {
      const mesh = MeshBuilder.CreateCylinder(
        `desert-mountain-${idx}`,
        {
          diameterBottom: ridge.diameterBottom,
          diameterTop: ridge.diameterTop,
          height: ridge.height,
          tessellation: ridge.tessellation,
        },
        scene,
      );
      mesh.position.set(ridge.x, ridge.height / 2 - 1, ridge.z);
      mesh.rotation.y = idx * 0.7;
      mesh.material = this.materials.mountain;
      mesh.freezeWorldMatrix();
      this.meshes.push(mesh);
    });
  }
}
