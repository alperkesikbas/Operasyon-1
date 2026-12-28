import { DESERT_MAP_DATA, DesertMapDefinition } from './desertMap.data';

export type MapId = 'kumkale' | 'vaha' | 'avlu';

export interface MapCatalogEntry {
  readonly id: MapId;
  readonly name: string;
  readonly subtitle: string;
  readonly themeTag: string;
  readonly available: boolean;
  readonly definition: DesertMapDefinition | null;
}

/**
 * Çoklu harita seçimine hazır harita kataloğu.
 * Yeni haritalar eklendiğinde definition bağlanıp available: true yapılması yeterlidir.
 */
export const MAP_CATALOG: readonly MapCatalogEntry[] = [
  {
    id: 'kumkale',
    name: 'Kumkale',
    subtitle: '3 Koridorlu Taktik Çöl Hisarı',
    themeTag: 'AKTİF',
    available: true,
    definition: DESERT_MAP_DATA,
  },
  {
    id: 'vaha',
    name: 'Vaha',
    subtitle: 'Palmiyeli Su Kanalları ve Geçitler',
    themeTag: 'YAKINDA',
    available: false,
    definition: null,
  },
  {
    id: 'avlu',
    name: 'Avlu',
    subtitle: 'Dar Taş Sokaklar ve Çatı Hatları',
    themeTag: 'YAKINDA',
    available: false,
    definition: null,
  },
];

export const DEFAULT_MAP_ID: MapId = 'kumkale';

export function getMapById(id: MapId): MapCatalogEntry | undefined {
  return MAP_CATALOG.find((entry) => entry.id === id);
}

export function isMapPlayable(id: MapId): boolean {
  const entry = getMapById(id);
  return Boolean(entry && entry.available && entry.definition !== null);
}
