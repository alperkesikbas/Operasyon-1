import { describe, expect, it } from 'vitest';
import { DESERT_MAP_DATA, MapZoneId } from '../../src/data/desertMap.data';

describe('DESERT_MAP_DATA (Kum Hisarı)', () => {
  const expectedZones: MapZoneId[] = [
    'a_long',
    'mid',
    'short',
    'b_tunnels',
    'a_site',
    'b_site',
  ];

  it('istenen 6 ana taktiksel bölgeyi eksiksiz içerir', () => {
    const zoneIds = DESERT_MAP_DATA.zones.map((z) => z.id);
    for (const expected of expectedZones) {
      expect(zoneIds).toContain(expected);
    }
    expect(zoneIds).toHaveLength(6);
  });

  it('tüm bölgeler birbirine mantıklı ve çift yönlü olarak bağlıdır', () => {
    const zoneMap = new Map(DESERT_MAP_DATA.zones.map((z) => [z.id, z]));

    for (const zone of DESERT_MAP_DATA.zones) {
      expect(zone.connectedTo.length).toBeGreaterThan(0);
      for (const neighborId of zone.connectedTo) {
        const neighbor = zoneMap.get(neighborId);
        expect(neighbor).toBeDefined();
        expect(neighbor?.connectedTo).toContain(zone.id);
      }
    }
  });

  it('tüm harita blokları benzersiz kimliğe ve pozitif boyutlara sahiptir', () => {
    const ids = new Set<string>();
    for (const block of DESERT_MAP_DATA.blocks) {
      expect(ids.has(block.id)).toBe(false);
      ids.add(block.id);

      expect(block.size.width).toBeGreaterThan(0);
      expect(block.size.height).toBeGreaterThan(0);
      expect(block.size.depth).toBeGreaterThan(0);
    }
  });

  it('kemerli geçitler geçerli geçiş genişliği ve yüksekliğine sahiptir', () => {
    expect(DESERT_MAP_DATA.arches.length).toBeGreaterThanOrEqual(6);
    for (const arch of DESERT_MAP_DATA.arches) {
      expect(arch.openingWidth).toBeGreaterThanOrEqual(3);
      expect(arch.pillarHeight).toBeGreaterThanOrEqual(3);
      expect(arch.depth).toBeGreaterThan(0);
      expect(arch.pillarWidth).toBeGreaterThan(0);
    }
  });
});
