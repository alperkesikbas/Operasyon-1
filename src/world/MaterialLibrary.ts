import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import { MaterialKind } from '../data/desertMap.data';
import { TextureFactory } from './TextureFactory';

/**
 * Dünya ölçekli UV kullanan (sünmeyen) duvar ve zemin malzemeleri (1 doku = metre).
 * Bu malzemeler duvar dibinde ikinci UV kanalından (uv2) sahte AO tozu da okur.
 */
export const WORLD_MAPPED_TILE_METERS: Partial<Record<MaterialKind, number>> = {
  sandstone: 3.2,
  sandstoneDark: 2.8,
  trim: 2.4,
  plaster: 3.6,
  concrete: 2.4,
  cobblestone: 2.8,
};

/** Duvar dibindeki toz/kararma şeridinin yüksekliği (m) */
export const WALL_AO_HEIGHT = 1.4;

interface FilePbrTextureSet {
  albedo: Texture;
  normal: Texture;
  arm: Texture;
}

/**
 * Önbellekli (cached) PBR malzeme kütüphanesi:
 * - Poly Haven 1K JPG PBR dokuları: yellow_stone_wall, yellow_plaster, sand_01,
 *   weathered_planks, concrete ve cobblestone_pavement.
 * - Ek mimari detay malzemeleri: güneş tenteleri, metal variller, kum torbaları,
 *   palmiye yaprakları, kablolar, uyarı şeridi ve uzak çöl şehri silüetleri.
 */
export class MaterialLibrary {
  public readonly ground: PBRMaterial;
  public readonly mountain: PBRMaterial;
  public readonly skyDome: StandardMaterial;

  // Mimari zenginleştirme malzemeleri
  public readonly fabricTerracotta: PBRMaterial;
  public readonly fabricCream: PBRMaterial;
  public readonly fabricBlue: PBRMaterial;
  public readonly barrelRed: PBRMaterial;
  public readonly barrelBlue: PBRMaterial;
  public readonly sandbag: PBRMaterial;
  public readonly foliage: PBRMaterial;
  public readonly foliageLight: PBRMaterial;
  public readonly foliageAccent: PBRMaterial;
  public readonly palmTrunk: PBRMaterial;
  public readonly darkIron: PBRMaterial;
  public readonly hazardStripe: PBRMaterial;
  public readonly distantBuilding: PBRMaterial;

  private readonly factory: TextureFactory;
  private readonly cache = new Map<MaterialKind, PBRMaterial>();
  private readonly loadedTextures: Texture[] = [];
  private readonly extraMaterials: PBRMaterial[] = [];
  private readonly wallAo: DynamicTexture;
  private disposed = false;

  constructor(scene: Scene, groundSize: number = 80) {
    this.factory = new TextureFactory(scene);
    this.wallAo = this.factory.createAoGradientTexture('wall-ao-gradient');

    // Poly Haven 1K JPG PBR doku setleri (yerel public/assets/textures/)
    const groundTiles = Math.max(1, Math.round(groundSize / 4.2));
    const sandSet = this.loadPolyHavenSet(scene, 'sand_01', groundTiles, groundTiles);
    const stoneSet = this.loadPolyHavenSet(scene, 'yellow_stone_wall', 1, 1);
    const plasterSet = this.loadPolyHavenSet(scene, 'yellow_plaster', 1, 1);
    const woodSet = this.loadPolyHavenSet(scene, 'weathered_planks', 1, 1);
    const concreteSet = this.loadPolyHavenSet(scene, 'concrete', 1, 1);
    const cobbleSet = this.loadPolyHavenSet(scene, 'cobblestone_pavement', 1, 1);

    // Çöl zemini (sand_01)
    this.ground = this.buildFilePbr(
      'pbr-desert-ground',
      scene,
      sandSet,
      new Color3(1.06, 1.0, 0.92),
      0.94,
      0.0,
      0.7,
      true,
    );

    // Uzak dağlar
    this.mountain = new PBRMaterial('pbr-desert-mountain', scene);
    this.mountain.albedoColor = new Color3(0.76, 0.62, 0.46);
    this.mountain.roughness = 0.96;
    this.mountain.metallic = 0.0;

    // Gökyüzü kubbesi (renkler mesh köşe renklerinden gelir)
    this.skyDome = new StandardMaterial('mat-sky-dome', scene);
    this.skyDome.disableLighting = true;
    this.skyDome.emissiveColor = new Color3(1, 1, 1);
    this.skyDome.diffuseColor = new Color3(0, 0, 0);
    this.skyDome.specularColor = new Color3(0, 0, 0);
    this.skyDome.backFaceCulling = false;
    this.skyDome.fogEnabled = false;

    // Taş kemerler, alt süpürgelik, köşe sütunlar ve kornişler (yellow_stone_wall)
    this.cache.set(
      'sandstone',
      this.buildFilePbr(
        'pbr-sandstone',
        scene,
        stoneSet,
        new Color3(1.05, 1.0, 0.94),
        1.0,
        0.0,
        1.15,
        false,
      ),
    );
    this.cache.set(
      'sandstoneDark',
      this.buildFilePbr(
        'pbr-sandstone-dark',
        scene,
        stoneSet,
        new Color3(0.84, 0.77, 0.69),
        1.0,
        0.0,
        1.15,
        false,
      ),
    );
    this.cache.set(
      'trim',
      this.buildFilePbr(
        'pbr-trim',
        scene,
        stoneSet,
        new Color3(0.96, 0.9, 0.82),
        1.0,
        0.0,
        1.0,
        false,
      ),
    );

    // Ana ve üst duvarlar: sıcak Mirage tarzı sarı/krem sıva (yellow_plaster)
    this.cache.set(
      'plaster',
      this.buildFilePbr(
        'pbr-plaster',
        scene,
        plasterSet,
        new Color3(1.16, 1.08, 0.94),
        0.96,
        0.0,
        0.85,
        false,
      ),
    );

    // Beton bariyerler (Poly Haven concrete)
    this.cache.set(
      'concrete',
      this.buildFilePbr(
        'pbr-concrete',
        scene,
        concreteSet,
        new Color3(1.05, 1.03, 0.99),
        0.94,
        0.0,
        0.9,
        false,
      ),
    );

    // Rampalar, yüksek yürüme platformları ve kaldırımlar (cobblestone_pavement)
    this.cache.set(
      'cobblestone',
      this.buildFilePbr(
        'pbr-cobblestone',
        scene,
        cobbleSet,
        new Color3(1.1, 1.02, 0.9),
        0.96,
        0.0,
        1.15,
        false,
      ),
    );

    // Ahşap kasalar: metallic=0 ve sıcak güneşli parlaklık (zifiri siyah görünüm giderildi)
    this.cache.set(
      'woodCrate',
      this.buildFilePbr(
        'pbr-wood-crate',
        scene,
        woodSet,
        new Color3(2.45, 2.02, 1.5),
        0.86,
        0.0,
        1.05,
        false,
      ),
    );
    this.cache.set(
      'woodDark',
      this.buildFilePbr(
        'pbr-wood-dark',
        scene,
        woodSet,
        new Color3(1.55, 1.26, 0.96),
        0.88,
        0.0,
        1.05,
        false,
      ),
    );

    this.cache.set('siteA', this.buildSiteSignPbr('pbr-site-a', scene, 'A', '#b83227'));
    this.cache.set('siteB', this.buildSiteSignPbr('pbr-site-b', scene, 'B', '#2a5d8f'));

    // Dünya ölçekli duvar/zemin malzemelerine duvar dibi toz/AO gradyanı (uv2) bağla
    for (const [kind, meters] of Object.entries(WORLD_MAPPED_TILE_METERS)) {
      const mat = this.cache.get(kind as MaterialKind);
      if (mat && meters !== undefined) {
        mat.ambientTexture = this.wallAo;
        mat.ambientTextureStrength = 0.9;
        mat.ambientTextureImpactOnAnalyticalLights = 0.78;
      }
    }

    // Mimari zenginleştirme malzemeleri
    this.fabricTerracotta = this.createSimplePbr('pbr-fabric-terracotta', scene, new Color3(0.68, 0.28, 0.18), 0.0, 0.92, true);
    this.fabricCream = this.createSimplePbr('pbr-fabric-cream', scene, new Color3(0.88, 0.81, 0.66), 0.0, 0.92, true);
    this.fabricBlue = this.createSimplePbr('pbr-fabric-blue', scene, new Color3(0.22, 0.39, 0.56), 0.0, 0.9, true);
    this.barrelRed = this.createSimplePbr('pbr-barrel-red', scene, new Color3(0.62, 0.18, 0.14), 0.55, 0.42, false);
    this.barrelBlue = this.createSimplePbr('pbr-barrel-blue', scene, new Color3(0.18, 0.34, 0.52), 0.55, 0.44, false);
    this.sandbag = this.createSimplePbr('pbr-sandbag', scene, new Color3(0.68, 0.59, 0.44), 0.0, 0.95, false);
    this.foliage = this.createSimplePbr('pbr-foliage', scene, new Color3(0.22, 0.43, 0.18), 0.0, 0.84, true);
    this.foliageLight = this.createSimplePbr('pbr-foliage-light', scene, new Color3(0.35, 0.54, 0.23), 0.0, 0.8, true);
    this.foliageAccent = this.createSimplePbr('pbr-foliage-accent', scene, new Color3(0.66, 0.24, 0.34), 0.0, 0.86, true);
    this.palmTrunk = this.createSimplePbr('pbr-palm-trunk', scene, new Color3(0.42, 0.31, 0.2), 0.0, 0.92, false);
    this.darkIron = this.createSimplePbr('pbr-dark-iron', scene, new Color3(0.16, 0.17, 0.19), 0.75, 0.45, false);
    this.distantBuilding = this.createSimplePbr('pbr-distant-building', scene, new Color3(0.85, 0.75, 0.58), 0.0, 0.94, false);
    this.hazardStripe = this.buildHazardStripePbr(scene);
  }

  public getWorldTileMeters(kind: MaterialKind): number | null {
    return WORLD_MAPPED_TILE_METERS[kind] ?? null;
  }

  public get(kind: MaterialKind): PBRMaterial {
    const mat = this.cache.get(kind);
    if (!mat) {
      throw new Error(`Önbellekte bulunmayan malzeme: ${kind}`);
    }
    return mat;
  }

  public getCachedMaterialCount(): number {
    return this.cache.size + 3 + this.extraMaterials.length;
  }

  public getTextureCount(): number {
    return this.factory.getTextureCount() + this.loadedTextures.length;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.ground.dispose();
    this.mountain.dispose();
    this.skyDome.dispose();
    for (const mat of this.cache.values()) {
      mat.dispose();
    }
    this.cache.clear();
    for (const mat of this.extraMaterials) {
      mat.dispose();
    }
    this.extraMaterials.length = 0;
    for (const tex of this.loadedTextures) {
      tex.dispose();
    }
    this.loadedTextures.length = 0;
    this.factory.dispose();
  }

  private loadPolyHavenSet(
    scene: Scene,
    folder: string,
    uScale: number,
    vScale: number,
  ): FilePbrTextureSet {
    const base = `./assets/textures/${folder}`;
    const albedo = this.loadTiledTexture(`${base}/diff.jpg`, scene, uScale, vScale);
    const normal = this.loadTiledTexture(`${base}/nor_gl.jpg`, scene, uScale, vScale);
    const arm = this.loadTiledTexture(`${base}/arm.jpg`, scene, uScale, vScale);
    return { albedo, normal, arm };
  }

  private loadTiledTexture(
    url: string,
    scene: Scene,
    uScale: number,
    vScale: number,
  ): Texture {
    const tex = new Texture(url, scene, false, true);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = uScale;
    tex.vScale = vScale;
    tex.anisotropicFilteringLevel = 8;
    this.loadedTextures.push(tex);
    return tex;
  }

  private buildFilePbr(
    name: string,
    scene: Scene,
    set: FilePbrTextureSet,
    tint: Color3,
    roughness: number,
    metallic: number,
    bumpLevel: number,
    useArmRedAsAo: boolean,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = set.albedo;
    mat.albedoColor = tint;
    mat.bumpTexture = set.normal;
    mat.bumpTexture.level = bumpLevel;
    // Poly Haven nor_gl (OpenGL formatı): Babylon.js PBR varsayılanıyla uyumludur
    mat.invertNormalMapX = false;
    mat.invertNormalMapY = false;
    mat.metallicTexture = set.arm;
    mat.useAmbientOcclusionFromMetallicTextureRed = useArmRedAsAo;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useMetallnessFromMetallicTextureBlue = true;
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.environmentIntensity = 0.55;
    return mat;
  }

  private createSimplePbr(
    name: string,
    scene: Scene,
    color: Color3,
    metallic: number,
    roughness: number,
    doubleSided: boolean,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoColor = color;
    mat.metallic = metallic;
    mat.roughness = roughness;
    mat.backFaceCulling = !doubleSided;
    mat.environmentIntensity = 0.5;
    this.extraMaterials.push(mat);
    return mat;
  }

  private buildHazardStripePbr(scene: Scene): PBRMaterial {
    const tex = new DynamicTexture('barrier-hazard-stripe', { width: 256, height: 64 }, scene, true);
    const ctx = tex.getContext();
    ctx.fillStyle = '#e5b324';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#1e2226';
    for (let x = -64; x < 320; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + 18, 64);
      ctx.lineTo(x + 42, 0);
      ctx.lineTo(x + 24, 0);
      ctx.closePath();
      ctx.fill();
    }
    tex.update();
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.loadedTextures.push(tex);

    const mat = new PBRMaterial('pbr-hazard-stripe', scene);
    mat.albedoTexture = tex;
    mat.roughness = 0.78;
    mat.metallic = 0.05;
    this.extraMaterials.push(mat);
    return mat;
  }

  private buildSiteSignPbr(
    name: string,
    scene: Scene,
    letter: string,
    accentHex: string,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = this.factory.createSiteSignTexture(`site-${letter}`, letter, accentHex);
    mat.roughness = 0.88;
    mat.metallic = 0.0;
    return mat;
  }
}
