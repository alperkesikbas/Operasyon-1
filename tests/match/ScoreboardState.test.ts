import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MAP_ID,
  MAP_CATALOG,
  getMapById,
  isMapPlayable,
} from '../../src/data/maps.data';
import {
  DEFAULT_KILL_SCORE,
  LOCAL_PLAYER_ID,
  ScoreboardState,
  TEAM_LABELS,
  sortScoreboardEntries,
} from '../../src/match/ScoreboardState';

describe('MAP_CATALOG', () => {
  it('lists Kumkale as active and Vaha / Avlu as coming soon', () => {
    expect(MAP_CATALOG.map((m) => m.id)).toEqual(['kumkale', 'vaha', 'avlu']);
    expect(DEFAULT_MAP_ID).toBe('kumkale');

    const kumkale = getMapById('kumkale');
    expect(kumkale?.name).toBe('Kumkale');
    expect(kumkale?.available).toBe(true);
    expect(kumkale?.definition).not.toBeNull();
    expect(isMapPlayable('kumkale')).toBe(true);

    const vaha = getMapById('vaha');
    expect(vaha?.name).toBe('Vaha');
    expect(vaha?.available).toBe(false);
    expect(vaha?.themeTag).toBe('YAKINDA');
    expect(isMapPlayable('vaha')).toBe(false);

    const avlu = getMapById('avlu');
    expect(avlu?.name).toBe('Avlu');
    expect(avlu?.available).toBe(false);
    expect(avlu?.themeTag).toBe('YAKINDA');
    expect(isMapPlayable('avlu')).toBe(false);
  });
});

describe('ScoreboardState', () => {
  it('initializes with the local player on Alpha team and Kumkale map', () => {
    const board = new ScoreboardState('Operatör', 'Kumkale');
    expect(board.getMapName()).toBe('Kumkale');
    expect(TEAM_LABELS.alpha).toBe('ALFA TİMİ');
    expect(TEAM_LABELS.bravo).toBe('BRAVO TİMİ');

    const entries = board.getEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: LOCAL_PLAYER_ID,
      name: 'Operatör',
      team: 'alpha',
      isBot: false,
      isLocalPlayer: true,
      kills: 0,
      deaths: 0,
      score: 0,
      alive: true,
    });
    expect(board.getTeamEntries('bravo')).toHaveLength(0);
  });

  it('supports adding 5v5 teams/bots, recording kills/deaths, sorting, and resetting', () => {
    const board = new ScoreboardState('Operatör', 'Kumkale');
    const listener = vi.fn();
    const unsubscribe = board.subscribe(listener);

    board.addParticipant({ id: 'bot-a1', name: 'Alfa-Bot-1', team: 'alpha', isBot: true });
    board.addParticipant({ id: 'bot-b1', name: 'Bravo-Bot-1', team: 'bravo', isBot: true });

    board.recordKill(LOCAL_PLAYER_ID, 'bot-b1');
    board.recordKill('bot-a1', 'bot-b1', 150);

    const alpha = board.getTeamEntries('alpha');
    expect(alpha.map((e) => e.id)).toEqual(['bot-a1', LOCAL_PLAYER_ID]);
    expect(alpha[0]).toMatchObject({ kills: 1, deaths: 0, score: 150 });
    expect(alpha[1]).toMatchObject({ kills: 1, deaths: 0, score: DEFAULT_KILL_SCORE });

    const bravo = board.getTeamEntries('bravo');
    expect(bravo).toHaveLength(1);
    expect(bravo[0]).toMatchObject({ kills: 0, deaths: 2, alive: false });

    // Local player cannot be removed, bots can
    expect(board.removeParticipant(LOCAL_PLAYER_ID)).toBe(false);
    expect(board.removeParticipant('bot-b1')).toBe(true);
    expect(board.getTeamEntries('bravo')).toHaveLength(0);

    // Reset clears stats while keeping participants
    board.resetMatch();
    for (const entry of board.getEntries()) {
      expect(entry.kills).toBe(0);
      expect(entry.deaths).toBe(0);
      expect(entry.score).toBe(0);
      expect(entry.alive).toBe(true);
    }

    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  it('sorts ties deterministically by score, kills, deaths, then name', () => {
    const sorted = sortScoreboardEntries([
      {
        id: 'c',
        name: 'Cem',
        team: 'alpha',
        isBot: true,
        isLocalPlayer: false,
        kills: 2,
        deaths: 2,
        score: 200,
        alive: true,
      },
      {
        id: 'b',
        name: 'Bora',
        team: 'alpha',
        isBot: true,
        isLocalPlayer: false,
        kills: 2,
        deaths: 1,
        score: 200,
        alive: true,
      },
      {
        id: 'a',
        name: 'Ali',
        team: 'alpha',
        isBot: true,
        isLocalPlayer: false,
        kills: 3,
        deaths: 4,
        score: 200,
        alive: true,
      },
    ]);
    expect(sorted.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });
});
