import { describe, expect, it } from 'vitest';
import { CreatePlaneVertexData } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { buildArchGeometry, isBabylonFrontFacing, ArchShapeParams } from '../../src/world/ArchGeometry';
import {
  createTileableNoise,
  heightToNormalRgba,
  mulberry32,
  splitRowIntoBlocks,
} from '../../src/world/NormalMapMath';
import { computeWorldBoxUvs } from '../../src/world/WorldUvMapping';

type V3 = [number, number, number];

const ARCH: ArchShapeParams = {
  openingWidth: 6.0,
  pillarWidth: 1.6,
  depth: 1.6,
  springY: 3.8,
  rise: 2.0,
  topY: 6.5,
  segments: 16,
  metersPerTile: 3,
  aoHeight: 1.4,
};

function vec(arr: ArrayLike<number>, i: number): V3 {
  return [arr[i * 3] ?? 0, arr[i * 3 + 1] ?? 0, arr[i * 3 + 2] ?? 0];
}

describe('Ön yüz sargı kuralı', () => {
  it('Babylon CreatePlane üçgenleriyle aynı kuralı kullanır', () => {
    const plane = CreatePlaneVertexData({ size: 1 });
    const pos = plane.positions ?? [];
    const nor = plane.normals ?? [];
    const idx = plane.indices ?? [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] ?? 0;
      const b = idx[t + 1] ?? 0;
      const c = idx[t + 2] ?? 0;
      expect(isBabylonFrontFacing(vec(pos, a), vec(pos, b), vec(pos, c), vec(nor, a))).toBe(true);
    }
  });
});

describe('Tek parça kemer geometrisi', () => {
  const geo = buildArchGeometry(ARCH);
  const vertexCount = geo.positions.length / 3;

  it('geçerli indeks, UV ve birim normal üretir', () => {
    expect(geo.indices.length % 3).toBe(0);
    expect(geo.indices.length).toBeGreaterThan(60);
    expect(geo.uvs.length).toBe(vertexCount * 2);
    expect(geo.uvs2.length).toBe(vertexCount * 2);
    for (const i of geo.indices) {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(vertexCount);
    }
    for (let i = 0; i < vertexCount; i += 1) {
      const n = vec(geo.normals, i);
      expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 5);
    }
    for (const v of [...geo.positions, ...geo.uvs, ...geo.uvs2]) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('tüm üçgenler dışa bakan normallerle tutarlı sarılır', () => {
    for (let t = 0; t < geo.indices.length; t += 3) {
      const a = geo.indices[t] ?? 0;
      const b = geo.indices[t + 1] ?? 0;
      const c = geo.indices[t + 2] ?? 0;
      const na = vec(geo.normals, a);
      const nb = vec(geo.normals, b);
      const nc = vec(geo.normals, c);
      const n: V3 = [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]];
      expect(isBabylonFrontFacing(vec(geo.positions, a), vec(geo.positions, b), vec(geo.positions, c), n)).toBe(true);
    }
  });

  it('gövde sınırlar içinde kalır ve geçiş açıklığı boş kalır', () => {
    const halfSpan = ARCH.openingWidth / 2;
    const halfOuter = halfSpan + ARCH.pillarWidth;
    for (let i = 0; i < vertexCount; i += 1) {
      const [x, y, z] = vec(geo.positions, i);
      expect(Math.abs(x)).toBeLessThanOrEqual(halfOuter + 1e-6);
      expect(y).toBeGreaterThanOrEqual(-1e-6);
      expect(y).toBeLessThanOrEqual(ARCH.topY + 1e-6);
      expect(Math.abs(z)).toBeLessThanOrEqual(ARCH.depth / 2 + 1e-6);
      // Açıklık içinde (kemer eğrisinin altında) hiçbir köşe noktası olmamalı
      if (Math.abs(x) < halfSpan - 1e-3) {
        const curveY =
          ARCH.springY + ARCH.rise * Math.sqrt(Math.max(0, 1 - (x / halfSpan) * (x / halfSpan)));
        expect(y).toBeGreaterThanOrEqual(curveY - 1e-3);
      }
    }
  });

  it('kemer tepesi kalınlığı topY ile uyumlu, hatalı ölçüyü reddeder', () => {
    expect(() => buildArchGeometry({ ...ARCH, topY: ARCH.springY + ARCH.rise - 0.1 })).toThrow();
  });
});

describe('Sobel normal map', () => {
  it('düz yükseklik haritası düz (0,0,1) normal verir', () => {
    const size = 8;
    const heights = new Float32Array(size * size).fill(0.5);
    const rgba = heightToNormalRgba(heights, size, size, 3);
    for (let i = 0; i < size * size; i += 1) {
      expect(rgba[i * 4]).toBe(128);
      expect(rgba[i * 4 + 1]).toBe(128);
      expect(rgba[i * 4 + 2]).toBe(255);
      expect(rgba[i * 4 + 3]).toBe(255);
    }
  });

  it('sağa doğru yükselen eğimde normal sola (−X) yatar, dikişsiz sarar', () => {
    const size = 16;
    const heights = new Float32Array(size * size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = x / size;
      }
    }
    const rgba = heightToNormalRgba(heights, size, size, 2);
    const mid = (8 * size + 8) * 4;
    expect(rgba[mid] ?? 255).toBeLessThan(128);
    expect(rgba[mid + 1]).toBe(128);
  });

  it('görüntüde yukarı doğru yükselen eğimde normal aşağı (−V) yatar', () => {
    const size = 16;
    const heights = new Float32Array(size * size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        heights[y * size + x] = 1 - y / size; // üst (y=0) yüksek
      }
    }
    const rgba = heightToNormalRgba(heights, size, size, 2);
    const mid = (8 * size + 8) * 4;
    expect(rgba[mid + 1] ?? 255).toBeLessThan(128);
  });
});

describe('Dikişsiz doku yardımcıları', () => {
  it('blok satırı tam genişliği doldurur ve sınırlara uyar', () => {
    const rand = mulberry32(7);
    for (let r = 0; r < 20; r += 1) {
      const widths = splitRowIntoBlocks(512, 70, 150, rand);
      expect(widths.reduce((s, w) => s + w, 0)).toBe(512);
      for (const w of widths) {
        expect(w).toBeGreaterThanOrEqual(70);
      }
    }
  });

  it('periyodik gürültü kenarlarda birebir sarar', () => {
    const noise = createTileableNoise(8, 3);
    for (let i = 0; i < 10; i += 1) {
      const t = i / 10;
      expect(noise(0, t)).toBeCloseTo(noise(1, t), 6);
      expect(noise(t, 0)).toBeCloseTo(noise(t, 1), 6);
    }
  });
});

describe('Dünya ölçekli kutu UV', () => {
  it('uzun duvarda doku sünmez: UV metre ile orantılı', () => {
    // 20 m genişlik (X), 4 m yükseklik, -Z yüzüne bakan dört köşe
    const positions = [-10, -2, -1, 10, -2, -1, 10, 2, -1, -10, 2, -1];
    const normals = [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1];
    const { uvs, uvs2 } = computeWorldBoxUvs(positions, normals, {
      metersPerTile: 2,
      offsetX: 0,
      offsetY: 2,
      offsetZ: 0,
      aoHeight: 1.5,
    });
    const du = (uvs[2] ?? 0) - (uvs[0] ?? 0);
    const dv = (uvs[5] ?? 0) - (uvs[3] ?? 0);
    expect(du).toBeCloseTo(10, 5); // 20 m / 2 m
    expect(dv).toBeCloseTo(2, 5); // 4 m / 2 m
    expect(uvs2[1]).toBeCloseTo(0, 5); // zemin seviyesi = tam AO
    expect(uvs2[5] ?? 0).toBeGreaterThan(1); // tepe = AO yok
  });

  it('üst yüzlerde AO uygulanmaz', () => {
    const { uvs2 } = computeWorldBoxUvs([0, 0.5, 0], [0, 1, 0], {
      metersPerTile: 2,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      aoHeight: 1.5,
    });
    expect(uvs2[1]).toBe(1);
  });
});
