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
  public readonly palmFrond: PBRMaterial;
  public readonly palmFrondSunlit: PBRMaterial;
  public readonly bushCardDark: PBRMaterial;
  public readonly bushCardLight: PBRMaterial;
  public readonly bushCardBlossom: PBRMaterial;
  public readonly contactAoEdge: StandardMaterial;
  public readonly contactAoRect: StandardMaterial;
  public readonly darkIron: PBRMaterial;
  public readonly hazardStripe: PBRMaterial;
  public readonly distantBuilding: PBRMaterial;

  private readonly factory: TextureFactory;
  private readonly cache = new Map<MaterialKind, PBRMaterial>();
  private readonly loadedTextures: Texture[] = [];
  private readonly extraMaterials: PBRMaterial[] = [];
  private readonly extraStandardMaterials: StandardMaterial[] = [];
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
    this.palmTrunk = this.buildPalmBarkPbr(scene);
    this.palmFrond = this.buildPalmFrondPbr('pbr-palm-frond', scene, false);
    this.palmFrondSunlit = this.buildPalmFrondPbr('pbr-palm-frond-sunlit', scene, true);
    this.bushCardDark = this.buildBushCardPbr('pbr-bush-card-dark', scene, 'dark');
    this.bushCardLight = this.buildBushCardPbr('pbr-bush-card-light', scene, 'light');
    this.bushCardBlossom = this.buildBushCardPbr('pbr-bush-card-blossom', scene, 'blossom');
    this.contactAoEdge = this.buildContactAoEdgeMat(scene);
    this.contactAoRect = this.buildContactAoRectMat(scene);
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
    return this.cache.size + 3 + this.extraMaterials.length + this.extraStandardMaterials.length;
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
    for (const mat of this.extraStandardMaterials) {
      mat.dispose();
    }
    this.extraStandardMaterials.length = 0;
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
    const tex = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = uScale;
    tex.vScale = vScale;
    const maxCapsAniso = scene.getEngine().getCaps().maxAnisotropy || 4;
    tex.anisotropicFilteringLevel = Math.max(4, Math.min(8, maxCapsAniso));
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

  /**
   * Yatay halkalı ve pullu prosedürel palmiye kabuğu diffuse + normal (bump) PBR malzemesi.
   */
  private buildPalmBarkPbr(scene: Scene): PBRMaterial {
    const diff = new DynamicTexture('tex-palm-bark-diff', { width: 256, height: 256 }, scene, true);
    const ctx = diff.getContext();

    ctx.fillStyle = '#624528';
    ctx.fillRect(0, 0, 256, 256);

    // Yatay halkalı palmiye kabuğu boğumları ve üst üste binen pullar
    const ringCount = 12;
    const ringH = 256 / ringCount;
    for (let r = 0; r < ringCount; r += 1) {
      const y0 = r * ringH;
      // Alt boğum gölgesi
      ctx.fillStyle = 'rgba(34, 21, 10, 0.72)';
      ctx.fillRect(0, y0 + ringH - 4, 256, 4);
      // Üst güneş alan kabuk çıkıntısı
      ctx.fillStyle = 'rgba(146, 110, 68, 0.42)';
      ctx.fillRect(0, y0 + 2, 256, 4);

      // Baklava / pul bölmeleri
      const offset = (r % 2) * 16;
      ctx.strokeStyle = 'rgba(36, 22, 11, 0.56)';
      ctx.lineWidth = 2;
      for (let x = -16; x < 272; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x + offset, y0 + ringH - 2);
        ctx.lineTo(x + offset + 16, y0 + 3);
        ctx.lineTo(x + offset + 32, y0 + ringH - 2);
        ctx.stroke();
      }
    }

    // Dikey lifli kabuk çatlakları
    for (let i = 0; i < 320; i += 1) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 18, 8, 0.32)' : 'rgba(162, 126, 82, 0.22)';
      ctx.fillRect(x, y, 2, 6 + (i % 8));
    }

    diff.update();
    diff.wrapU = Texture.WRAP_ADDRESSMODE;
    diff.wrapV = Texture.WRAP_ADDRESSMODE;
    diff.uScale = 1.6;
    diff.vScale = 5.5;
    this.loadedTextures.push(diff);

    // Tangent-space kabuk bump haritası
    const norm = this.createNormalMapTexture('tex-palm-bark-norm', scene, 128, 2.4, (x, y) => {
      const ringPhase = (y / 128) * ringCount * Math.PI * 2;
      const ringWave = Math.sin(ringPhase) * 0.65;
      const scaleWave = Math.sin(x * 0.38 + Math.floor((y / 128) * ringCount) * 1.4) * 0.3;
      const grain = Math.sin(x * 1.9 + y * 0.7) * 0.14;
      return ringWave + scaleWave + grain;
    });
    norm.uScale = 1.6;
    norm.vScale = 5.5;

    const mat = new PBRMaterial('pbr-palm-trunk', scene);
    mat.albedoTexture = diff;
    mat.albedoColor = new Color3(0.95, 0.9, 0.82);
    mat.bumpTexture = norm;
    mat.bumpTexture.level = 0.72;
    mat.metallic = 0.0;
    mat.roughness = 0.92;
    mat.environmentIntensity = 0.45;
    this.extraMaterials.push(mat);
    return mat;
  }

  /**
   * Şeffaf (alpha-cutout) tırtıklı/tüylü palmiye dalı Canvas dokusu.
   */
  private buildPalmFrondPbr(name: string, scene: Scene, sunlit: boolean): PBRMaterial {
    const w = 256;
    const h = 512;
    const tex = new DynamicTexture(`tex-${name}`, { width: w, height: h }, scene, true);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;

    // 1) Ortadaki ince yaprak sapı (midrib)
    ctx.strokeStyle = sunlit ? '#6d8a2d' : '#43601e';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx, h - 8);
    ctx.lineTo(cx, 16);
    ctx.stroke();

    // 2) Çift taraflı 36 çift tırtıklı/sivri palmiye yaprakçığı (pinnae)
    const pairs = 36;
    for (let i = 0; i < pairs; i += 1) {
      const t = i / (pairs - 1); // 0 = taban, 1 = uç
      const baseY = h - 24 - t * (h - 42);

      // Yaprak genişlik profili: tabanda dar, ortada geniş, uçta sivri
      const profile = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const len = (18 + profile * 102) * (0.92 + ((i * 19) % 5) * 0.035);
      const width = 5.2 + (1 - t) * 3.0;

      for (const side of [-1, 1]) {
        const sweepY = -14 - (1 - t) * 18 - ((i * 11) % 7);
        const midX = cx + side * len * 0.56;
        const midY = baseY + sweepY * 0.55 - 4;
        const tipX = cx + side * len;
        const tipY = baseY + sweepY;

        const shadeShift = ((i * 7 + (side > 0 ? 3 : 0)) % 5) - 2;
        const baseR = (sunlit ? 78 : 44) + shadeShift * 6;
        const baseG = (sunlit ? 128 : 88) + shadeShift * 8;
        const baseB = (sunlit ? 32 : 22) + shadeShift * 3;
        const tipR = baseR + 28;
        const tipG = baseG + 32;
        const tipB = baseB + 10;

        const grad = ctx.createLinearGradient(cx, baseY, tipX, tipY);
        grad.addColorStop(0, `rgb(${baseR}, ${baseG}, ${baseB})`);
        grad.addColorStop(0.75, `rgb(${tipR}, ${tipG}, ${tipB})`);
        grad.addColorStop(1, `rgb(${Math.min(255, tipR + 14)}, ${Math.min(255, tipG + 14)}, ${tipB})`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx, baseY + width * 0.45);
        ctx.quadraticCurveTo(midX, midY + width * 0.6, tipX, tipY);
        ctx.quadraticCurveTo(midX, midY - width * 0.55, cx, baseY - width * 0.45);
        ctx.closePath();
        ctx.fill();
      }
    }

    tex.hasAlpha = true;
    tex.update();
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.loadedTextures.push(tex);

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex;
    mat.useAlphaFromAlbedoTexture = true;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    mat.alphaCutOff = 0.36;
    mat.backFaceCulling = false;
    mat.twoSidedLighting = true;
    mat.metallic = 0.0;
    mat.roughness = 0.76;
    mat.environmentIntensity = 0.52;
    this.extraMaterials.push(mat);
    return mat;
  }

  /**
   * Akdeniz ağaçları ve duvar üstü çalılar için şeffaf (alpha-cutout) yaprak kümesi kartı.
   */
  private buildBushCardPbr(
    name: string,
    scene: Scene,
    variant: 'dark' | 'light' | 'blossom',
  ): PBRMaterial {
    const size = 256;
    const tex = new DynamicTexture(`tex-${name}`, { width: size, height: size }, scene, true);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;

    // 1) İç ince odunsu dallar
    ctx.strokeStyle = '#4c3824';
    ctx.lineWidth = 4.5;
    for (let b = 0; b < 5; b += 1) {
      const a = -Math.PI * 0.85 + (b / 4) * Math.PI * 0.7;
      ctx.beginPath();
      ctx.moveTo(cx, size - 26);
      ctx.quadraticCurveTo(
        cx + Math.cos(a) * 44,
        cy + 14,
        cx + Math.cos(a) * 84,
        cy + Math.sin(a) * 68,
      );
      ctx.stroke();
    }

    // 2) Yumuşak organik silüet oluşturan 92 adet eliptik zeytin/Akdeniz yaprağı
    const leafCount = 92;
    for (let i = 0; i < leafCount; i += 1) {
      const golden = i * 2.39996;
      const radial = Math.sqrt((i + 0.5) / leafCount);
      const jitter = 0.82 + ((i * 29) % 10) * 0.036;
      const dist = radial * 96 * jitter;
      const lx = cx + Math.cos(golden) * dist;
      const ly = cy + Math.sin(golden) * dist * 0.92;
      const angle = golden + ((i % 5) - 2) * 0.25;
      const lw = 15 + (i % 7) * 1.9;
      const lh = 7 + (i % 5) * 1.1;

      const tone = i % 4;
      let fill: string;
      if (variant === 'blossom' && i % 7 === 0) {
        fill = i % 14 === 0 ? '#b63954' : '#962b43';
      } else if (variant === 'light') {
        fill =
          tone === 0 ? '#3f6826' : tone === 1 ? '#547e31' : tone === 2 ? '#68923b' : '#4a722a';
      } else {
        fill =
          tone === 0 ? '#27491a' : tone === 1 ? '#365c23' : tone === 2 ? '#456d2a' : '#2f521e';
      }

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(angle);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(-lw * 0.5, 0);
      ctx.quadraticCurveTo(0, -lh, lw * 0.5, 0);
      ctx.quadraticCurveTo(0, lh, -lw * 0.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    tex.hasAlpha = true;
    tex.update();
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.loadedTextures.push(tex);

    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex;
    mat.useAlphaFromAlbedoTexture = true;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    mat.alphaCutOff = 0.4;
    mat.backFaceCulling = false;
    mat.twoSidedLighting = true;
    mat.metallic = 0.0;
    mat.roughness = 0.82;
    mat.environmentIntensity = 0.5;
    this.extraMaterials.push(mat);
    return mat;
  }

  /**
   * Duvar dipleri için tek kenardan yumuşakça kaybolan yarı saydam temas gölgesi (Fake AO) malzemesi.
   */
  private buildContactAoEdgeMat(scene: Scene): StandardMaterial {
    const tex = new DynamicTexture('tex-contact-ao-edge', { width: 64, height: 64 }, scene, true);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, 64, 64);

    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(24, 18, 12, 0.5)');
    grad.addColorStop(0.32, 'rgba(24, 18, 12, 0.28)');
    grad.addColorStop(0.7, 'rgba(24, 18, 12, 0.08)');
    grad.addColorStop(1, 'rgba(24, 18, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    tex.hasAlpha = true;
    tex.update();
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.loadedTextures.push(tex);

    const mat = new StandardMaterial('mat-contact-ao-edge', scene);
    mat.diffuseTexture = tex;
    mat.useAlphaFromDiffuseTexture = true;
    mat.emissiveColor = new Color3(0.06, 0.045, 0.03);
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    mat.zOffset = -1;
    this.extraStandardMaterials.push(mat);
    return mat;
  }

  /**
   * Siper ve sandık altları için merkezden kenarlara yumuşakça sönen temas gölgesi (Fake AO) malzemesi.
   */
  private buildContactAoRectMat(scene: Scene): StandardMaterial {
    const tex = new DynamicTexture('tex-contact-ao-rect', { width: 64, height: 64 }, scene, true);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, 64, 64);

    const grad = ctx.createRadialGradient(32, 32, 8, 32, 32, 31);
    grad.addColorStop(0, 'rgba(22, 16, 10, 0.56)');
    grad.addColorStop(0.52, 'rgba(22, 16, 10, 0.34)');
    grad.addColorStop(0.8, 'rgba(22, 16, 10, 0.1)');
    grad.addColorStop(1, 'rgba(22, 16, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    tex.hasAlpha = true;
    tex.update();
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.loadedTextures.push(tex);

    const mat = new StandardMaterial('mat-contact-ao-rect', scene);
    mat.diffuseTexture = tex;
    mat.useAlphaFromDiffuseTexture = true;
    mat.emissiveColor = new Color3(0.06, 0.045, 0.03);
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    mat.zOffset = -1;
    this.extraStandardMaterials.push(mat);
    return mat;
  }

  private createNormalMapTexture(
    name: string,
    scene: Scene,
    size: number,
    strength: number,
    heightAt: (x: number, y: number) => number,
  ): DynamicTexture {
    const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
    const ctx = tex.getContext();
    const img = ctx.getImageData(0, 0, size, size);
    const data = img.data;

    for (let y = 0; y < size; y += 1) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x += 1) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dx = (heightAt(xp, y) - heightAt(xm, y)) * strength;
        const dy = (heightAt(x, yp) - heightAt(x, ym)) * strength;
        const nx = -dx;
        const ny = -dy;
        const nz = 1;
        const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        const idx = (y * size + x) * 4;
        data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    tex.update();
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    this.loadedTextures.push(tex);
    return tex;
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
