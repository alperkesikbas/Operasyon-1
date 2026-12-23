import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Scene } from '@babylonjs/core/scene';

export interface ProceduralPbrTextures {
  albedo: DynamicTexture;
  bump: DynamicTexture;
  metallicRoughness: DynamicTexture;
}

const TEX_SIZE = 512;

/**
 * Deterministik sözde-rastgele sayı üreteci (her yüklemede tutarlı doku üretimi).
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 512x512 Canvas tabanlı, tamamen çevrimdışı çalışan PBR doku fabrikası.
 * Her malzeme için Albedo (renk), Normal/Bump (kabartma) ve Metallic-Roughness
 * (Yeşil kanal = pürüzlülük, Mavi kanal = metaliklik) haritalarını üretir.
 */
export class TextureFactory {
  private readonly scene: Scene;
  private readonly createdTextures: DynamicTexture[] = [];
  private disposed = false;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  public createSandstoneTextures(
    id: string,
    baseColor: [number, number, number],
    mortarColor: [number, number, number],
    uScale: number,
    vScale: number,
    seed: number,
  ): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, uScale, vScale);
    const bump = this.allocTex(`${id}-bump`, uScale, vScale);
    const mr = this.allocTex(`${id}-mr`, uScale, vScale);

    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    const mCtx = mr.getContext();

    // Harç tabanı (alçak yükseklik, yüksek pürüzlülük)
    aCtx.fillStyle = `rgb(${mortarColor[0]}, ${mortarColor[1]}, ${mortarColor[2]})`;
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    // Babylon PBR: Green = roughness (240 = mat), Blue = metallic (0 = metal değil)
    mCtx.fillStyle = 'rgb(0, 240, 0)';
    mCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Düzensiz kumtaşı blok dizilimi
    const rows = 8;
    const rowH = TEX_SIZE / rows;
    for (let r = 0; r < rows; r += 1) {
      const y = r * rowH;
      let x = r % 2 === 0 ? 0 : -48;
      while (x < TEX_SIZE) {
        const blockW = 84 + Math.floor(rand() * 58);
        const shade = (rand() - 0.5) * 24;
        const cr = Math.min(255, Math.max(0, Math.round(baseColor[0] + shade)));
        const cg = Math.min(255, Math.max(0, Math.round(baseColor[1] + shade * 0.9)));
        const cb = Math.min(255, Math.max(0, Math.round(baseColor[2] + shade * 0.8)));

        const pad = 4;
        aCtx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
        aCtx.fillRect(x + pad, y + pad, blockW - pad * 2, rowH - pad * 2);

        // Taş bloğu üst parlama & alt gölge kenarı
        aCtx.fillStyle = 'rgba(255, 248, 232, 0.14)';
        aCtx.fillRect(x + pad, y + pad, blockW - pad * 2, 4);
        aCtx.fillStyle = 'rgba(72, 52, 32, 0.18)';
        aCtx.fillRect(x + pad, y + rowH - pad - 4, blockW - pad * 2, 4);

        const hVal = 175 + Math.floor(rand() * 50);
        bCtx.fillStyle = `rgb(${hVal}, ${hVal}, ${hVal})`;
        bCtx.fillRect(x + pad, y + pad, blockW - pad * 2, rowH - pad * 2);

        const rough = 205 + Math.floor(rand() * 35);
        mCtx.fillStyle = `rgb(0, ${rough}, 0)`;
        mCtx.fillRect(x + pad, y + pad, blockW - pad * 2, rowH - pad * 2);

        x += blockW;
      }
    }

    // Yıpranma ve kum gözenekleri
    for (let i = 0; i < 2400; i += 1) {
      const px = Math.floor(rand() * TEX_SIZE);
      const py = Math.floor(rand() * TEX_SIZE);
      const w = 1 + Math.floor(rand() * 4);
      const h = 1 + Math.floor(rand() * 3);
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(85, 62, 38, 0.12)' : 'rgba(255, 245, 224, 0.1)';
      aCtx.fillRect(px, py, w, h);
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(40, 40, 40, 0.22)' : 'rgba(235, 235, 235, 0.18)';
      bCtx.fillRect(px, py, w, h);
    }

    // Alt kısımda ince toz / AO kararma gradyanı
    const aoGrad = aCtx.createLinearGradient(0, 0, 0, TEX_SIZE);
    aoGrad.addColorStop(0, 'rgba(255, 250, 240, 0.08)');
    aoGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
    aoGrad.addColorStop(1, 'rgba(78, 56, 34, 0.32)');
    aCtx.fillStyle = aoGrad;
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    albedo.update();
    bump.update();
    mr.update();
    return { albedo, bump, metallicRoughness: mr };
  }

  public createPlasterTextures(id: string, seed: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 2, 1);
    const bump = this.allocTex(`${id}-bump`, 2, 1);
    const mr = this.allocTex(`${id}-mr`, 2, 1);

    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    const mCtx = mr.getContext();

    aCtx.fillStyle = '#e2cca8';
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    bCtx.fillStyle = '#909090';
    bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    mCtx.fillStyle = 'rgb(0, 225, 0)';
    mCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Sıva yamaları ve güneş yıpranması
    for (let i = 0; i < 60; i += 1) {
      const px = rand() * TEX_SIZE;
      const py = rand() * TEX_SIZE;
      const rad = 24 + rand() * 56;
      const grad = aCtx.createRadialGradient(px, py, 2, px, py, rad);
      grad.addColorStop(0, rand() > 0.5 ? 'rgba(176, 142, 98, 0.16)' : 'rgba(255, 248, 232, 0.14)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    // İnce sıva pürüzü
    for (let i = 0; i < 2800; i += 1) {
      const px = Math.floor(rand() * TEX_SIZE);
      const py = Math.floor(rand() * TEX_SIZE);
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(220, 220, 220, 0.2)' : 'rgba(55, 55, 55, 0.2)';
      bCtx.fillRect(px, py, 2, 2);
    }

    // Alt kenar toz ve AO gölgesi
    const ao = aCtx.createLinearGradient(0, 0, 0, TEX_SIZE);
    ao.addColorStop(0, 'rgba(255, 250, 238, 0.1)');
    ao.addColorStop(0.68, 'rgba(0, 0, 0, 0)');
    ao.addColorStop(1, 'rgba(96, 70, 42, 0.42)');
    aCtx.fillStyle = ao;
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    albedo.update();
    bump.update();
    mr.update();
    return { albedo, bump, metallicRoughness: mr };
  }

  public createDesertGroundTextures(id: string, seed: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 16, 16);
    const bump = this.allocTex(`${id}-bump`, 16, 16);
    const mr = this.allocTex(`${id}-mr`, 16, 16);

    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    const mCtx = mr.getContext();

    aCtx.fillStyle = '#cdb286';
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    mCtx.fillStyle = 'rgb(0, 238, 0)';
    mCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Hafif rüzgar kum dalgaları (seamless yatay)
    for (let y = 0; y < TEX_SIZE; y += 6) {
      const wave = Math.sin((y / TEX_SIZE) * Math.PI * 16) * 0.5 + 0.5;
      aCtx.fillStyle = `rgba(176, 144, 98, ${0.05 + wave * 0.08})`;
      aCtx.fillRect(0, y, TEX_SIZE, 3);
      const bv = Math.round(112 + wave * 34);
      bCtx.fillStyle = `rgba(${bv}, ${bv}, ${bv}, 0.35)`;
      bCtx.fillRect(0, y, TEX_SIZE, 3);
    }

    // Tozlu / taşlı zemin lekeleri
    for (let i = 0; i < 45; i += 1) {
      const px = rand() * TEX_SIZE;
      const py = rand() * TEX_SIZE;
      const rad = 18 + rand() * 48;
      const g = aCtx.createRadialGradient(px, py, 2, px, py, rad);
      g.addColorStop(0, rand() > 0.45 ? 'rgba(148, 118, 78, 0.22)' : 'rgba(238, 220, 184, 0.2)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      aCtx.fillStyle = g;
      aCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    // İnce kum taneleri ve küçük çakıl taşları
    for (let i = 0; i < 4200; i += 1) {
      const px = Math.floor(rand() * TEX_SIZE);
      const py = Math.floor(rand() * TEX_SIZE);
      const sz = rand() > 0.94 ? 4 : 2;
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(112, 86, 54, 0.26)' : 'rgba(245, 230, 198, 0.22)';
      aCtx.fillRect(px, py, sz, sz);
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(235, 235, 235, 0.3)' : 'rgba(35, 35, 35, 0.28)';
      bCtx.fillRect(px, py, sz, sz);
    }

    albedo.update();
    bump.update();
    mr.update();
    return { albedo, bump, metallicRoughness: mr };
  }

  public createConcreteTextures(id: string, seed: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 1, 1);
    const bump = this.allocTex(`${id}-bump`, 1, 1);
    const mr = this.allocTex(`${id}-mr`, 1, 1);

    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    const mCtx = mr.getContext();

    aCtx.fillStyle = '#9c988e';
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    mCtx.fillStyle = 'rgb(0, 224, 0)';
    mCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Dökme beton lekeleri
    for (let i = 0; i < 55; i += 1) {
      const px = rand() * TEX_SIZE;
      const py = rand() * TEX_SIZE;
      const rad = 20 + rand() * 54;
      const g = aCtx.createRadialGradient(px, py, 2, px, py, rad);
      g.addColorStop(0, rand() > 0.5 ? 'rgba(66, 62, 56, 0.2)' : 'rgba(225, 220, 210, 0.16)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      aCtx.fillStyle = g;
      aCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    // Kalıp çerçevesi ve ince çatlak çizgileri
    aCtx.strokeStyle = 'rgba(55, 52, 48, 0.42)';
    aCtx.lineWidth = 6;
    aCtx.strokeRect(8, 8, TEX_SIZE - 16, TEX_SIZE - 16);

    aCtx.strokeStyle = 'rgba(42, 40, 38, 0.55)';
    bCtx.strokeStyle = '#1e1e1e';
    aCtx.lineWidth = 2;
    bCtx.lineWidth = 2;
    for (let c = 0; c < 6; c += 1) {
      let cx = 40 + rand() * (TEX_SIZE - 80);
      let cy = 40 + rand() * (TEX_SIZE - 80);
      aCtx.beginPath();
      bCtx.beginPath();
      aCtx.moveTo(cx, cy);
      bCtx.moveTo(cx, cy);
      for (let s = 0; s < 5; s += 1) {
        cx += (rand() - 0.5) * 48;
        cy += (rand() - 0.5) * 48;
        aCtx.lineTo(cx, cy);
        bCtx.lineTo(cx, cy);
      }
      aCtx.stroke();
      bCtx.stroke();
    }

    // Gözenekler
    for (let i = 0; i < 2000; i += 1) {
      const px = Math.floor(rand() * TEX_SIZE);
      const py = Math.floor(rand() * TEX_SIZE);
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(45, 42, 38, 0.22)' : 'rgba(235, 232, 225, 0.18)';
      aCtx.fillRect(px, py, 3, 2);
      bCtx.fillStyle = rand() > 0.5 ? '#555555' : '#b8b8b8';
      bCtx.fillRect(px, py, 2, 2);
    }

    albedo.update();
    bump.update();
    mr.update();
    return { albedo, bump, metallicRoughness: mr };
  }

  public createWoodCrateTextures(id: string, seed: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 1, 1);
    const bump = this.allocTex(`${id}-bump`, 1, 1);
    const mr = this.allocTex(`${id}-mr`, 1, 1);

    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    const mCtx = mr.getContext();

    aCtx.fillStyle = '#9a6b3c';
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    bCtx.fillStyle = '#9a9a9a';
    bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    mCtx.fillStyle = 'rgb(0, 210, 0)';
    mCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Yatay tahta damarları ve tahta aralıkları
    for (let y = 0; y < TEX_SIZE; y += 3) {
      const grain = Math.sin(y * 0.18 + rand() * 0.4) * 14;
      aCtx.fillStyle = grain > 0 ? 'rgba(255, 226, 185, 0.08)' : 'rgba(62, 36, 14, 0.14)';
      aCtx.fillRect(0, y, TEX_SIZE, 2);
    }

    aCtx.strokeStyle = '#4a2e14';
    bCtx.strokeStyle = '#242424';
    aCtx.lineWidth = 4;
    bCtx.lineWidth = 4;
    for (let y = 64; y < TEX_SIZE; y += 64) {
      aCtx.beginPath();
      aCtx.moveTo(0, y);
      aCtx.lineTo(TEX_SIZE, y);
      aCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(0, y);
      bCtx.lineTo(TEX_SIZE, y);
      bCtx.stroke();
    }

    // Dış koyu ahşap çerçeve ve çapraz destek
    aCtx.fillStyle = '#7c5228';
    bCtx.fillStyle = '#d8d8d8';
    const frame = 44;
    aCtx.fillRect(0, 0, TEX_SIZE, frame);
    aCtx.fillRect(0, TEX_SIZE - frame, TEX_SIZE, frame);
    aCtx.fillRect(0, 0, frame, TEX_SIZE);
    aCtx.fillRect(TEX_SIZE - frame, 0, frame, TEX_SIZE);

    bCtx.fillRect(0, 0, TEX_SIZE, frame);
    bCtx.fillRect(0, TEX_SIZE - frame, TEX_SIZE, frame);
    bCtx.fillRect(0, 0, frame, TEX_SIZE);
    bCtx.fillRect(TEX_SIZE - frame, 0, frame, TEX_SIZE);

    aCtx.strokeStyle = '#734a22';
    aCtx.lineWidth = 38;
    aCtx.beginPath();
    aCtx.moveTo(frame, TEX_SIZE - frame);
    aCtx.lineTo(TEX_SIZE - frame, frame);
    aCtx.stroke();

    bCtx.strokeStyle = '#cccccc';
    bCtx.lineWidth = 38;
    bCtx.beginPath();
    bCtx.moveTo(frame, TEX_SIZE - frame);
    bCtx.lineTo(TEX_SIZE - frame, frame);
    bCtx.stroke();

    // Metal köşe plakaları (yüksek metallic = Mavi 210, düşük roughness = Yeşil 90)
    const corners: Array<[number, number]> = [
      [8, 8],
      [TEX_SIZE - 40, 8],
      [8, TEX_SIZE - 40],
      [TEX_SIZE - 40, TEX_SIZE - 40],
    ];
    for (const [cx, cy] of corners) {
      aCtx.fillStyle = '#383d42';
      aCtx.fillRect(cx, cy, 32, 32);
      bCtx.fillStyle = '#f0f0f0';
      bCtx.fillRect(cx, cy, 32, 32);
      mCtx.fillStyle = 'rgb(0, 95, 215)';
      mCtx.fillRect(cx, cy, 32, 32);
    }

    albedo.update();
    bump.update();
    mr.update();
    return { albedo, bump, metallicRoughness: mr };
  }

  public createWoodDoorTextures(id: string, seed: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 1, 1);
    const bump = this.allocTex(`${id}-bump`, 1, 1);
    const mr = this.allocTex(`${id}-mr`, 1, 1);

    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    const mCtx = mr.getContext();

    aCtx.fillStyle = '#5a3a20';
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    bCtx.fillStyle = '#909090';
    bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    mCtx.fillStyle = 'rgb(0, 215, 0)';
    mCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Dikey ahşap damarları
    for (let x = 0; x < TEX_SIZE; x += 4) {
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(30, 18, 8, 0.16)' : 'rgba(130, 88, 48, 0.12)';
      aCtx.fillRect(x, 0, 2, TEX_SIZE);
    }

    // Dikey kalas aralıkları
    aCtx.strokeStyle = '#2a180a';
    bCtx.strokeStyle = '#1e1e1e';
    aCtx.lineWidth = 4;
    bCtx.lineWidth = 4;
    for (let x = 64; x < TEX_SIZE; x += 64) {
      aCtx.beginPath();
      aCtx.moveTo(x, 0);
      aCtx.lineTo(x, TEX_SIZE);
      aCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(x, 0);
      bCtx.lineTo(x, TEX_SIZE);
      bCtx.stroke();
    }

    // Demir kapı menteşe kuşakları (metalik + parlak PBR farkı)
    const bands = [88, 386];
    for (const by of bands) {
      aCtx.fillStyle = '#2d3238';
      aCtx.fillRect(0, by, TEX_SIZE, 38);
      bCtx.fillStyle = '#ebebeb';
      bCtx.fillRect(0, by, TEX_SIZE, 38);
      mCtx.fillStyle = 'rgb(0, 88, 225)';
      mCtx.fillRect(0, by, TEX_SIZE, 38);
    }

    albedo.update();
    bump.update();
    mr.update();
    return { albedo, bump, metallicRoughness: mr };
  }

  public createSiteSignTexture(id: string, letter: string, accentHex: string): DynamicTexture {
    const tex = this.allocTex(id, 1, 1);
    const ctx = tex.getContext();
    ctx.fillStyle = '#d6be96';
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 22;
    ctx.strokeRect(40, 40, TEX_SIZE - 80, TEX_SIZE - 80);
    tex.drawText(letter, 152, 355, 'bold 290px sans-serif', accentHex, null, true);
    return tex;
  }

  public createSkyDomeTexture(id: string): DynamicTexture {
    const tex = this.allocTex(id, 1, 1);
    const ctx = tex.getContext();

    // Sıcak çöl ufkundan berrak gökyüzü mavisine geçiş
    const grad = ctx.createLinearGradient(0, 0, 0, TEX_SIZE);
    grad.addColorStop(0.0, '#2c68b2');
    grad.addColorStop(0.32, '#5c9ad4');
    grad.addColorStop(0.5, '#b6d1e2');
    grad.addColorStop(0.58, '#e8d4b0');
    grad.addColorStop(0.7, '#d4b486');
    grad.addColorStop(1.0, '#b99364');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Yumuşak güneş parıltısı (üst-sağ ufuk üstü)
    const sunGrad = ctx.createRadialGradient(350, 175, 8, 350, 175, 115);
    sunGrad.addColorStop(0, 'rgba(255, 250, 225, 0.95)');
    sunGrad.addColorStop(0.25, 'rgba(255, 236, 185, 0.45)');
    sunGrad.addColorStop(1, 'rgba(255, 228, 170, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(220, 45, 260, 260);

    tex.update();
    return tex;
  }

  public getTextureCount(): number {
    return this.createdTextures.length;
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    for (const tex of this.createdTextures) {
      tex.dispose();
    }
    this.createdTextures.length = 0;
  }

  private allocTex(name: string, uScale: number, vScale: number): DynamicTexture {
    const tex = new DynamicTexture(name, { width: TEX_SIZE, height: TEX_SIZE }, this.scene, true);
    tex.uScale = uScale;
    tex.vScale = vScale;
    tex.anisotropicFilteringLevel = 4;
    this.createdTextures.push(tex);
    return tex;
  }
}
