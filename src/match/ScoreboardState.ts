export type TeamId = 'alpha' | 'bravo';

export interface ScoreboardEntry {
  readonly id: string;
  readonly name: string;
  readonly team: TeamId;
  readonly isBot: boolean;
  readonly isLocalPlayer: boolean;
  readonly kills: number;
  readonly deaths: number;
  readonly score: number;
  readonly alive: boolean;
}

export interface AddParticipantInput {
  id: string;
  name: string;
  team: TeamId;
  isBot?: boolean;
  isLocalPlayer?: boolean;
  kills?: number;
  deaths?: number;
  score?: number;
  alive?: boolean;
}

export const TEAM_LABELS: Readonly<Record<TeamId, string>> = {
  alpha: 'ALFA TİMİ',
  bravo: 'BRAVO TİMİ',
};

export const LOCAL_PLAYER_ID = 'local-player';
export const DEFAULT_KILL_SCORE = 100;

/**
 * Skor tablosu sıralaması: Skor (azalan) -> Öldürme (azalan) -> Ölüm (artan) -> İsim (alfabetik).
 */
export function sortScoreboardEntries(entries: readonly ScoreboardEntry[]): ScoreboardEntry[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (b.kills !== a.kills) {
      return b.kills - a.kills;
    }
    if (a.deaths !== b.deaths) {
      return a.deaths - b.deaths;
    }
    return a.name.localeCompare(b.name, 'tr');
  });
}

/**
 * 5v5 takım ve bot yapısına hazır, DOM/Babylon'dan bağımsız saf Skor Tablosu durum yöneticisi.
 */
export class ScoreboardState {
  private readonly participants = new Map<string, ScoreboardEntry>();
  private readonly listeners = new Set<(entries: readonly ScoreboardEntry[]) => void>();
  private mapName: string;
  private teamLabels: Record<TeamId, string> = { ...TEAM_LABELS };
  private teamScores: Record<TeamId, number | null> = { alpha: null, bravo: null };

  constructor(localPlayerName: string = 'Operatör', initialMapName: string = 'Kumkale') {
    this.mapName = initialMapName;
    this.participants.set(LOCAL_PLAYER_ID, {
      id: LOCAL_PLAYER_ID,
      name: localPlayerName,
      team: 'alpha',
      isBot: false,
      isLocalPlayer: true,
      kills: 0,
      deaths: 0,
      score: 0,
      alive: true,
    });
  }

  public getMapName(): string {
    return this.mapName;
  }

  public setMapName(mapName: string): void {
    const trimmed = mapName.trim();
    if (!trimmed || trimmed === this.mapName) {
      return;
    }
    this.mapName = trimmed;
    this.notify();
  }

  public getTeamLabel(team: TeamId): string {
    return this.teamLabels[team];
  }

  public getTeamScore(team: TeamId): number | null {
    return this.teamScores[team];
  }

  public setTeamMeta(
    labels: Partial<Record<TeamId, string>>,
    scores?: Partial<Record<TeamId, number | null>>,
  ): void {
    if (labels.alpha !== undefined) {
      this.teamLabels.alpha = labels.alpha;
    }
    if (labels.bravo !== undefined) {
      this.teamLabels.bravo = labels.bravo;
    }
    if (scores) {
      if (scores.alpha !== undefined) {
        this.teamScores.alpha = scores.alpha;
      }
      if (scores.bravo !== undefined) {
        this.teamScores.bravo = scores.bravo;
      }
    }
    this.notify();
  }

  public resetTeamMeta(): void {
    this.teamLabels = { ...TEAM_LABELS };
    this.teamScores = { alpha: null, bravo: null };
    this.notify();
  }

  public getParticipant(id: string): ScoreboardEntry | undefined {
    return this.participants.get(id);
  }

  public setParticipantTeam(id: string, team: TeamId): void {
    const entry = this.participants.get(id);
    if (!entry || entry.team === team) {
      return;
    }
    this.participants.set(id, { ...entry, team });
    this.notify();
  }

  public setParticipantAlive(id: string, alive: boolean): void {
    const entry = this.participants.get(id);
    if (!entry || entry.alive === alive) {
      return;
    }
    this.participants.set(id, { ...entry, alive });
    this.notify();
  }

  public getEntries(): ScoreboardEntry[] {
    return sortScoreboardEntries(Array.from(this.participants.values()));
  }

  public getTeamEntries(team: TeamId): ScoreboardEntry[] {
    const list: ScoreboardEntry[] = [];
    for (const entry of this.participants.values()) {
      if (entry.team === team) {
        list.push(entry);
      }
    }
    return sortScoreboardEntries(list);
  }

  public addParticipant(input: AddParticipantInput): ScoreboardEntry {
    const entry: ScoreboardEntry = {
      id: input.id,
      name: input.name,
      team: input.team,
      isBot: input.isBot ?? false,
      isLocalPlayer: input.isLocalPlayer ?? false,
      kills: Math.max(0, Math.floor(input.kills ?? 0)),
      deaths: Math.max(0, Math.floor(input.deaths ?? 0)),
      score: Math.max(0, Math.floor(input.score ?? 0)),
      alive: input.alive ?? true,
    };
    this.participants.set(entry.id, entry);
    this.notify();
    return entry;
  }

  public removeParticipant(id: string): boolean {
    if (id === LOCAL_PLAYER_ID) {
      return false;
    }
    const removed = this.participants.delete(id);
    if (removed) {
      this.notify();
    }
    return removed;
  }

  public recordKill(
    killerId: string,
    victimId?: string,
    points: number = DEFAULT_KILL_SCORE,
  ): void {
    const killer = this.participants.get(killerId);
    if (killer) {
      this.participants.set(killerId, {
        ...killer,
        kills: killer.kills + 1,
        score: killer.score + Math.max(0, Math.round(points)),
      });
    }
    if (victimId) {
      const victim = this.participants.get(victimId);
      if (victim) {
        this.participants.set(victimId, {
          ...victim,
          deaths: victim.deaths + 1,
          alive: false,
        });
      }
    }
    if (killer || (victimId && this.participants.has(victimId))) {
      this.notify();
    }
  }

  public recordDeath(victimId: string): void {
    const victim = this.participants.get(victimId);
    if (!victim) {
      return;
    }
    this.participants.set(victimId, {
      ...victim,
      deaths: victim.deaths + 1,
      alive: false,
    });
    this.notify();
  }

  public resetMatch(): void {
    for (const [id, entry] of this.participants.entries()) {
      this.participants.set(id, {
        ...entry,
        kills: 0,
        deaths: 0,
        score: 0,
        alive: true,
      });
    }
    this.notify();
  }

  public subscribe(listener: (entries: readonly ScoreboardEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.getEntries();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
