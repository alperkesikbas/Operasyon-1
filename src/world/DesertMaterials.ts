import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import { MaterialKind } from '../data/desertMap.data';

/**
 * Çevrimdışı çalışan, mobil bellek dostu prosedürel çöl doku ve materyal kütüphanesi.
 * Tüm harita tek bir paylaşılan materyal havuzu kullanır (draw call ve RAM optimizasyonu).
 */
export class DesertMaterials {
  public readonly ground: StandardMaterial;
  public readonly mountain: StandardMaterial;
  private readonly palette: Record<MaterialKind, StandardMaterial>;
  private readonly textures: DynamicTexture[] = [];
  private disposed = false;

  constructor(scene: Scene) {
    this.ground = this.createGroundMaterial(scene);
    this.mountain = this.createMountainMaterial(scene);

    this.palette = {
      sandstone: this.createSandstoneMaterial('mat-sandstone', scene, '#d7be98', '#b89b72', 3, 2),
      sandstoneDark: this.createSandstoneMaterial('mat-sandstone-dark', scene, '#b99b73', '#8f7451', 2, 2),
      plaster: this.createPlasterMaterial('mat-plaster', scene),
      trim: this.createTrimMaterial('mat-trim', scene),
      concrete: this.createConcreteMaterial('mat-concrete', scene),
      cobblestone: this.createSandstoneMaterial('mat-cobblestone', scene, '#bfa783', '#8c7656', 3, 3),
      woodCrate: this.createWoodCrateMaterial('mat-wood-crate', scene),
      woodDark: this.createWoodDarkMaterial('mat-wood-dark', scene),
      siteA: this.createSiteSignMaterial('mat-site-a', scene, 'A', '#b83227'),
      siteB: this.createSiteSignMaterial('mat-site-b', scene, 'B', '#2a5d8f'),
    };
  }

  public get(kind: MaterialKind): StandardMaterial {
    return this.palette[kind];
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    this.ground.dispose();
    this.mountain.dispose();
    for (const mat of Object.values(this.palette)) {
      mat.dispose();
    }
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
  }

  private createDynamicTex(name: string, size: number, scene: Scene): DynamicTexture {
    const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
    tex.anisotropicFilteringLevel = 4;
    this.textures.push(tex);
    return tex;
  }

  private createGroundMaterial(scene: Scene): StandardMaterial {
    const tex = this.createDynamicTex('tex-desert-ground', 512, scene);
    const ctx = tex.getContext();

    // Sıcak çöl kumu ve sıkıştırılmış taş tabanı
    ctx.fillStyle = '#c8ae84';
    ctx.fillRect(0, 0, 512, 512);

    // Deterministik kum dalgası ve taş granülleri
    for (let i = 0; i < 1800; i += 1) {
      const x = (i * 73) % 512;
      const y = (i * 137 + Math.floor(i / 7) * 19) % 512;
      const r = (i % 4) + 1;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(150, 122, 82, 0.24)' : 'rgba(232, 214, 178, 0.22)';
      ctx.fillRect(x, y, r * 2, r);
    }

    // İnce taş döşeme izleri
    ctx.strokeStyle = 'rgba(128, 102, 68, 0.18)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    tex.update();
    tex.uScale = 14;
    tex.vScale = 14;

    const mat = new StandardMaterial('mat-desert-ground', scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.05, 0.04, 0.03);
    return mat;
  }

  private createSandstoneMaterial(
    name: string,
    scene: Scene,
    baseHex: string,
    mortarHex: string,
    uScale: number,
    vScale: number,
  ): StandardMaterial {
    const tex = this.createDynamicTex(`tex-${name}`, 256, scene);
    const ctx = tex.getContext();

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // Kumtaşı kesme blokları
    const rows = 8;
    const rowH = 256 / rows;
    ctx.strokeStyle = mortarHex;
    ctx.lineWidth = 2;

    for (let r = 0; r < rows; r += 1) {
      const y = r * rowH;
      const offset = r % 2 === 0 ? 0 : 32;
      for (let x = -32; x < 256; x += 64) {
        const shade = ((r * 13 + x) % 3) - 1;
        ctx.fillStyle =
          shade > 0
            ? 'rgba(255, 244, 224, 0.12)'
            : shade < 0
              ? 'rgba(110, 84, 52, 0.14)'
              : 'rgba(0, 0, 0, 0)';
        ctx.fillRect(x + offset + 1, y + 1, 62, rowH - 2);
        ctx.strokeRect(x + offset, y, 64, rowH);
      }
    }

    // Hafif kum aşınması
    for (let i = 0; i < 420; i += 1) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      ctx.fillStyle = 'rgba(95, 72, 46, 0.12)';
      ctx.fillRect(x, y, 3, 2);
    }
    tex.update();
    tex.uScale = uScale;
    tex.vScale = vScale;

    const mat = new StandardMaterial(name, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.08, 0.07, 0.05);
    return mat;
  }

  private createPlasterMaterial(name: string, scene: Scene): StandardMaterial {
    const tex = this.createDynamicTex(`tex-${name}`, 256, scene);
    const ctx = tex.getContext();

    // Sıcak sıvalı Orta Doğu kerpiç/taş duvarı
    ctx.fillStyle = '#e0cba8';
    ctx.fillRect(0, 0, 256, 256);

    // Alt kısımda kum ve güneş yıpranması
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(255, 248, 232, 0.15)');
    grad.addColorStop(0.7, 'rgba(180, 146, 102, 0.08)');
    grad.addColorStop(1, 'rgba(138, 108, 72, 0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 500; i += 1) {
      const x = (i * 41) % 256;
      const y = (i * 83) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(140, 112, 78, 0.14)' : 'rgba(255, 248, 235, 0.12)';
      ctx.fillRect(x, y, 4, 2);
    }
    tex.update();

    const mat = new StandardMaterial(name, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.06, 0.05, 0.04);
    return mat;
  }

  private createTrimMaterial(name: string, scene: Scene): StandardMaterial {
    const tex = this.createDynamicTex(`tex-${name}`, 128, scene);
    const ctx = tex.getContext();
    ctx.fillStyle = '#c4a87e';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#9a7e56';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 120, 120);
    ctx.fillStyle = 'rgba(120, 95, 62, 0.18)';
    ctx.fillRect(0, 104, 128, 24);
    tex.update();

    const mat = new StandardMaterial(name, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.08, 0.07, 0.05);
    return mat;
  }

  private createConcreteMaterial(name: string, scene: Scene): StandardMaterial {
    const tex = this.createDynamicTex(`tex-${name}`, 256, scene);
    const ctx = tex.getContext();

    ctx.fillStyle = '#9e9b93';
    ctx.fillRect(0, 0, 256, 256);

    // Beton kalıp izleri ve gözenekler
    for (let i = 0; i < 650; i += 1) {
      const x = (i * 61) % 256;
      const y = (i * 113) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(65, 62, 58, 0.18)' : 'rgba(235, 230, 220, 0.16)';
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.strokeStyle = 'rgba(72, 68, 62, 0.4)';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 244, 244);
    tex.update();

    const mat = new StandardMaterial(name, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.1, 0.1, 0.09);
    return mat;
  }

  private createWoodCrateMaterial(name: string, scene: Scene): StandardMaterial {
    const tex = this.createDynamicTex(`tex-${name}`, 256, scene);
    const ctx = tex.getContext();

    // Ahşap zemin
    ctx.fillStyle = '#9a6e3e';
    ctx.fillRect(0, 0, 256, 256);

    // Yatay tahta aralıkları
    ctx.strokeStyle = '#5c3d1e';
    ctx.lineWidth = 3;
    for (let y = 32; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }

    // Dış ahşap çerçeve
    ctx.fillStyle = '#7e562c';
    ctx.fillRect(0, 0, 256, 22);
    ctx.fillRect(0, 234, 256, 22);
    ctx.fillRect(0, 0, 22, 256);
    ctx.fillRect(234, 0, 22, 256);

    // Çapraz destek tahtası
    ctx.strokeStyle = '#7a5228';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(22, 234);
    ctx.lineTo(234, 22);
    ctx.stroke();

    // Kenar çizgisi
    ctx.strokeStyle = '#4a3016';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
    tex.update();

    const mat = new StandardMaterial(name, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.08, 0.06, 0.04);
    return mat;
  }

  private createWoodDarkMaterial(name: string, scene: Scene): StandardMaterial {
    const tex = this.createDynamicTex(`tex-${name}`, 256, scene);
    const ctx = tex.getContext();

    ctx.fillStyle = '#5b3c22';
    ctx.fillRect(0, 0, 256, 256);

    // Dikey kapı tahtaları
    ctx.strokeStyle = '#362111';
    ctx.lineWidth = 4;
    for (let x = 32; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }

    // Demir kapı kuşakları
    ctx.fillStyle = '#303438';
    ctx.fillRect(0, 44, 256, 18);
    ctx.fillRect(0, 194, 256, 18);
    tex.update();

    const mat = new StandardMaterial(name, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.16, 0.14, 0.12);
    return mat;
  }

  private createSiteSignMaterial(
    name: string,
    scene: Scene,
    letter: string,
    accentColor: string,
  ): StandardMaterial {
    const tex = this.createDynamicTex(`tex-${name}`, 256, scene);
    const ctx = tex.getContext();

    ctx.fillStyle = '#d8c29d';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 14;
    ctx.strokeRect(22, 22, 212, 212);

    tex.drawText(letter, 78, 178, 'bold 148px sans-serif', accentColor, null, true);

    const mat = new StandardMaterial(name, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.05, 0.05, 0.05);
    return mat;
  }

  private createMountainMaterial(scene: Scene): StandardMaterial {
    const mat = new StandardMaterial('mat-desert-mountain', scene);
    mat.diffuseColor = new Color3(0.68, 0.56, 0.42);
    mat.specularColor = new Color3(0.02, 0.02, 0.02);
    return mat;
  }
}
