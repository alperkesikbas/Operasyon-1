/**
 * Saf (Babylon'dan bağımsız) tek parça kemer geometrisi üreticisi.
 *
 * Kemer; iki sütun + üst taş kuşaktan oluşan ve ortasında yarım daire / basık elips
 * açıklık bulunan TEK bir kapalı katı gövdedir (ters "U" profilinin derinlik boyunca
 * ekstrüzyonu). Ayrı ayrı döndürülmüş taş blokları olmadığı için hiçbir parça kaymaz,
 * ters dönmez veya havada asılı kalmaz.
 *
 * Yerel eksenler: X = genişlik, Y = yukarı, Z = duvar kalınlığı. Orijin = açıklığın
 * zemindeki orta noktası.
 */

export interface ArchShapeParams {
  /** İki sütun arasındaki net geçiş genişliği (m) */
  openingWidth: number;
  /** Tek sütun genişliği (m) */
  pillarWidth: number;
  /** Duvar kalınlığı (m) */
  depth: number;
  /** Kemer eğrisinin başladığı yükseklik (m) */
  springY: number;
  /** Kemer yüksekliği (springY'den tepeye, m). halfSpan'e eşitse tam yarım daire. */
  rise: number;
  /** Kemer gövdesinin üst düz yüzeyi (m) */
  topY: number;
  /** Kemer eğrisi segment sayısı (yumuşaklık) */
  segments: number;
  /** Ana doku tekrar boyu (1 doku = kaç metre) */
  metersPerTile: number;
  /** Duvar dibi toz/AO şeridi yüksekliği (m) */
  aoHeight: number;
}

export interface ArchGeometryData {
  positions: number[];
  normals: number[];
  uvs: number[];
  uvs2: number[];
  indices: number[];
}

type Vec3 = [number, number, number];

/**
 * Babylon.js (sol el koordinat sistemi) ön yüz kuralı: üçgen (a, b, c) için
 * cross(b - a, c - a) vektörü yüzey normalinin TERSİ yönündedir
 * (CreatePlane: normal = -Z, indeksler 0-1-2 → cross = +Z).
 */
export function isBabylonFrontFacing(a: Vec3, b: Vec3, c: Vec3, normal: Vec3): boolean {
  const e1x = b[0] - a[0];
  const e1y = b[1] - a[1];
  const e1z = b[2] - a[2];
  const e2x = c[0] - a[0];
  const e2y = c[1] - a[1];
  const e2z = c[2] - a[2];
  const cx = e1y * e2z - e1z * e2y;
  const cy = e1z * e2x - e1x * e2z;
  const cz = e1x * e2y - e1y * e2x;
  return cx * normal[0] + cy * normal[1] + cz * normal[2] < 0;
}

/**
 * Kemer eğrisi açılarını (PI → 0) ve dış dikdörtgen köşelerine denk gelen açıları üretir.
 */
function buildArcAngles(p: ArchShapeParams): number[] {
  const halfSpan = p.openingWidth / 2;
  const halfOuter = halfSpan + p.pillarWidth;
  const angles: number[] = [];
  for (let i = 0; i <= p.segments; i += 1) {
    angles.push(Math.PI * (1 - i / p.segments));
  }
  // Işın dış köşeden geçecek şekilde açı: (cos θ·halfSpan, sin θ·rise) ∥ (halfOuter, topY - springY)
  const cornerAngle = Math.atan2((p.topY - p.springY) / p.rise, halfOuter / halfSpan);
  angles.push(cornerAngle, Math.PI - cornerAngle);
  angles.sort((a, b) => b - a);
  // Çok yakın açıları ayıkla
  const unique: number[] = [];
  for (const a of angles) {
    const last = unique[unique.length - 1];
    if (last === undefined || Math.abs(last - a) > 1e-4) {
      unique.push(a);
    }
  }
  return unique;
}

export function buildArchGeometry(p: ArchShapeParams): ArchGeometryData {
  if (p.springY <= 0 || p.rise <= 0 || p.topY <= p.springY + p.rise) {
    throw new Error('Geçersiz kemer ölçüsü: topY, kemer tepesinden yüksek olmalı.');
  }

  const halfSpan = p.openingWidth / 2;
  const halfOuter = halfSpan + p.pillarWidth;
  const zFront = -p.depth / 2;
  const zBack = p.depth / 2;
  const tile = p.metersPerTile;

  const data: ArchGeometryData = { positions: [], normals: [], uvs: [], uvs2: [], indices: [] };

  const pushVertex = (pos: Vec3, n: Vec3, u: number, v: number, aoV: number): number => {
    const index = data.positions.length / 3;
    data.positions.push(pos[0], pos[1], pos[2]);
    data.normals.push(n[0], n[1], n[2]);
    data.uvs.push(u / tile, v / tile);
    data.uvs2.push(0.5, aoV);
    return index;
  };

  const aoFor = (y: number): number => y / p.aoHeight;

  /** Düz (tek normalli) dörtgen ekler; sargı yönü normale göre otomatik düzeltilir. */
  const addFlatQuad = (
    corners: [Vec3, Vec3, Vec3, Vec3],
    n: Vec3,
    uvOf: (pos: Vec3) => [number, number],
    aoOf: (pos: Vec3) => number,
  ): void => {
    const idx = corners.map((c) => {
      const [u, v] = uvOf(c);
      return pushVertex(c, n, u, v, aoOf(c));
    });
    addTri(idx[0] ?? 0, idx[1] ?? 0, idx[2] ?? 0, corners[0], corners[1], corners[2], n);
    addTri(idx[0] ?? 0, idx[2] ?? 0, idx[3] ?? 0, corners[0], corners[2], corners[3], n);
  };

  const addTri = (ia: number, ib: number, ic: number, a: Vec3, b: Vec3, c: Vec3, n: Vec3): void => {
    // Dejenere (sıfır alanlı) üçgenleri atla
    const area =
      Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) +
      Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) +
      Math.abs((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]));
    if (area < 1e-9) {
      return;
    }
    if (isBabylonFrontFacing(a, b, c, n)) {
      data.indices.push(ia, ib, ic);
    } else {
      data.indices.push(ia, ic, ib);
    }
  };

  // ---------------------------------------------------------------------------
  // 1) Kemer eğrisi (iç kenar) ve ışın izdüşümüyle dış kenar noktaları
  // ---------------------------------------------------------------------------
  const angles = buildArcAngles(p);
  const inner: Array<[number, number]> = [];
  const outer: Array<[number, number]> = [];
  for (const theta of angles) {
    const dx = Math.cos(theta) * halfSpan;
    const dy = Math.sin(theta) * p.rise;
    inner.push([dx, p.springY + dy]);

    let t = Number.POSITIVE_INFINITY;
    if (Math.abs(dx) > 1e-9) {
      t = Math.min(t, halfOuter / Math.abs(dx));
    }
    if (dy > 1e-9) {
      t = Math.min(t, (p.topY - p.springY) / dy);
    }
    outer.push([dx * t, p.springY + dy * t]);
  }

  // ---------------------------------------------------------------------------
  // 2) Ön (−Z) ve arka (+Z) yüzler: kemer bölgesi + iki sütun
  // ---------------------------------------------------------------------------
  const faceSides: Array<{ z: number; n: Vec3 }> = [
    { z: zFront, n: [0, 0, -1] },
    { z: zBack, n: [0, 0, 1] },
  ];
  const frontUv = (pos: Vec3): [number, number] => [pos[0], pos[1]];
  const yAo = (pos: Vec3): number => aoFor(pos[1]);

  for (const side of faceSides) {
    const z = side.z;
    for (let i = 0; i < inner.length - 1; i += 1) {
      const a = inner[i] ?? [0, 0];
      const b = inner[i + 1] ?? [0, 0];
      const c = outer[i + 1] ?? [0, 0];
      const d = outer[i] ?? [0, 0];
      addFlatQuad(
        [
          [a[0], a[1], z],
          [b[0], b[1], z],
          [c[0], c[1], z],
          [d[0], d[1], z],
        ],
        side.n,
        frontUv,
        yAo,
      );
    }
    // Sol ve sağ sütun yüzleri (zeminden kemer başlangıcına)
    for (const sign of [-1, 1]) {
      addFlatQuad(
        [
          [sign * halfSpan, 0, z],
          [sign * halfSpan, p.springY, z],
          [sign * halfOuter, p.springY, z],
          [sign * halfOuter, 0, z],
        ],
        side.n,
        frontUv,
        yAo,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 3) İç kemer yüzeyi (intrados): sol söve → kemer kavisi → sağ söve
  //    Kavis boyunca yumuşak normaller, açıklığın merkezine doğru bakar.
  // ---------------------------------------------------------------------------
  const intrados: Array<{ x: number; y: number; n: Vec3 }> = [];
  intrados.push({ x: -halfSpan, y: 0, n: [1, 0, 0] });
  for (const theta of angles) {
    const x = Math.cos(theta) * halfSpan;
    const y = p.springY + Math.sin(theta) * p.rise;
    // Elips iç normali: −∇((x/a)² + ((y−s)/b)²)
    let nx = -x / (halfSpan * halfSpan);
    let ny = -(y - p.springY) / (p.rise * p.rise);
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    intrados.push({ x, y, n: [nx, ny, 0] });
  }
  intrados.push({ x: halfSpan, y: 0, n: [-1, 0, 0] });

  let arcLength = 0;
  let prevIdxFront = -1;
  let prevIdxBack = -1;
  let prev: { x: number; y: number; n: Vec3 } | null = null;
  for (const pt of intrados) {
    if (prev) {
      arcLength += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    }
    // Söve köşelerinde keskin kenar için ayrı normalli kopya noktalar
    const iF = pushVertex([pt.x, pt.y, zFront], pt.n, zFront, arcLength, aoFor(pt.y));
    const iB = pushVertex([pt.x, pt.y, zBack], pt.n, zBack, arcLength, aoFor(pt.y));
    if (prev && prevIdxFront >= 0) {
      const avgN: Vec3 = [(prev.n[0] + pt.n[0]) / 2, (prev.n[1] + pt.n[1]) / 2, 0];
      const a: Vec3 = [prev.x, prev.y, zFront];
      const b: Vec3 = [pt.x, pt.y, zFront];
      const c: Vec3 = [pt.x, pt.y, zBack];
      const d: Vec3 = [prev.x, prev.y, zBack];
      addTri(prevIdxFront, iF, iB, a, b, c, avgN);
      addTri(prevIdxFront, iB, prevIdxBack, a, c, d, avgN);
    }
    prevIdxFront = iF;
    prevIdxBack = iB;
    prev = pt;
  }

  // ---------------------------------------------------------------------------
  // 4) Dış yüzeyler: sol dış yan, üst düz yüzey, sağ dış yan
  // ---------------------------------------------------------------------------
  const sideUv = (pos: Vec3): [number, number] => [pos[2], pos[1]];
  addFlatQuad(
    [
      [-halfOuter, 0, zFront],
      [-halfOuter, p.topY, zFront],
      [-halfOuter, p.topY, zBack],
      [-halfOuter, 0, zBack],
    ],
    [-1, 0, 0],
    sideUv,
    yAo,
  );
  addFlatQuad(
    [
      [halfOuter, 0, zFront],
      [halfOuter, p.topY, zFront],
      [halfOuter, p.topY, zBack],
      [halfOuter, 0, zBack],
    ],
    [1, 0, 0],
    sideUv,
    yAo,
  );
  addFlatQuad(
    [
      [-halfOuter, p.topY, zFront],
      [halfOuter, p.topY, zFront],
      [halfOuter, p.topY, zBack],
      [-halfOuter, p.topY, zBack],
    ],
    [0, 1, 0],
    (pos) => [pos[0], pos[2]],
    () => 1,
  );

  return data;
}
