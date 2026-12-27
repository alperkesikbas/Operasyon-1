import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { Scene } from '@babylonjs/core/scene';
import {
  ArchwayData,
  BoxBlockData,
  DESERT_MAP_DATA,
  DesertMapDefinition,
  MaterialKind,
} from '../data/desertMap.data';
import { buildArchGeometry } from './ArchGeometry';
import { MapDetailsBuilder } from './MapDetailsBuilder';
import { MaterialLibrary, WALL_AO_HEIGHT } from './MaterialLibrary';
import { computeWorldBoxUvs } from './WorldUvMapping';

type RgbTuple = [number, number, number];

function lerpRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/**
 * Yükseklik açısı (-1..1) ve güneşe yakınlığa (0..1) göre sıcak çöl ufku → berrak mavi gökyüzü rengi.
 */
function skyColorAt(elevation: number, sunDot: number): RgbTuple {
  const groundHaze: RgbTuple = [0.84, 0.74, 0.58];
  const horizonWarm: RgbTuple = [0.95, 0.87, 0.73];
  const lowSky: RgbTuple = [0.72, 0.85, 0.96];
  const midSky: RgbTuple = [0.4, 0.68, 0.95];
  const highSky: RgbTuple = [0.21, 0.51, 0.88];
  const zenith: RgbTuple = [0.14, 0.39, 0.79];

  let base: RgbTuple;
  if (elevation < 0) {
    base = lerpRgb(horizonWarm, groundHaze, Math.min(1, -elevation * 3.5));
  } else if (elevation < 0.09) {
    base = lerpRgb(horizonWarm, lowSky, elevation / 0.09);
  } else if (elevation < 0.25) {
    base = lerpRgb(lowSky, midSky, (elevation - 0.09) / 0.16);
  } else if (elevation < 0.58) {
    base = lerpRgb(midSky, highSky, (elevation - 0.25) / 0.33);
  } else {
    base = lerpRgb(highSky, zenith, (elevation - 0.58) / 0.42);
  }

  if (sunDot > 0 && elevation > -0.05) {
    const halo = Math.pow(sunDot, 14) * 0.28 + Math.pow(sunDot, 110) * 0.62;
    const sunColor: RgbTuple = [1.0, 0.96, 0.84];
    base = lerpRgb(base, sunColor, Math.min(1, halo));
  }
  return base;
}

/**
 * "Kum Hisarı" — Modüler 3 Koridorlu Taktiksel Çöl Haritası.
 * Poly Haven 1K PBR dokular, mimari detaylar (pervaz, kepenkli pencere, tente, varil,
 * palmiye ve uzak şehir silüetleri), güçlü çapraz güneş/gölge kontrastı ve hafif ACES bloom ile kurulur.
 */
export class DesertMapBuilder {
  public readonly camera: FreeCamera | null;
  public readonly mapData: DesertMapDefinition;

  private readonly scene: Scene;
  private readonly materials: MaterialLibrary;
  private readonly details: MapDetailsBuilder;
  private readonly meshes: Mesh[] = [];
  private readonly nodes: TransformNode[] = [];
  private readonly hemiLight: HemisphericLight;
  private readonly sunLight: DirectionalLight;
  private readonly shadowGenerator: ShadowGenerator;
  private envTexture: HDRCubeTexture | null = null;
  private pipeline: DefaultRenderingPipeline | null = null;
  private sceneReady = false;
  private desiredPostProcessing = false;
  private desiredSharpen = false;
  private disposed = false;

  constructor(
    scene: Scene,
    mapData: DesertMapDefinition = DESERT_MAP_DATA,
    createPreviewCamera: boolean = true,
  ) {
    this.scene = scene;
    this.mapData = mapData;
    this.materials = new MaterialLibrary(scene, mapData.groundSize);

    // Ufka doğru çok hafif sıcak kum pusu (FOGMODE_EXP2 — avlu içi net, ufuk yumuşak)
    scene.clearColor = new Color4(0.56, 0.74, 0.93, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.0042;
    scene.fogColor = new Color3(0.92, 0.85, 0.73);

    // CS2 tarzı temiz sinematik renk dengesi (ACES Tone Mapping)
    const imgProc = scene.imageProcessingConfiguration;
    imgProc.toneMappingEnabled = true;
    imgProc.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    imgProc.contrast = 1.2;
    imgProc.exposure = 1.02;

    // Poly Haven 1K açık gökyüzü HDRI ortam ışığı (PBR yansımalar + yumuşak gökyüzü dolgu ışığı)
    this.setupEnvironmentHdri(scene);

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

    // Gölgeli alanlar için serin gökyüzü mavisi + sıcak kum yansıması dolgu ışığı (HDRI ile dengeli)
    this.hemiLight = new HemisphericLight('desert-sky-light', new Vector3(0.2, 1, -0.15), scene);
    this.hemiLight.intensity = 0.44;
    this.hemiLight.diffuse = new Color3(0.68, 0.84, 1.0);
    this.hemiLight.groundColor = new Color3(0.56, 0.44, 0.3);
    this.hemiLight.specular = new Color3(0, 0, 0);

    // Güçlü, tam 40° yükseklik açılı çapraz sıcak çöl güneşi → belirgin ve keskin çapraz gölgeler
    const elevationRad = (40 * Math.PI) / 180;
    const azimuthRad = (-126 * Math.PI) / 180;
    const horiz = Math.cos(elevationRad);
    const sunDir = new Vector3(
      Math.cos(azimuthRad) * horiz,
      -Math.sin(elevationRad),
      Math.sin(azimuthRad) * horiz,
    ).normalize();
    this.sunLight = new DirectionalLight('desert-sun-light', sunDir, scene);
    this.sunLight.position = sunDir.scale(-75);
    this.sunLight.intensity = 3.35;
    this.sunLight.diffuse = new Color3(1.0, 0.91, 0.76);
    this.sunLight.specular = new Color3(1.0, 0.92, 0.78);
    this.sunLight.shadowOrthoScale = 0.06;
    this.sunLight.autoUpdateExtends = true;
    this.sunLight.autoCalcShadowZBounds = true;

    // 2048x2048 PCF keskin gölge haritası (statik harita için sahne hazır olunca 1 kez çizilir → 60 FPS mobil)
    this.shadowGenerator = new ShadowGenerator(2048, this.sunLight);
    this.shadowGenerator.usePercentageCloserFiltering = true;
    this.shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    this.shadowGenerator.bias = 0.0005;
    this.shadowGenerator.normalBias = 0.014;
    this.shadowGenerator.darkness = 0.06;
    this.shadowGenerator.transparencyShadow = false;

    this.details = new MapDetailsBuilder(
      scene,
      this.materials,
      this.shadowGenerator,
      (mesh, kind) => this.applyWorldUvs(mesh, kind),
    );

    this.buildSkyDome(scene);
    this.buildGround(scene);
    this.buildBlocks(scene);
    this.buildArches(scene);
    this.details.decorateWalls(this.mapData.blocks);
    this.details.buildAll();
    this.buildEdgeRubble(scene);
    this.buildDistantMountains(scene);

    scene.executeWhenReady(() => {
      if (this.disposed) {
        return;
      }
      this.sceneReady = true;
      const shadowMap = this.shadowGenerator.getShadowMap();
      if (shadowMap) {
        shadowMap.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        shadowMap.resetRefreshCounter();
      }
      this.syncPostProcessingPipeline();
    });
  }

  public getMeshCount(): number {
    return this.meshes.length + this.details.getMeshes().length;
  }

  /**
   * Güneş gölgelerini sahneyi yeniden yüklemeden açıp kapatır.
   */
  public setShadowsEnabled(enabled: boolean): void {
    if (this.disposed) {
      return;
    }
    this.sunLight.shadowEnabled = enabled;
  }

  /**
   * Post-processing (FXAA + Bloom) efektini sahneyi yeniden yüklemeden açıp kapatır.
   * Kapalıyken ve keskinleştirme de kapalıyken ara RTT boru hattı kapatılarak mobilde
   * doğrudan donanımsal keskin çizim yapılır (buğu/yumuşatma giderilir).
   */
  public setPostProcessingEnabled(enabled: boolean): void {
    if (this.disposed) {
      return;
    }
    this.desiredPostProcessing = enabled;
    this.syncPostProcessingPipeline();
  }

  /**
   * Kenar keskinleştirme (Sharpen) filtresini sahneyi yeniden yüklemeden açıp kapatır.
   */
  public setSharpenEnabled(enabled: boolean): void {
    if (this.disposed) {
      return;
    }
    this.desiredSharpen = enabled;
    this.syncPostProcessingPipeline();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.pipeline?.dispose();
    this.pipeline = null;
    if (this.envTexture) {
      if (this.scene.environmentTexture === this.envTexture) {
        this.scene.environmentTexture = null;
      }
      this.envTexture.dispose();
      this.envTexture = null;
    }
    this.details.dispose();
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

  private syncPostProcessingPipeline(): void {
    if (this.disposed || !this.sceneReady) {
      return;
    }
    const needsPipeline = this.desiredPostProcessing || this.desiredSharpen;
    if (!needsPipeline) {
      if (this.pipeline) {
        this.pipeline.dispose();
        this.pipeline = null;
      }
      return;
    }

    if (!this.pipeline && this.scene.cameras.length > 0) {
      try {
        const pipeline = new DefaultRenderingPipeline(
          'desert-post-pipeline',
          true,
          this.scene,
          this.scene.cameras,
        );
        pipeline.samples = 2;
        pipeline.bloomThreshold = 0.92;
        pipeline.bloomWeight = 0.12;
        pipeline.bloomKernel = 36;
        pipeline.bloomScale = 0.5;
        pipeline.imageProcessingEnabled = true;
        pipeline.imageProcessing.toneMappingEnabled = true;
        pipeline.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
        pipeline.imageProcessing.contrast = 1.2;
        pipeline.imageProcessing.exposure = 1.02;
        pipeline.sharpen.edgeAmount = 0.28;
        pipeline.sharpen.colorAmount = 1.0;
        this.pipeline = pipeline;
      } catch {
        // Desteklenmeyen ortamlarda sahne varsayılan imageProcessing ile devam eder
        return;
      }
    }

    if (this.pipeline) {
      this.pipeline.fxaaEnabled = this.desiredPostProcessing;
      this.pipeline.bloomEnabled = this.desiredPostProcessing;
      this.pipeline.sharpenEnabled = this.desiredSharpen;
    }
  }

  /**
   * Poly Haven 1K açık çöl gökyüzü HDRI dosyasını hafif IBL ortam ışığı olarak bağlar.
   * Yükleme başarısız olursa mevcut temiz degrade skybox + HemisphericLight ile sorunsuz devam eder.
   */
  private setupEnvironmentHdri(scene: Scene): void {
    try {
      const hdr = new HDRCubeTexture(
        './assets/hdri/syferfontein_1d_clear_puresky_1k.hdr',
        scene,
        256,
        false,
        true,
        false,
        true,
        undefined,
        () => {
          if (scene.environmentTexture === hdr) {
            scene.environmentTexture = null;
          }
          hdr.dispose();
          if (this.envTexture === hdr) {
            this.envTexture = null;
          }
        },
      );
      this.envTexture = hdr;
      scene.environmentTexture = hdr;
      scene.environmentIntensity = 0.72;
    } catch {
      // HDRI desteklenmeyen/çevrimdışı test ortamlarında degrade skybox ile devam
      this.envTexture = null;
    }
  }

  /**
   * Sıcak ufuk geçişli açık mavi çöl gökyüzü kubbesi.
   * Renkler her köşe noktasının yüksekliğine (elevation) göre hesaplanır:
   * ufuk = sıcak kum beji, yukarı çıktıkça açık mavi → derin gök mavisi.
   */
  private buildSkyDome(scene: Scene): void {
    const sky = MeshBuilder.CreateSphere(
      'desert-sky-dome',
      { diameter: 340, segments: 24, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    const positions = sky.getVerticesData(VertexBuffer.PositionKind);
    if (positions) {
      const toSun = this.sunLight.direction.scale(-1).normalize();
      const count = positions.length / 3;
      const colors = new Float32Array(count * 4);
      for (let i = 0; i < count; i += 1) {
        const vx = (positions[i * 3] ?? 0) / 170;
        const vy = (positions[i * 3 + 1] ?? 0) / 170;
        const vz = (positions[i * 3 + 2] ?? 0) / 170;
        const sunDot = Math.max(0, vx * toSun.x + vy * toSun.y + vz * toSun.z);
        const c = skyColorAt(vy, sunDot);
        colors[i * 4] = c[0];
        colors[i * 4 + 1] = c[1];
        colors[i * 4 + 2] = c[2];
        colors[i * 4 + 3] = 1;
      }
      sky.setVerticesData(VertexBuffer.ColorKind, colors);
    }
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
      this.applyWorldUvs(rock, 'sandstoneDark');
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
    mainGround.isPickable = true;
    mainGround.computeWorldMatrix(true);
    mainGround.refreshBoundingInfo(true);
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
    outerDesert.isPickable = true;
    outerDesert.computeWorldMatrix(true);
    outerDesert.refreshBoundingInfo(true);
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
    this.applyWorldUvs(mesh, block.material);
    mesh.receiveShadows = true;
    mesh.checkCollisions = block.collidable ?? true;
    mesh.isPickable = true;

    if (block.castShadow !== false) {
      this.shadowGenerator.addShadowCaster(mesh);
    }

    mesh.computeWorldMatrix(true);
    mesh.refreshBoundingInfo(true);
    mesh.freezeWorldMatrix();
    this.meshes.push(mesh);

    if (block.material === 'concrete' && block.size.height <= 2.0) {
      this.details.decorateConcreteBarrier(block);
    }
  }

  /**
   * Duvar/taş kutuların UV'lerini kendi metre boyutlarına göre dinamik ölçekler
   * (uzun duvarlarda yatay sünmeyi önler) ve uv2 kanalına duvar dibi AO gradyanını yazar.
   */
  private applyWorldUvs(mesh: Mesh, material: MaterialKind): void {
    const metersPerTile = this.materials.getWorldTileMeters(material);
    if (metersPerTile === null) {
      return;
    }
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
    if (!positions || !normals) {
      return;
    }
    const { uvs, uvs2 } = computeWorldBoxUvs(positions, normals, {
      metersPerTile,
      offsetX: mesh.position.x,
      offsetY: mesh.position.y,
      offsetZ: mesh.position.z,
      aoHeight: WALL_AO_HEIGHT,
    });
    mesh.setVerticesData(VertexBuffer.UVKind, uvs);
    mesh.setVerticesData(VertexBuffer.UV2Kind, uvs2);
  }

  private buildArches(scene: Scene): void {
    for (const arch of this.mapData.arches) {
      this.createArchway(scene, arch);
    }
  }

  /**
   * Tek parça temiz taş kemer (iki sütun + yarım daire/elips kavisli üst taş gövde + üst korniş).
   * Ayrı ayrı döndürülmüş kemer taşları yerine kapalı katı profil üretildiği için
   * kapıların ve orta geçidin üzerinde hiçbir taş yamulmaz veya havada dağılmaz.
   */
  private createArchway(scene: Scene, arch: ArchwayData): void {
    const stoneMat = this.materials.get('sandstone');
    const trimMat = this.materials.get('trim');
    const metersPerTile = this.materials.getWorldTileMeters('sandstone') ?? 3.0;

    const springY = Math.max(2.6, arch.pillarHeight - 0.55);
    const rise = Math.min(1.25, arch.openingWidth * 0.22);
    const topY = springY + rise + 0.65;
    const rotY = arch.rotationY ?? 0;

    const geo = buildArchGeometry({
      openingWidth: arch.openingWidth,
      pillarWidth: arch.pillarWidth,
      depth: arch.depth,
      springY,
      rise,
      topY,
      segments: 16,
      metersPerTile,
      aoHeight: WALL_AO_HEIGHT,
    });

    const archBody = new Mesh(`${arch.id}-body`, scene);
    const vertexData = new VertexData();
    vertexData.positions = geo.positions;
    vertexData.normals = geo.normals;
    vertexData.uvs = geo.uvs;
    vertexData.uvs2 = geo.uvs2;
    vertexData.indices = geo.indices;
    vertexData.applyToMesh(archBody);

    archBody.position.set(arch.position.x, arch.position.y, arch.position.z);
    archBody.rotation.y = rotY;
    archBody.material = stoneMat;
    this.finalizeArchPiece(archBody, true);

    // Kemer üstü keskin taş korniş şeridi
    const totalWidth = arch.openingWidth + arch.pillarWidth * 2;
    const corniceHeight = 0.28;
    const cornice = MeshBuilder.CreateBox(
      `${arch.id}-cornice`,
      { width: totalWidth + 0.32, height: corniceHeight, depth: arch.depth + 0.24 },
      scene,
    );
    cornice.position.set(arch.position.x, arch.position.y + topY + corniceHeight / 2, arch.position.z);
    cornice.rotation.y = rotY;
    cornice.material = trimMat;
    this.applyWorldUvs(cornice, 'trim');
    this.finalizeArchPiece(cornice, false);
  }

  private finalizeArchPiece(mesh: Mesh, collidable: boolean): void {
    mesh.receiveShadows = true;
    mesh.checkCollisions = collidable;
    mesh.isPickable = true;
    this.shadowGenerator.addShadowCaster(mesh);
    mesh.computeWorldMatrix(true);
    mesh.refreshBoundingInfo(true);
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
