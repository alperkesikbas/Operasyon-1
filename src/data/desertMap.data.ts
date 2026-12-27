export type MapZoneId =
  | 'a_long'
  | 'mid'
  | 'short'
  | 'b_tunnels'
  | 'a_site'
  | 'b_site';

export type MaterialKind =
  | 'sandstone'
  | 'sandstoneDark'
  | 'trim'
  | 'concrete'
  | 'cobblestone'
  | 'woodCrate'
  | 'woodDark'
  | 'plaster'
  | 'siteA'
  | 'siteB';

export interface Vec3Data {
  x: number;
  y: number;
  z: number;
}

export interface BoxBlockData {
  id: string;
  zone: MapZoneId;
  material: MaterialKind;
  position: Vec3Data;
  size: { width: number; height: number; depth: number };
  rotationY?: number;
  rotationX?: number;
  rotationZ?: number;
  castShadow?: boolean;
  collidable?: boolean;
}

export interface ArchwayData {
  id: string;
  zone: MapZoneId;
  position: Vec3Data;
  /** Geçiş genişliği (iki sütun arası boşluk) */
  openingWidth: number;
  /** Sütun yüksekliği (kemer başlangıç yüksekliği) */
  pillarHeight: number;
  /** Duvar kalınlığı */
  depth: number;
  pillarWidth: number;
  rotationY?: number;
}

export interface MapZoneMeta {
  id: MapZoneId;
  label: string;
  center: Vec3Data;
  connectedTo: MapZoneId[];
}

export interface DesertMapDefinition {
  name: string;
  groundSize: number;
  zones: MapZoneMeta[];
  blocks: BoxBlockData[];
  arches: ArchwayData[];
}

/**
 * OPERASYON 1 — "Kum Hisarı" (Özgün 3 Koridorlu Taktiksel Çöl Haritası)
 *
 * Koordinat düzeni (yaklaşık 68m x 68m oynanabilir alan):
 * - Güney (-Z): Başlangıç avlusu (-28..-18) -> B Tunnels, Mid ve A Long'a açılır
 * - Sol (-X): B Tunnels -> Mid ara bağlantısı ve B Site'a açılır
 * - Orta (X ≈ 0): Mid geniş merkezi avlu -> Short rampası ve kuzey rotasyonuna açılır
 * - Orta-Sağ: Short yüksek taş geçit -> A Site'a çıkar
 * - Sağ (+X): A Long uzun açık çatışma koridoru -> A Site'a çıkar
 * - Kuzeydoğu: A Site (geniş, yükseltilmiş platformlu taktiksel alan)
 * - Kuzeybatı: B Site (dar, kemerli girişli, savunulabilir alan)
 */
export const DESERT_MAP_DATA: DesertMapDefinition = {
  name: 'Kum Hisarı',
  groundSize: 80,

  zones: [
    {
      id: 'a_long',
      label: 'A Long',
      center: { x: 24, y: 0, z: -4 },
      connectedTo: ['mid', 'a_site'],
    },
    {
      id: 'mid',
      label: 'Mid',
      center: { x: 0, y: 0, z: -2 },
      connectedTo: ['a_long', 'short', 'b_tunnels', 'a_site', 'b_site'],
    },
    {
      id: 'short',
      label: 'Short',
      center: { x: 11, y: 2.2, z: 6 },
      connectedTo: ['mid', 'a_site'],
    },
    {
      id: 'b_tunnels',
      label: 'B Tunnels',
      center: { x: -22, y: 0, z: -2 },
      connectedTo: ['mid', 'b_site'],
    },
    {
      id: 'a_site',
      label: 'A Site',
      center: { x: 20, y: 0.9, z: 22 },
      connectedTo: ['a_long', 'short', 'mid'],
    },
    {
      id: 'b_site',
      label: 'B Site',
      center: { x: -20, y: 0, z: 22 },
      connectedTo: ['b_tunnels', 'mid'],
    },
  ],

  arches: [
    // Mid güney ana kemerli girişi
    {
      id: 'arch-mid-south',
      zone: 'mid',
      position: { x: 0, y: 0, z: -15 },
      openingWidth: 6.4,
      pillarHeight: 4.4,
      depth: 1.6,
      pillarWidth: 1.6,
    },
    // Mid kuzey çift kemer girişi (rotasyon geçidi)
    {
      id: 'arch-mid-north',
      zone: 'mid',
      position: { x: 0, y: 0, z: 14 },
      openingWidth: 6.0,
      pillarHeight: 4.4,
      depth: 1.6,
      pillarWidth: 1.6,
    },
    // Mid -> B Tunnels bağlantı kemeri
    {
      id: 'arch-mid-to-btunnels',
      zone: 'b_tunnels',
      position: { x: -12, y: 0, z: -2 },
      openingWidth: 4.2,
      pillarHeight: 3.6,
      depth: 1.4,
      pillarWidth: 1.3,
      rotationY: Math.PI / 2,
    },
    // B Tunnels güney giriş kemeri
    {
      id: 'arch-btunnels-south',
      zone: 'b_tunnels',
      position: { x: -22, y: 0, z: -16 },
      openingWidth: 4.4,
      pillarHeight: 3.6,
      depth: 1.4,
      pillarWidth: 1.3,
    },
    // B Tunnels -> B Site çıkış kemeri
    {
      id: 'arch-btunnels-to-bsite',
      zone: 'b_site',
      position: { x: -22, y: 0, z: 13 },
      openingWidth: 4.4,
      pillarHeight: 3.8,
      depth: 1.5,
      pillarWidth: 1.4,
    },
    // A Long güney kemerli kapısı
    {
      id: 'arch-along-south',
      zone: 'a_long',
      position: { x: 24, y: 0, z: -15 },
      openingWidth: 5.4,
      pillarHeight: 4.4,
      depth: 1.5,
      pillarWidth: 1.5,
    },
    // A Long -> A Site açılış kemeri
    {
      id: 'arch-along-north',
      zone: 'a_site',
      position: { x: 24, y: 0, z: 11 },
      openingWidth: 6.2,
      pillarHeight: 4.6,
      depth: 1.5,
      pillarWidth: 1.5,
    },
    // B Site kuzeydoğu rotasyon kemeri
    {
      id: 'arch-bsite-east',
      zone: 'b_site',
      position: { x: -10, y: 0, z: 22 },
      openingWidth: 4.6,
      pillarHeight: 4.0,
      depth: 1.4,
      pillarWidth: 1.3,
      rotationY: Math.PI / 2,
    },
  ],

  blocks: [
    // =========================================================================
    // DIŞ ÇEVRE KALE DUVARLARI (Harita sınırı)
    // =========================================================================
    {
      id: 'perimeter-north',
      zone: 'a_site',
      material: 'plaster',
      position: { x: 0, y: 3.5, z: 33 },
      size: { width: 68, height: 7, depth: 2 },
    },
    {
      id: 'perimeter-south',
      zone: 'mid',
      material: 'plaster',
      position: { x: 0, y: 3.5, z: -33 },
      size: { width: 68, height: 7, depth: 2 },
    },
    {
      id: 'perimeter-east',
      zone: 'a_long',
      material: 'plaster',
      position: { x: 33, y: 3.5, z: 0 },
      size: { width: 2, height: 7, depth: 66 },
    },
    {
      id: 'perimeter-west',
      zone: 'b_tunnels',
      material: 'plaster',
      position: { x: -33, y: 3.5, z: 0 },
      size: { width: 2, height: 7, depth: 66 },
    },

    // =========================================================================
    // 1. A LONG (Sağ kanat — Uzun açık çatışma koridoru)
    // =========================================================================
    // A Long ile Mid/Short arasını ayıran uzun sıvalı duvar
    {
      id: 'along-west-wall-south',
      zone: 'a_long',
      material: 'plaster',
      position: { x: 16, y: 3.0, z: -10 },
      size: { width: 1.6, height: 6.0, depth: 18 },
    },
    {
      id: 'along-west-wall-north',
      zone: 'a_long',
      material: 'plaster',
      position: { x: 16, y: 3.0, z: 5 },
      size: { width: 1.6, height: 6.0, depth: 12 },
    },
    // A Long duvar üstü taş korniş şeridi (duvarla tam hizalı, taşma yok)
    {
      id: 'along-cornice',
      zone: 'a_long',
      material: 'trim',
      position: { x: 16, y: 6.18, z: -4.0 },
      size: { width: 1.9, height: 0.36, depth: 30 },
    },
    // A Long siperleri (beton barikatlar ve ahşap sandıklar)
    {
      id: 'along-concrete-1',
      zone: 'a_long',
      material: 'concrete',
      position: { x: 21.5, y: 0.75, z: -7.5 },
      size: { width: 3.6, height: 1.5, depth: 0.7 },
      rotationY: 0.14,
    },
    {
      id: 'along-concrete-2',
      zone: 'a_long',
      material: 'concrete',
      position: { x: 27.2, y: 0.75, z: -1.0 },
      size: { width: 3.8, height: 1.5, depth: 0.7 },
      rotationY: -0.18,
    },
    {
      id: 'along-crate-1',
      zone: 'a_long',
      material: 'woodCrate',
      position: { x: 20.5, y: 0.8, z: 4.0 },
      size: { width: 1.7, height: 1.6, depth: 1.7 },
      rotationY: 0.12,
    },
    {
      id: 'along-crate-2',
      zone: 'a_long',
      material: 'woodCrate',
      position: { x: 22.1, y: 0.55, z: 4.8 },
      size: { width: 1.2, height: 1.1, depth: 1.2 },
      rotationY: -0.25,
    },
    {
      id: 'along-corner-pit-wall',
      zone: 'a_long',
      material: 'sandstoneDark',
      position: { x: 29.0, y: 1.2, z: -10.5 },
      size: { width: 5.5, height: 2.4, depth: 1.2 },
    },

    // =========================================================================
    // 2. MID (Geniş merkezi avlu)
    // =========================================================================
    // Mid güney duvar kanatları (kemerin sol ve sağ yanı)
    {
      id: 'mid-south-wall-left',
      zone: 'mid',
      material: 'plaster',
      position: { x: -8.2, y: 2.8, z: -15 },
      size: { width: 7.2, height: 5.6, depth: 1.6 },
    },
    {
      id: 'mid-south-wall-right',
      zone: 'mid',
      material: 'plaster',
      position: { x: 10.2, y: 2.8, z: -15 },
      size: { width: 11.0, height: 5.6, depth: 1.6 },
    },
    // Mid kuzey duvar kanatları (kemerin sol ve sağ yanı)
    {
      id: 'mid-north-wall-left',
      zone: 'mid',
      material: 'plaster',
      position: { x: -7.5, y: 2.8, z: 14 },
      size: { width: 5.8, height: 5.6, depth: 1.6 },
    },
    {
      id: 'mid-north-wall-right',
      zone: 'mid',
      material: 'plaster',
      position: { x: 7.5, y: 2.8, z: 14 },
      size: { width: 5.8, height: 5.6, depth: 1.6 },
    },
    // Mid merkez taktiksel kapı/siper adası
    {
      id: 'mid-center-concrete-l',
      zone: 'mid',
      material: 'concrete',
      position: { x: -2.8, y: 0.85, z: -2.5 },
      size: { width: 2.8, height: 1.7, depth: 0.8 },
      rotationY: 0.28,
    },
    {
      id: 'mid-center-crate-1',
      zone: 'mid',
      material: 'woodCrate',
      position: { x: 2.6, y: 0.85, z: 2.2 },
      size: { width: 1.8, height: 1.7, depth: 1.8 },
      rotationY: -0.15,
    },
    {
      id: 'mid-center-crate-2',
      zone: 'mid',
      material: 'woodCrate',
      position: { x: 2.4, y: 2.2, z: 2.2 },
      size: { width: 1.15, height: 1.0, depth: 1.15 },
      rotationY: 0.3,
    },
    // Mid yükseltilmiş küçük taş kaldırım kenarı
    {
      id: 'mid-curb-west',
      zone: 'mid',
      material: 'cobblestone',
      position: { x: -9.5, y: 0.18, z: 5.0 },
      size: { width: 2.2, height: 0.36, depth: 10.0 },
    },
    // Mid kuzey çift ahşap kapı kanatları (aralık bırakılarak görüş hattı açılır)
    {
      id: 'mid-door-left',
      zone: 'mid',
      material: 'woodDark',
      position: { x: -2.0, y: 1.8, z: 14.0 },
      size: { width: 2.1, height: 3.6, depth: 0.24 },
      rotationY: 0.22,
    },
    {
      id: 'mid-door-right',
      zone: 'mid',
      material: 'woodDark',
      position: { x: 2.0, y: 1.8, z: 14.0 },
      size: { width: 2.1, height: 3.6, depth: 0.24 },
      rotationY: -0.22,
    },

    // =========================================================================
    // 3. SHORT (Mid'den A Site'a çıkan yüksek taş geçit)
    // =========================================================================
    // Mid'den Short'a çıkış parke taş rampası
    {
      id: 'short-ramp',
      zone: 'short',
      material: 'cobblestone',
      position: { x: 10.5, y: 1.05, z: -5.5 },
      size: { width: 4.4, height: 0.45, depth: 8.6 },
      rotationX: -0.25,
    },
    // Short yüksek yürüyüş platformu (Catwalk)
    {
      id: 'short-walkway',
      zone: 'short',
      material: 'cobblestone',
      position: { x: 11.2, y: 1.1, z: 5.5 },
      size: { width: 5.6, height: 2.2, depth: 14.0 },
    },
    // Short batı korkuluk duvarı (Mid'e bakan siper parapet)
    {
      id: 'short-parapet',
      zone: 'short',
      material: 'plaster',
      position: { x: 8.6, y: 2.75, z: 5.0 },
      size: { width: 0.55, height: 1.1, depth: 12.5 },
    },
    // Short üzerindeki ahşap siper sandığı
    {
      id: 'short-crate',
      zone: 'short',
      material: 'woodCrate',
      position: { x: 12.5, y: 2.85, z: 7.5 },
      size: { width: 1.3, height: 1.3, depth: 1.3 },
      rotationY: 0.2,
    },
    // Short -> A Site iniş/bağlantı rampası
    {
      id: 'short-to-asite-ramp',
      zone: 'short',
      material: 'cobblestone',
      position: { x: 13.0, y: 1.55, z: 14.5 },
      size: { width: 4.2, height: 0.45, depth: 5.0 },
      rotationX: 0.24,
    },

    // =========================================================================
    // 4. B TUNNELS (Sol kanat — Birbirine bağlı taş tüneller)
    // =========================================================================
    // Tünel doğu duvarı (Mid'e bakan sıvalı duvar, orta kemer boşluğu bırakılmış)
    {
      id: 'btunnel-east-wall-south',
      zone: 'b_tunnels',
      material: 'plaster',
      position: { x: -12, y: 2.8, z: -10.5 },
      size: { width: 1.6, height: 5.6, depth: 11.0 },
    },
    {
      id: 'btunnel-east-wall-north',
      zone: 'b_tunnels',
      material: 'plaster',
      position: { x: -12, y: 2.8, z: 7.2 },
      size: { width: 1.6, height: 5.6, depth: 12.4 },
    },
    // Tünel iç bölücü sütun ve kısa perde duvar (tüneli 2 odaya bağlar)
    {
      id: 'btunnel-inner-divider',
      zone: 'b_tunnels',
      material: 'sandstoneDark',
      position: { x: -26.5, y: 2.4, z: -1.5 },
      size: { width: 9.0, height: 4.8, depth: 1.4 },
    },
    // Tünel üst taş tavanı (gölge ve kapalı tünel atmosferi)
    {
      id: 'btunnel-roof-main',
      zone: 'b_tunnels',
      material: 'sandstoneDark',
      position: { x: -22.5, y: 4.9, z: -2.0 },
      size: { width: 19.5, height: 0.7, depth: 27.0 },
    },
    // Tünel içi destek sütunları ve ahşap sandıklar
    {
      id: 'btunnel-pillar-1',
      zone: 'b_tunnels',
      material: 'trim',
      position: { x: -19.5, y: 2.3, z: -8.0 },
      size: { width: 1.2, height: 4.6, depth: 1.2 },
    },
    {
      id: 'btunnel-pillar-2',
      zone: 'b_tunnels',
      material: 'trim',
      position: { x: -19.5, y: 2.3, z: 5.5 },
      size: { width: 1.2, height: 4.6, depth: 1.2 },
    },
    {
      id: 'btunnel-crate-1',
      zone: 'b_tunnels',
      material: 'woodCrate',
      position: { x: -26.0, y: 0.75, z: 4.5 },
      size: { width: 1.6, height: 1.5, depth: 1.6 },
      rotationY: 0.35,
    },

    // =========================================================================
    // 5. A SITE (Kuzeydoğu — Geniş taktiksel çatışma alanı)
    // =========================================================================
    // Yükseltilmiş A Site ana platformu
    {
      id: 'asite-platform',
      zone: 'a_site',
      material: 'cobblestone',
      position: { x: 21.5, y: 0.45, z: 22.5 },
      size: { width: 14.0, height: 0.9, depth: 12.0 },
    },
    // A Site batı çıkış rampası
    {
      id: 'asite-ramp-west',
      zone: 'a_site',
      material: 'cobblestone',
      position: { x: 12.6, y: 0.42, z: 22.5 },
      size: { width: 4.2, height: 0.35, depth: 5.0 },
      rotationZ: 0.21,
    },
    // A Site güney çıkış rampası (A Long yönü)
    {
      id: 'asite-ramp-south',
      zone: 'a_site',
      material: 'cobblestone',
      position: { x: 23.0, y: 0.42, z: 14.7 },
      size: { width: 5.2, height: 0.35, depth: 4.0 },
      rotationX: -0.22,
    },
    // A Site merkez ahşap kasa kümesi (bomba/hedef siperi)
    {
      id: 'asite-crate-main',
      zone: 'a_site',
      material: 'woodCrate',
      position: { x: 21.0, y: 1.8, z: 22.0 },
      size: { width: 2.2, height: 1.8, depth: 2.2 },
      rotationY: 0.1,
    },
    {
      id: 'asite-crate-side',
      zone: 'a_site',
      material: 'woodCrate',
      position: { x: 23.1, y: 1.5, z: 22.8 },
      size: { width: 1.5, height: 1.2, depth: 1.5 },
      rotationY: -0.2,
    },
    {
      id: 'asite-crate-top',
      zone: 'a_site',
      material: 'woodCrate',
      position: { x: 21.1, y: 3.25, z: 21.9 },
      size: { width: 1.3, height: 1.1, depth: 1.3 },
      rotationY: 0.4,
    },
    // A Site beton savunma siperleri
    {
      id: 'asite-concrete-1',
      zone: 'a_site',
      material: 'concrete',
      position: { x: 17.5, y: 1.65, z: 19.0 },
      size: { width: 3.4, height: 1.5, depth: 0.7 },
      rotationY: -0.35,
    },
    {
      id: 'asite-concrete-2',
      zone: 'a_site',
      material: 'concrete',
      position: { x: 26.8, y: 1.65, z: 26.2 },
      size: { width: 3.8, height: 1.5, depth: 0.7 },
      rotationY: 0.25,
    },
    // A Site kuzey duvarında taktiksel "A" tabelası
    {
      id: 'asite-sign',
      zone: 'a_site',
      material: 'siteA',
      position: { x: 21.5, y: 3.6, z: 31.85 },
      size: { width: 2.4, height: 2.4, depth: 0.12 },
      castShadow: false,
      collidable: false,
    },

    // =========================================================================
    // 6. B SITE (Kuzeybatı — Daha dar ve savunulabilir alan)
    // =========================================================================
    // B Site doğu çevre duvarları (rotasyon kemerinin iki yanı)
    {
      id: 'bsite-east-wall-south',
      zone: 'b_site',
      material: 'plaster',
      position: { x: -10, y: 2.8, z: 16.5 },
      size: { width: 1.6, height: 5.6, depth: 5.6 },
    },
    {
      id: 'bsite-east-wall-north',
      zone: 'b_site',
      material: 'plaster',
      position: { x: -10, y: 2.8, z: 28.5 },
      size: { width: 1.6, height: 5.6, depth: 7.4 },
    },
    // B Site güney duvar kanatları (B Tunnels çıkış kemerinin yanı)
    {
      id: 'bsite-south-wall-west',
      zone: 'b_site',
      material: 'plaster',
      position: { x: -28.6, y: 2.8, z: 13 },
      size: { width: 7.4, height: 5.6, depth: 1.5 },
    },
    {
      id: 'bsite-south-wall-east',
      zone: 'b_site',
      material: 'plaster',
      position: { x: -14.8, y: 2.8, z: 13 },
      size: { width: 8.6, height: 5.6, depth: 1.5 },
    },
    // B Site yükseltilmiş arka savunma balkonu
    {
      id: 'bsite-back-platform',
      zone: 'b_site',
      material: 'cobblestone',
      position: { x: -26.5, y: 0.65, z: 28.0 },
      size: { width: 9.0, height: 1.3, depth: 6.0 },
    },
    // B Site merkez savunma siperleri ve kasaları
    {
      id: 'bsite-crate-center',
      zone: 'b_site',
      material: 'woodCrate',
      position: { x: -20.5, y: 0.95, z: 22.0 },
      size: { width: 2.1, height: 1.9, depth: 2.1 },
      rotationY: 0.25,
    },
    {
      id: 'bsite-crate-aux',
      zone: 'b_site',
      material: 'woodCrate',
      position: { x: -18.6, y: 0.6, z: 23.2 },
      size: { width: 1.3, height: 1.2, depth: 1.3 },
      rotationY: -0.15,
    },
    {
      id: 'bsite-concrete-cover',
      zone: 'b_site',
      material: 'concrete',
      position: { x: -25.2, y: 0.75, z: 18.8 },
      size: { width: 3.4, height: 1.5, depth: 0.7 },
      rotationY: 0.4,
    },
    // B Site kuzey duvarında taktiksel "B" tabelası
    {
      id: 'bsite-sign',
      zone: 'b_site',
      material: 'siteB',
      position: { x: -20.5, y: 3.6, z: 31.85 },
      size: { width: 2.4, height: 2.4, depth: 0.12 },
      castShadow: false,
      collidable: false,
    },
  ],
};
