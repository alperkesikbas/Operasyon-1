/**
 * Saf (Babylon'dan bağımsız) dünya ölçekli UV hesaplayıcı.
 *
 * Babylon'un CreateBox'u her yüze 0..1 UV verir; bu yüzden 20 metrelik bir duvarla
 * 1 metrelik bir kutu aynı dokuyu gösterir ve uzun duvarlarda doku yatay olarak SÜNER.
 * Bu modül her köşe noktasının gerçek metre konumundan UV üretir:
 * böylece her yüzeyde doku yoğunluğu aynı kalır (1 doku = metersPerTile metre).
 *
 * Ayrıca ikinci UV kanalı (uv2) için duvar dibinden yükseğe doğru 0..1 değer üretir;
 * bu kanal "sahte Ambient Occlusion" (dipte toz/kararma) dokusunu okumak için kullanılır.
 */

export interface WorldUvOptions {
  /** 1 doku tekrarının metre karşılığı */
  metersPerTile: number;
  /** Mesh'in dünya konumu (dönüşsüz kaydırma; komşu duvarlarda derzlerin hizalanması için) */
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  /** Duvar dibindeki toz/AO şeridinin yüksekliği (m) */
  aoHeight: number;
}

export interface WorldUvResult {
  uvs: Float32Array;
  uvs2: Float32Array;
}

/**
 * Konum + normal dizilerinden kutu izdüşümlü (box-projected) dünya UV'leri hesaplar.
 * - Yan yüzler (normal yatay): u = yatay eksen, v = yükseklik
 * - Üst/alt yüzler (normal dikey): u = x, v = z
 */
export function computeWorldBoxUvs(
  positions: ArrayLike<number>,
  normals: ArrayLike<number>,
  opts: WorldUvOptions,
): WorldUvResult {
  const count = Math.floor(positions.length / 3);
  const uvs = new Float32Array(count * 2);
  const uvs2 = new Float32Array(count * 2);
  const inv = 1 / opts.metersPerTile;

  for (let i = 0; i < count; i += 1) {
    const x = (positions[i * 3] ?? 0) + opts.offsetX;
    const y = (positions[i * 3 + 1] ?? 0) + opts.offsetY;
    const z = (positions[i * 3 + 2] ?? 0) + opts.offsetZ;
    const nx = Math.abs(normals[i * 3] ?? 0);
    const ny = Math.abs(normals[i * 3 + 1] ?? 0);
    const nz = Math.abs(normals[i * 3 + 2] ?? 0);

    let u: number;
    let v: number;
    let ao: number;
    if (ny >= nx && ny >= nz) {
      // Üst / alt yüz
      u = x;
      v = z;
      ao = 1;
    } else if (nx >= nz) {
      // X'e bakan yan yüz
      u = z;
      v = y;
      ao = y / opts.aoHeight;
    } else {
      // Z'ye bakan yan yüz
      u = x;
      v = y;
      ao = y / opts.aoHeight;
    }

    uvs[i * 2] = u * inv;
    uvs[i * 2 + 1] = v * inv;
    uvs2[i * 2] = 0.5;
    uvs2[i * 2 + 1] = ao;
  }

  return { uvs, uvs2 };
}
