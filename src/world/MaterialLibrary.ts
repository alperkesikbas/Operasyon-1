import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import { MaterialKind } from '../data/desertMap.data';
import { ProceduralPbrTextures, TextureFactory } from './TextureFactory';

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
  private disposed = false;

  constructor(scene: Scene) {
    this.factory = new TextureFactory(scene);

    // Zemin PBR
    const groundTex = this.factory.createDesertGroundTextures('ground', 101);
    this.ground = this.buildPbr('pbr-desert-ground', scene, groundTex, 0.92, 0.0, 0.35);

    // Uzak dağlar (hafif mat PBR)
    this.mountain = new PBRMaterial('pbr-desert-mountain', scene);
    this.mountain.albedoColor = new Color3(0.7, 0.57, 0.43);
    this.mountain.roughness = 0.96;
    this.mountain.metallic = 0.0;

    // Gradyan gökyüzü kubbesi (ışıklandırmadan etkilenmez)
    this.skyDome = new StandardMaterial('mat-sky-dome', scene);
    this.skyDome.emissiveTexture = this.factory.createSkyDomeTexture('sky-dome');
    this.skyDome.disableLighting = true;
    this.skyDome.backFaceCulling = false;

    // Harita blokları PBR önbelleği
    this.cache.set(
      'sandstone',
      this.buildPbr(
        'pbr-sandstone',
        scene,
        this.factory.createSandstoneTextures('sandstone', [216, 189, 148], [164, 134, 96], 3, 2, 202),
        0.88,
        0.0,
        0.48,
      ),
    );
    this.cache.set(
      'sandstoneDark',
      this.buildPbr(
        'pbr-sandstone-dark',
        scene,
        this.factory.createSandstoneTextures('sandstone-dark', [184, 152, 112], [134, 106, 74], 2, 2, 303),
        0.9,
        0.0,
        0.52,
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
        0.3,
      ),
    );
    this.cache.set(
      'trim',
      this.buildPbr(
        'pbr-trim',
        scene,
        this.factory.createSandstoneTextures('trim', [198, 170, 128], [148, 120, 84], 2, 1, 505),
        0.86,
        0.0,
        0.42,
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
        0.55,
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
        0.5,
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
        0.52,
      ),
    );
    this.cache.set('siteA', this.buildSiteSignPbr('pbr-site-a', scene, 'A', '#b83227'));
    this.cache.set('siteB', this.buildSiteSignPbr('pbr-site-b', scene, 'B', '#2a5d8f'));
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
