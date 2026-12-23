import { DESERT_MAP_DATA, DesertMapDefinition } from '../data/desertMap.data';

/**
 * Oyuncunun haritadaki (x, z) konumuna göre en yakın taktiksel bölge adını döndürür.
 */
export function resolveZoneLabel(
  x: number,
  z: number,
  mapData: DesertMapDefinition = DESERT_MAP_DATA,
): string {
  let closestLabel = 'MID';
  let minDistSq = Number.POSITIVE_INFINITY;

  for (const zone of mapData.zones) {
    const dx = x - zone.center.x;
    const dz = z - zone.center.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) {
      minDistSq = dSq;
      closestLabel = zone.label.toUpperCase();
    }
  }
  return closestLabel;
}

/**
 * Sol üstte kompakt, dairesel CS2 tarzı 2D Canvas Radar / Minimap.
 * Harita duvar hatlarını, A/B bölgelerini, oyuncunun anlık konumunu ve baktığı yön üçgenini çizer.
 */
export class MinimapRadar {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly mapData: DesertMapDefinition;
  private readonly size: number;

  constructor(canvas: HTMLCanvasElement, mapData: DesertMapDefinition = DESERT_MAP_DATA) {
    this.mapData = mapData;
    this.size = canvas.width;
    this.ctx = canvas.getContext('2d');
  }

  public render(playerX: number, playerZ: number, yawRadians: number): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    const s = this.size;
    const half = s / 2;
    const scale = (s - 14) / 70; // 68m haritayı daire içine sığdır

    ctx.clearRect(0, 0, s, s);
    ctx.save();

    // Dairesel radar maskesi
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Koyu yarı saydam CS2 radar arka planı
    ctx.fillStyle = 'rgba(14, 18, 24, 0.72)';
    ctx.fillRect(0, 0, s, s);

    // İnce taktiksel grid çizgileri
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, s);
    ctx.moveTo(0, half);
    ctx.lineTo(s, half);
    ctx.stroke();

    // Harita duvarları ve yapıları (dünya X -> sağ, dünya +Z -> yukarı)
    for (const block of this.mapData.blocks) {
      if (block.collidable === false) {
        continue;
      }
      const bx = half + block.position.x * scale;
      const by = half - block.position.z * scale;
      const bw = Math.max(1.5, block.size.width * scale);
      const bd = Math.max(1.5, block.size.depth * scale);

      ctx.save();
      ctx.translate(bx, by);
      if (block.rotationY) {
        ctx.rotate(-block.rotationY);
      }
      ctx.fillStyle =
        block.material === 'woodCrate' || block.material === 'concrete'
          ? 'rgba(186, 152, 108, 0.65)'
          : 'rgba(116, 134, 154, 0.58)';
      ctx.fillRect(-bw / 2, -bd / 2, bw, bd);
      ctx.restore();
    }

    // A ve B bölge işaretleri
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ff6b57';
    ctx.fillText('A', half + 21 * scale, half - 22 * scale);
    ctx.fillStyle = '#5eb2ff';
    ctx.fillText('B', half - 20 * scale, half - 22 * scale);

    // Oyuncu konumu ve baktığı yön konisi + üçgeni
    const px = half + playerX * scale;
    const py = half - playerZ * scale;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(yawRadians);

    // Yarı saydam görüş konisi
    ctx.fillStyle = 'rgba(120, 235, 160, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 18, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();

    // Yön üçgeni
    ctx.fillStyle = '#5cff72';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Dış ince halka çerçevesi
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(half, half, half - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
}
