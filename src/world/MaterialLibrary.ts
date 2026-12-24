import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import { MaterialKind } from '../data/desertMap.data';
import { ProceduralPbrTextures, TextureFactory } from './TextureFactory';

/**
 * Dünya ölçekli UV kullanan (sünmeyen) duvar malzemeleri ve 1 doku tekrarının metre karşılığı.
 * Bu malzemeler duvar dibinde ikinci UV kanalından (uv2) sahte AO tozu da okur.
 * Ahşap kasa/kapı ve A/B tabelaları her yüzde tek panel gösterdiği için listede yoktur.
 */
export const WORLD_MAPPED_TILE_METERS: Partial<Record<MaterialKind, number>> = {
  sandstone: 3.2,
  sandstoneDark: 2.8,
  trim: 2.4,
  plaster: 3.8,
  concrete: 2.0,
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
 * - Taş duvar, sarı sıva, çöl zemini ve ahşap kasa/kapılar için Poly Haven 1K JPG PBR dokuları
 *   (Diffuse + nor_gl Normal Map + ARM [AO/Roughness/Metallic]) kullanılır.
 * - Beton siper, A/B site tabelaları ve duvar dibi AO gradyanı prosedürel olarak üretilir.
 * - Aynı dokular ve PBRMaterial örnekleri mesh'ler arasında paylaşılarak mobil bellek korunur.
 */
export class MaterialLibrary {
  public readonly ground: PBRMaterial;
  public readonly mountain: PBRMaterial;
  public readonly skyDome: StandardMaterial;

  private readonly factory: TextureFactory;
  private readonly cache = new Map<MaterialKind, PBRMaterial>();
  private readonly loadedTextures: Texture[] = [];
  private readonly wallAo: DynamicTexture;
  private disposed = false;

  constructor(scene: Scene, groundSize: number = 80) {
    this.factory = new TextureFactory(scene);
    this.wallAo = this.factory.createAoGradientTexture('wall-ao-gradient');

    // Poly Haven 1K PBR doku setleri (yerel public/assets/textures/ altından yüklenir)
    const groundTiles = Math.max(1, Math.round(groundSize / 4.5));
    const sandSet = this.loadPolyHavenSet(scene, 'sand_01', groundTiles, groundTiles);
    const stoneSet = this.loadPolyHavenSet(scene, 'yellow_stone_wall', 1, 1);
    const plasterSet = this.loadPolyHavenSet(scene, 'yellow_plaster', 1, 1);
    const woodSet = this.loadPolyHavenSet(scene, 'weathered_planks', 1, 1);

    // Çöl zemini (sand_01)
    this.ground = this.buildFilePbr(
      'pbr-desert-ground',
      scene,
      sandSet,
      new Color3(1.0, 0.97, 0.92),
      0.95,
      0.0,
      0.65,
      true,
    );

    // Uzak dağlar (hafif mat PBR)
    this.mountain = new PBRMaterial('pbr-desert-mountain', scene);
    this.mountain.albedoColor = new Color3(0.7, 0.57, 0.43);
    this.mountain.roughness = 0.96;
    this.mountain.metallic = 0.0;

    // Gökyüzü kubbesi: renkler mesh köşe renklerinden gelir (ışıktan etkilenmez)
    this.skyDome = new StandardMaterial('mat-sky-dome', scene);
    this.skyDome.disableLighting = true;
    this.skyDome.emissiveColor = new Color3(1, 1, 1);
    this.skyDome.diffuseColor = new Color3(0, 0, 0);
    this.skyDome.specularColor = new Color3(0, 0, 0);
    this.skyDome.backFaceCulling = false;
    this.skyDome.fogEnabled = false;

    // Taş duvarlar, koyu taş detaylar ve kornişler (yellow_stone_wall paylaşılır)
    this.cache.set(
      'sandstone',
      this.buildFilePbr(
        'pbr-sandstone',
        scene,
        stoneSet,
        new Color3(1.0, 0.98, 0.94),
        1.0,
        0.0,
        1.0,
        false,
      ),
    );
    this.cache.set(
      'sandstoneDark',
      this.buildFilePbr(
        'pbr-sandstone-dark',
        scene,
        stoneSet,
        new Color3(0.82, 0.76, 0.7),
        1.0,
        0.0,
        1.0,
        false,
      ),
    );
    this.cache.set(
      'trim',
      this.buildFilePbr(
        'pbr-trim',
        scene,
        stoneSet,
        new Color3(0.94, 0.89, 0.82),
        1.0,
        0.0,
        0.9,
        false,
      ),
    );

    // Sarı sıvalı duvarlar (yellow_plaster)
    this.cache.set(
      'plaster',
      this.buildFilePbr(
        'pbr-plaster',
        scene,
        plasterSet,
        new Color3(1.0, 0.98, 0.94),
        1.0,
        0.0,
        0.8,
        false,
      ),
    );

    // Beton siperler (prosedürel Sobel normal map)
    this.cache.set(
      'concrete',
      this.buildProceduralPbr(
        'pbr-concrete',
        scene,
        this.factory.createConcreteTextures('concrete', 606),
        0.88,
        0.0,
        0.6,
      ),
    );

    // Ahşap kasalar ve çift kapılar (weathered_planks paylaşılır)
    this.cache.set(
      'woodCrate',
      this.buildFilePbr(
        'pbr-wood-crate',
        scene,
        woodSet,
        new Color3(1.0, 0.94, 0.86),
        1.0,
        0.0,
        0.95,
        true,
      ),
    );
    this.cache.set(
      'woodDark',
      this.buildFilePbr(
        'pbr-wood-dark',
        scene,
        woodSet,
        new Color3(0.62, 0.54, 0.46),
        1.0,
        0.0,
        1.0,
        true,
      ),
    );

    // A ve B bölge tabelaları
    this.cache.set('siteA', this.buildSiteSignPbr('pbr-site-a', scene, 'A', '#b83227'));
    this.cache.set('siteB', this.buildSiteSignPbr('pbr-site-b', scene, 'B', '#2a5d8f'));

    // Dünya ölçekli duvar malzemelerine duvar dibi toz/AO gradyanı (uv2) bağla
    for (const [kind, meters] of Object.entries(WORLD_MAPPED_TILE_METERS)) {
      const mat = this.cache.get(kind as MaterialKind);
      if (mat && meters !== undefined) {
        mat.ambientTexture = this.wallAo;
        mat.ambientTextureStrength = 1.0;
        mat.ambientTextureImpactOnAnalyticalLights = 0.85;
      }
    }
  }

  /** Malzeme dünya ölçekli UV kullanıyorsa doku tekrar boyunu (m), aksi halde null döner. */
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
    return this.cache.size + 3; // ground, mountain, skyDome dahil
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
    mat.invertNormalMapX = false;
    mat.invertNormalMapY = false;
    mat.metallicTexture = set.arm;
    mat.useAmbientOcclusionFromMetallicTextureRed = useArmRedAsAo;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useMetallnessFromMetallicTextureBlue = true;
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.environmentIntensity = 0.65;
    return mat;
  }

  private buildProceduralPbr(
    name: string,
    scene: Scene,
    textures: ProceduralPbrTextures,
    roughness: number,
    metallic: number,
    bumpLevel: number,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = textures.albedo;
    mat.bumpTexture = textures.bump;
    mat.bumpTexture.level = bumpLevel;
    mat.metallicTexture = textures.metallicRoughness;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useMetallnessFromMetallicTextureBlue = true;
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.environmentIntensity = 0.65;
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
