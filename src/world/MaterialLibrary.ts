import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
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
  sandstone: 3.0,
  sandstoneDark: 2.6,
  trim: 2.0,
  plaster: 4.0,
  concrete: 2.0,
};

/** Duvar dibindeki toz/kararma şeridinin yüksekliği (m) */
export const WALL_AO_HEIGHT = 1.4;

/**
 * Önbellekli (cached) prosedürel PBR malzeme kütüphanesi.
 * Aynı PBRMaterial ve 512x512 dokular tüm harita mesh'leri arasında paylaşılarak
 * mobil bellek ve GPU maliyeti düşük tutulur.
 */
export class MaterialLibrary {
  public readonly ground: PBRMaterial;
  public readonly mountain: PBRMaterial;
  public readonly skyDome: StandardMaterial;

  private readonly factory: TextureFactory;
  private readonly cache = new Map<MaterialKind, PBRMaterial>();
  private readonly wallAo: DynamicTexture;
  private disposed = false;

  constructor(scene: Scene, groundSize: number = 80) {
    this.factory = new TextureFactory(scene);
    this.wallAo = this.factory.createAoGradientTexture('wall-ao-gradient');

    // Zemin PBR (yaklaşık 4 m'de bir tekrar eden ince taneli kum)
    const groundTiles = Math.max(1, Math.round(groundSize / 4));
    const groundTex = this.factory.createDesertGroundTextures('ground', 101, groundTiles);
    this.ground = this.buildPbr('pbr-desert-ground', scene, groundTex, 0.94, 0.0, 0.55);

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

    // Harita blokları PBR önbelleği
    this.cache.set(
      'sandstone',
      this.buildPbr(
        'pbr-sandstone',
        scene,
        this.factory.createSandstoneTextures('sandstone', [216, 189, 148], [150, 122, 88], 202, 8),
        0.88,
        0.0,
        0.9,
      ),
    );
    this.cache.set(
      'sandstoneDark',
      this.buildPbr(
        'pbr-sandstone-dark',
        scene,
        this.factory.createSandstoneTextures('sandstone-dark', [186, 154, 114], [122, 96, 66], 303, 7),
        0.9,
        0.0,
        0.9,
      ),
    );
    this.cache.set(
      'plaster',
      this.buildPbr(
        'pbr-plaster',
        scene,
        this.factory.createPlasterTextures('plaster', 404),
        0.9,
        0.0,
        0.6,
      ),
    );
    this.cache.set(
      'trim',
      this.buildPbr(
        'pbr-trim',
        scene,
        this.factory.createSandstoneTextures('trim', [200, 172, 130], [140, 112, 78], 505, 5),
        0.86,
        0.0,
        0.85,
      ),
    );
    this.cache.set(
      'concrete',
      this.buildPbr(
        'pbr-concrete',
        scene,
        this.factory.createConcreteTextures('concrete', 606),
        0.88,
        0.0,
        0.6,
      ),
    );
    this.cache.set(
      'woodCrate',
      this.buildPbr(
        'pbr-wood-crate',
        scene,
        this.factory.createWoodCrateTextures('wood-crate', 707),
        0.82,
        1.0,
        0.7,
      ),
    );
    this.cache.set(
      'woodDark',
      this.buildPbr(
        'pbr-wood-dark',
        scene,
        this.factory.createWoodDoorTextures('wood-door', 808),
        0.84,
        1.0,
        0.7,
      ),
    );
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
    return this.factory.getTextureCount();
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
    this.factory.dispose();
  }

  private buildPbr(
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
