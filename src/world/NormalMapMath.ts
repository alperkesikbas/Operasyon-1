/**
 * Saf (Babylon'dan bağımsız) prosedürel doku matematiği.
 * - Yükseklik haritasından Sobel filtresiyle tangent-space Normal Map üretimi.
 * - Kenarları birbirine kusursuz bağlanan (seamless / tileable) değer gürültüsü.
 * Tüm örnekleme "wrap" (sarma) ile yapılır; böylece dokular tekrarlandığında dikiş izi oluşmaz.
 */

/**
 * Gri tonlamalı RGBA görüntüden (R kanalı) 0..1 aralığında yükseklik dizisi çıkarır.
 */
export function heightFromRgba(rgba: ArrayLike<number>, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    out[i] = (rgba[i * 4] ?? 0) / 255;
  }
  return out;
}

/**
 * Yükseklik haritasından (0..1) Sobel filtresiyle tangent-space Normal Map hesaplar.
 * Çıktı RGBA (0..255): R = X (sağa doğru +U), G = Y (yukarı doğru +V), B = Z (yüzeyden dışarı).
 * Canvas'ta Y aşağı doğru arttığı için görüntünün üstü = +V kabul edilir.
 *
 * @param strength Kabartma şiddeti (büyüdükçe derz araları daha derin görünür)
 */
export function heightToNormalRgba(
  heights: Float32Array,
  width: number,
  height: number,
  strength: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const h = (x: number, y: number): number => {
    const wx = (x + width) % width;
    const wy = (y + height) % height;
    return heights[wy * width + wx] ?? 0;
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      // Sobel çekirdekleri (yatay ve dikey türev)
      const gx =
        h(x + 1, y - 1) + 2 * h(x + 1, y) + h(x + 1, y + 1) -
        (h(x - 1, y - 1) + 2 * h(x - 1, y) + h(x - 1, y + 1));
      const gyDown =
        h(x - 1, y + 1) + 2 * h(x, y + 1) + h(x + 1, y + 1) -
        (h(x - 1, y - 1) + 2 * h(x, y - 1) + h(x + 1, y - 1));

      // Yüzey normali = (-dh/du, -dh/dv, 1); canvas'ta +y aşağı olduğundan dh/dv = -gyDown
      let nx = -gx * strength;
      let ny = gyDown * strength;
      let nz = 1;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const o = (y * width + x) * 4;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Deterministik sözde-rastgele sayı üreteci (her yüklemede aynı doku).
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Periyodik (tileable) 2B değer gürültüsü üreteci.
 * `cells` kadar hücreye bölünmüş ızgara her iki eksende sarar; 0..1 arası değer döner.
 */
export function createTileableNoise(cells: number, seed: number): (u: number, v: number) => number {
  const rand = mulberry32(seed);
  const grid = new Float32Array(cells * cells);
  for (let i = 0; i < grid.length; i += 1) {
    grid[i] = rand();
  }
  const at = (ix: number, iy: number): number =>
    grid[((iy % cells) + cells) % cells * cells + (((ix % cells) + cells) % cells)] ?? 0;
  const smooth = (t: number): number => t * t * (3 - 2 * t);

  return (u: number, v: number): number => {
    const x = u * cells;
    const y = v * cells;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const a = at(ix, iy);
    const b = at(ix + 1, iy);
    const c = at(ix, iy + 1);
    const d = at(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/**
 * Bir satırı tam `total` piksele kusursuz dolduran rastgele blok genişlikleri üretir
 * (son blok kalan boşluğa uydurulur; böylece doku yatayda dikişsiz sarar).
 */
export function splitRowIntoBlocks(
  total: number,
  minWidth: number,
  maxWidth: number,
  rand: () => number,
): number[] {
  const widths: number[] = [];
  let remaining = total;
  while (remaining > 0) {
    if (remaining <= maxWidth) {
      if (remaining < minWidth && widths.length > 0) {
        // Çok küçük kalan parçayı önceki bloğa ekle
        widths[widths.length - 1] = (widths[widths.length - 1] ?? 0) + remaining;
      } else {
        widths.push(remaining);
      }
      break;
    }
    const w = Math.round(minWidth + rand() * (maxWidth - minWidth));
    const clamped = Math.min(w, remaining - minWidth);
    widths.push(clamped);
    remaining -= clamped;
  }
  return widths;
}
