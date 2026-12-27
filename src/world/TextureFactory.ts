import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Scene } from '@babylonjs/core/scene';
import {
  createTileableNoise,
  heightFromRgba,
  heightToNormalRgba,
  mulberry32,
  splitRowIntoBlocks,
} from './NormalMapMath';

export interface ProceduralPbrTextures {
  albedo: DynamicTexture;
  /** Tangent-space Normal Map (yükseklik haritasından Sobel ile hesaplanır) */
  bump: DynamicTexture;
  metallicRoughness: DynamicTexture;
}

type Rgb = [number, number, number];

const TEX_SIZE = 512;

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * 512x512 Canvas tabanlı, tamamen çevrimdışı çalışan PBR doku fabrikası.
 * Her malzeme için:
 * - Albedo (renk): keskin hatlı, dikişsiz (tileable) desen
 * - Normal Map: önce gri tonlamalı yükseklik haritası çizilir, sonra Sobel filtresiyle
 *   gerçek tangent-space normal haritasına dönüştürülür
 * - Metallic-Roughness (Yeşil = pürüzlülük, Mavi = metaliklik)
 * Dışarıdan hiçbir görsel dosyası indirilmez.
 */
export class TextureFactory {
  private readonly scene: Scene;
  private readonly createdTextures: DynamicTexture[] = [];
  private disposed = false;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  /**
   * Keskin hatlı kumtaşı blok duvar dokusu (derz araları + blok başına ton farkı).
   * Dünya ölçekli UV ile kullanılır; doku tekrar ölçeği mesh UV'lerinden gelir (uScale = 1).
   */
  public createSandstoneTextures(
    id: string,
    baseColor: Rgb,
    mortarColor: Rgb,
    seed: number,
    rows: number = 8,
  ): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 1, 1);
    const bump = this.allocTex(`${id}-bump`, 1, 1);
    const mr = this.allocTex(`${id}-mr`, 1, 1);

    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    const mCtx = mr.getContext();

    // Harç (derz) tabanı: koyu renk, alçak yükseklik, çok mat
    aCtx.fillStyle = `rgb(${mortarColor[0]}, ${mortarColor[1]}, ${mortarColor[2]})`;
    aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    bCtx.fillStyle = 'rgb(46, 46, 46)';
    bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    mCtx.fillStyle = 'rgb(0, 248, 0)';
    mCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    const rowH = TEX_SIZE / rows;
    const joint = 3; // her kenarda 3 px → ~6 px derz

    for (let r = 0; r < rows; r += 1) {
      const y = r * rowH;
      const widths = splitRowIntoBlocks(TEX_SIZE, 72, 156, rand);
      let x = Math.floor(rand() * TEX_SIZE); // satır kaydırması (şaşırtmalı örgü)

      for (const w of widths) {
        const shade = (rand() - 0.5) * 30;
        const warm = (rand() - 0.5) * 8;
        const cr = clampByte(baseColor[0] + shade + warm);
        const cg = clampByte(baseColor[1] + shade * 0.92);
        const cb = clampByte(baseColor[2] + shade * 0.82 - warm);

        const bx = x + joint;
        const by = y + joint;
        const bw = w - joint * 2;
        const bh = rowH - joint * 2;

        // Albedo: blok gövdesi + ince üst ışık / alt gölge kenarı (keskin)
        aCtx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
        this.wrapRect(aCtx, bx, by, bw, bh);
        aCtx.fillStyle = 'rgba(255, 246, 226, 0.12)';
        this.wrapRect(aCtx, bx, by, bw, 2);
        aCtx.fillStyle = 'rgba(70, 50, 30, 0.16)';
        this.wrapRect(aCtx, bx, by + bh - 2, bw, 2);

        // Yükseklik: 3 kademeli pah (bevel) → normal map'te belirgin taş kenarı
        const top = 190 + Math.floor(rand() * 50);
        bCtx.fillStyle = `rgb(${Math.round(top * 0.55)}, ${Math.round(top * 0.55)}, ${Math.round(top * 0.55)})`;
        this.wrapRect(bCtx, bx, by, bw, bh);
        bCtx.fillStyle = `rgb(${Math.round(top * 0.82)}, ${Math.round(top * 0.82)}, ${Math.round(top * 0.82)})`;
        this.wrapRect(bCtx, bx + 1, by + 1, bw - 2, bh - 2);
        bCtx.fillStyle = `rgb(${top}, ${top}, ${top})`;
        this.wrapRect(bCtx, bx + 2, by + 2, bw - 4, bh - 4);

        // Pürüzlülük: blok başına hafif fark
        const rough = 205 + Math.floor(rand() * 35);
        mCtx.fillStyle = `rgb(0, ${rough}, 0)`;
        this.wrapRect(mCtx, bx, by, bw, bh);

        // Kenar kırıkları (yıpranma): blok kenarında küçük oyuklar
        const chips = Math.floor(rand() * 3);
        for (let c = 0; c < chips; c += 1) {
          const cw = 6 + Math.floor(rand() * 12);
          const ch = 4 + Math.floor(rand() * 6);
          const onTop = rand() > 0.5;
          const cx = bx + Math.floor(rand() * Math.max(1, bw - cw));
          const cy = onTop ? by : by + bh - ch;
          aCtx.fillStyle = `rgb(${clampByte(cr - 26)}, ${clampByte(cg - 26)}, ${clampByte(cb - 24)})`;
          this.wrapRect(aCtx, cx, cy, cw, ch);
          bCtx.fillStyle = 'rgb(92, 92, 92)';
          this.wrapRect(bCtx, cx, cy, cw, ch);
        }

        x = (x + w) % TEX_SIZE;
      }
    }

    // Küçük gözenekler (1-2 px, keskin)
    for (let i = 0; i < 900; i += 1) {
      const px = Math.floor(rand() * TEX_SIZE);
      const py = Math.floor(rand() * TEX_SIZE);
      const s = rand() > 0.8 ? 2 : 1;
      aCtx.fillStyle = 'rgba(80, 58, 36, 0.35)';
      aCtx.fillRect(px, py, s, s);
      bCtx.fillStyle = 'rgba(30, 30, 30, 0.5)';
      bCtx.fillRect(px, py, s, s);
    }

    // Piksel düzeyinde ince kum taneciği + çok düşük frekanslı dikişsiz ton farkı
    const tint = createTileableNoise(6, seed + 11);
    this.processPixels(albedo, (x, y, d, o) => {
      const t = (tint(x / TEX_SIZE, y / TEX_SIZE) - 0.5) * 16;
      const g = (rand() - 0.5) * 12;
      d[o] = clampByte((d[o] ?? 0) + t + g);
      d[o + 1] = clampByte((d[o + 1] ?? 0) + t * 0.92 + g);
      d[o + 2] = clampByte((d[o + 2] ?? 0) + t * 0.8 + g);
    });

    albedo.update();
    mr.update();
    this.convertToNormalMap(bump, 2.6, 0.05, seed + 23);
    return { albedo, bump, metallicRoughness: mr };
  }

  /**
   * Sıvalı duvar: dikişsiz hafif ton farkı, ince sıva pürüzü ve keskin kenarlı
   * dökülmüş sıva yamaları (altından taş görünür).
   */
  public createPlasterTextures(id: string, seed: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 1, 1);
    const bump = this.allocTex(`${id}-bump`, 1, 1);
    const mr = this.allocTex(`${id}-mr`, 1, 1);

    mr.getContext().fillStyle = 'rgb(0, 228, 0)';
    mr.getContext().fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    const low = createTileableNoise(5, seed + 1);
    const fine = createTileableNoise(64, seed + 2);
    const peel = createTileableNoise(9, seed + 3);
    const base: Rgb = [226, 204, 168];

    this.processPixelPair(albedo, bump, (x, y, a, b, o) => {
      const u = x / TEX_SIZE;
      const v = y / TEX_SIZE;
      const tone = (low(u, v) - 0.5) * 22;
      const grain = (rand() - 0.5) * 10;
      const f = fine(u, v);
      const peeled = peel(u, v) < 0.2;
      if (peeled) {
        a[o] = clampByte(base[0] - 44 + grain);
        a[o + 1] = clampByte(base[1] - 50 + grain);
        a[o + 2] = clampByte(base[2] - 52 + grain);
        const h = 70 + f * 30;
        b[o] = b[o + 1] = b[o + 2] = clampByte(h);
      } else {
        a[o] = clampByte(base[0] + tone + grain);
        a[o + 1] = clampByte(base[1] + tone * 0.94 + grain);
        a[o + 2] = clampByte(base[2] + tone * 0.85 + grain);
        const h = 160 + f * 40 + (rand() - 0.5) * 14;
        b[o] = b[o + 1] = b[o + 2] = clampByte(h);
      }
      a[o + 3] = 255;
      b[o + 3] = 255;
    });

    albedo.update();
    mr.update();
    this.convertToNormalMap(bump, 2.2, 0, seed);
    return { albedo, bump, metallicRoughness: mr };
  }

  /**
   * Çöl zemini: ince taneli kum, dikişsiz rüzgar dalgacıkları, tozlu lekeler ve çakıllar.
   */
  public createDesertGroundTextures(id: string, seed: number, tiles: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, tiles, tiles);
    const bump = this.allocTex(`${id}-bump`, tiles, tiles);
    const mr = this.allocTex(`${id}-mr`, tiles, tiles);

    mr.getContext().fillStyle = 'rgb(0, 240, 0)';
    mr.getContext().fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    const low = createTileableNoise(4, seed + 1);
    const mid = createTileableNoise(16, seed + 2);
    const fine = createTileableNoise(96, seed + 3);
    const base: Rgb = [205, 178, 134];
    const twoPi = Math.PI * 2;

    this.processPixelPair(albedo, bump, (x, y, a, b, o) => {
      const u = x / TEX_SIZE;
      const v = y / TEX_SIZE;
      const patch = low(u, v);
      const m = mid(u, v);
      // Tam sayı frekanslar + periyodik gürültü → dikişsiz rüzgar dalgacığı
      const ripple = Math.sin((v * 9 + u * 2 + patch * 1.3) * twoPi);
      const grain = rand() - 0.5;
      const tone = (patch - 0.5) * 26 + (m - 0.5) * 12 + ripple * 3;

      a[o] = clampByte(base[0] + tone + grain * 22);
      a[o + 1] = clampByte(base[1] + tone * 0.92 + grain * 20);
      a[o + 2] = clampByte(base[2] + tone * 0.8 + grain * 18);
      a[o + 3] = 255;

      const h = 128 + ripple * 14 + (fine(u, v) - 0.5) * 50 + grain * 40;
      b[o] = b[o + 1] = b[o + 2] = clampByte(h);
      b[o + 3] = 255;
    });

    // Küçük çakıl taşları (keskin, kabarık)
    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    for (let i = 0; i < 320; i += 1) {
      const px = Math.floor(rand() * (TEX_SIZE - 6));
      const py = Math.floor(rand() * (TEX_SIZE - 6));
      const s = 2 + Math.floor(rand() * 3);
      const dark = rand() > 0.45;
      aCtx.fillStyle = dark ? 'rgb(132, 104, 72)' : 'rgb(228, 212, 182)';
      aCtx.fillRect(px, py, s, s);
      bCtx.fillStyle = 'rgb(225, 225, 225)';
      bCtx.fillRect(px, py, s, s);
    }

    albedo.update();
    mr.update();
    this.convertToNormalMap(bump, 1.6, 0, seed);
    return { albedo, bump, metallicRoughness: mr };
  }

  /**
   * Dökme beton siper: dikişsiz leke/ton farkı, gözenekler ve keskin çatlaklar.
   */
  public createConcreteTextures(id: string, seed: number): ProceduralPbrTextures {
    const rand = mulberry32(seed);
    const albedo = this.allocTex(`${id}-albedo`, 1, 1);
    const bump = this.allocTex(`${id}-bump`, 1, 1);
    const mr = this.allocTex(`${id}-mr`, 1, 1);

    mr.getContext().fillStyle = 'rgb(0, 226, 0)';
    mr.getContext().fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    const low = createTileableNoise(6, seed + 1);
    const fine = createTileableNoise(48, seed + 2);
    const base: Rgb = [158, 153, 143];

    this.processPixelPair(albedo, bump, (x, y, a, b, o) => {
      const u = x / TEX_SIZE;
      const v = y / TEX_SIZE;
      const tone = (low(u, v) - 0.5) * 30;
      const grain = (rand() - 0.5) * 12;
      const pore = rand() > 0.992;
      a[o] = clampByte(base[0] + tone + grain - (pore ? 40 : 0));
      a[o + 1] = clampByte(base[1] + tone + grain - (pore ? 40 : 0));
      a[o + 2] = clampByte(base[2] + tone * 0.95 + grain - (pore ? 38 : 0));
      a[o + 3] = 255;
      const h = 150 + (fine(u, v) - 0.5) * 40 + grain - (pore ? 90 : 0);
      b[o] = b[o + 1] = b[o + 2] = clampByte(h);
      b[o + 3] = 255;
    });

    // Keskin ince çatlaklar (doku kenarına taşmadan)
    const aCtx = albedo.getContext();
    const bCtx = bump.getContext();
    aCtx.strokeStyle = 'rgba(58, 55, 50, 0.7)';
    bCtx.strokeStyle = 'rgb(30, 30, 30)';
    aCtx.lineWidth = 1.5;
    bCtx.lineWidth = 2;
    for (let c = 0; c < 5; c += 1) {
      let cx = 70 + rand() * (TEX_SIZE - 140);
      let cy = 70 + rand() * (TEX_SIZE - 140);
      aCtx.beginPath();
      bCtx.beginPath();
      aCtx.moveTo(cx, cy);
      bCtx.moveTo(cx, cy);
      for (let s = 0; s < 6; s += 1) {
        cx = Math.min(TEX_SIZE - 10, Math.max(10, cx + (rand() - 0.5) * 40));
        cy = Math.min(TEX_SIZE - 10, Math.max(10, cy + (rand() - 0.5) * 40));
        aCtx.lineTo(cx, cy);
        bCtx.lineTo(cx, cy);
      }
      aCtx.stroke();
      bCtx.stroke();
    }

    albedo.update();
    mr.update();
    this.convertToNormalMap(bump, 2.0, 0, seed);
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
      bCtx.fillStyle = grain > 0 ? 'rgba(170, 170, 170, 0.5)' : 'rgba(130, 130, 130, 0.5)';
      bCtx.fillRect(0, y, TEX_SIZE, 2);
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
    mr.update();
    this.convertToNormalMap(bump, 2.0, 0, seed);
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
      const dark = rand() > 0.5;
      aCtx.fillStyle = dark ? 'rgba(30, 18, 8, 0.16)' : 'rgba(130, 88, 48, 0.12)';
      aCtx.fillRect(x, 0, 2, TEX_SIZE);
      bCtx.fillStyle = dark ? 'rgba(110, 110, 110, 0.5)' : 'rgba(165, 165, 165, 0.5)';
      bCtx.fillRect(x, 0, 2, TEX_SIZE);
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
    mr.update();
    this.convertToNormalMap(bump, 2.0, 0, seed);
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

  /**
   * Duvar dibi "sahte Ambient Occlusion" gradyanı.
   * İkinci UV kanalıyla (uv2.v = yükseklik / aoHeight) okunur: v = 0 zemin (koyu toz),
   * v ≥ 1 temiz duvar. Kenar sıkıştırma (clamp) sayesinde yüksek duvarlarda tekrar etmez.
   */
  public createAoGradientTexture(id: string): DynamicTexture {
    const tex = new DynamicTexture(id, { width: 8, height: 128 }, this.scene, false);
    const ctx = tex.getContext();
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    // Canvas üstü = v 1 (temiz üst duvar), altı = v 0 (zemin birleşim tozu/gölgesi)
    grad.addColorStop(0, 'rgb(255, 255, 255)');
    grad.addColorStop(0.45, 'rgb(248, 242, 232)');
    grad.addColorStop(0.78, 'rgb(178, 156, 126)');
    grad.addColorStop(1, 'rgb(106, 86, 62)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 8, 128);
    tex.update();
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    tex.coordinatesIndex = 1;
    this.createdTextures.push(tex);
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

  /**
   * Bump canvas'ındaki gri tonlamalı yükseklik haritasını Sobel ile normal map'e çevirir.
   */
  private convertToNormalMap(tex: DynamicTexture, strength: number, fineNoise: number, seed: number): void {
    const ctx = tex.getContext();
    const img = ctx.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
    const heights = heightFromRgba(img.data, TEX_SIZE, TEX_SIZE);
    if (fineNoise > 0) {
      const rand = mulberry32(seed);
      for (let i = 0; i < heights.length; i += 1) {
        heights[i] = (heights[i] ?? 0) + (rand() - 0.5) * fineNoise;
      }
    }
    img.data.set(heightToNormalRgba(heights, TEX_SIZE, TEX_SIZE, strength));
    ctx.putImageData(img, 0, 0);
    tex.update();
  }

  /** Tek bir dokunun piksellerini yerinde düzenler. */
  private processPixels(
    tex: DynamicTexture,
    fn: (x: number, y: number, data: Uint8ClampedArray, offset: number) => void,
  ): void {
    const ctx = tex.getContext();
    const img = ctx.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
    for (let y = 0; y < TEX_SIZE; y += 1) {
      for (let x = 0; x < TEX_SIZE; x += 1) {
        fn(x, y, img.data, (y * TEX_SIZE + x) * 4);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /** Albedo ve yükseklik dokularını aynı piksel döngüsünde birlikte üretir. */
  private processPixelPair(
    texA: DynamicTexture,
    texB: DynamicTexture,
    fn: (x: number, y: number, a: Uint8ClampedArray, b: Uint8ClampedArray, offset: number) => void,
  ): void {
    const ctxA = texA.getContext();
    const ctxB = texB.getContext();
    const imgA = ctxA.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
    const imgB = ctxB.getImageData(0, 0, TEX_SIZE, TEX_SIZE);
    for (let y = 0; y < TEX_SIZE; y += 1) {
      for (let x = 0; x < TEX_SIZE; x += 1) {
        fn(x, y, imgA.data, imgB.data, (y * TEX_SIZE + x) * 4);
      }
    }
    ctxA.putImageData(imgA, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
  }

  /** Yatayda doku kenarından taşan dikdörtgeni karşı kenara sarar (dikişsiz). */
  private wrapRect(
    ctx: ReturnType<DynamicTexture['getContext']>,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    if (w <= 0 || h <= 0) {
      return;
    }
    ctx.fillRect(x, y, w, h);
    if (x + w > TEX_SIZE) {
      ctx.fillRect(x - TEX_SIZE, y, w, h);
    }
  }

  private allocTex(name: string, uScale: number, vScale: number): DynamicTexture {
    const tex = new DynamicTexture(
      name,
      { width: TEX_SIZE, height: TEX_SIZE },
      this.scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = uScale;
    tex.vScale = vScale;
    const maxCapsAniso = this.scene.getEngine().getCaps().maxAnisotropy || 4;
    tex.anisotropicFilteringLevel = Math.max(4, Math.min(8, maxCapsAniso));
    this.createdTextures.push(tex);
    return tex;
  }
}
