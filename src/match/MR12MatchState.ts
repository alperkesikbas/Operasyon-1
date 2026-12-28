import { SideId } from '../data/botConfig.data';

export type MR12Phase = 'freeze' | 'live' | 'round_end' | 'halftime' | 'match_end';
export type SquadId = 'player_squad' | 'enemy_squad';

export const MR12_HALF_ROUNDS = 12;
export const MR12_WIN_SCORE = 13;
export const MR12_FREEZE_SEC = 3.0;
export const MR12_ROUND_SEC = 90.0;
export const MR12_ROUND_END_SEC = 3.0;
export const MR12_HALFTIME_SEC = 3.5;

export interface MR12AliveCounts {
  readonly aliveT: number;
  readonly aliveCT: number;
}

export interface MR12StepEvent {
  readonly roundStarted?: boolean;
  readonly roundLive?: boolean;
  readonly roundEnded?: { winnerSide: SideId; reason: 'elimination' | 'timeout' };
  readonly halftimeStarted?: boolean;
  readonly sidesSwapped?: boolean;
  readonly matchEnded?: { winnerSquad: SquadId; winnerSide: SideId; playerWon: boolean };
}

export interface MR12Snapshot {
  readonly roundNumber: number;
  readonly phase: MR12Phase;
  readonly phaseTimer: number;
  readonly playerSide: SideId;
  readonly enemySide: SideId;
  readonly scoreT: number;
  readonly scoreCT: number;
  readonly playerSquadScore: number;
  readonly enemySquadScore: number;
  readonly halftimeSwapped: boolean;
  readonly lastRoundWinnerSide: SideId | null;
  readonly winnerSquad: SquadId | null;
}

export function oppositeSide(side: SideId): SideId {
  return side === 'T' ? 'CT' : 'T';
}

/**
 * CS2 tarzı MR12 Maç ve Round Durum Makinesi:
 * - İlk 13 round'a ulaşan takım kazanır.
 * - 12 round sonunda otomatik "Devre Arası — Taraf Değişimi" yapılır;
 *   oyuncu ve bot takımları T <-> CT yer değiştirir, skorlar doğru takımla taşınır.
 * - Her round 3 sn donma (freeze) -> canlı round -> eleme veya süre bitimi -> 3 sn round sonu banner'ı ile akar.
 */
export class MR12MatchState {
  private roundNumber = 1;
  private phase: MR12Phase = 'freeze';
  private phaseTimer = MR12_FREEZE_SEC;
  private playerSide: SideId;
  private playerSquadScore = 0;
  private enemySquadScore = 0;
  private halftimeSwapped = false;
  private lastRoundWinnerSide: SideId | null = null;
  private winnerSquad: SquadId | null = null;

  constructor(startingPlayerSide: SideId = 'CT') {
    this.playerSide = startingPlayerSide;
  }

  public reset(startingPlayerSide: SideId): void {
    this.roundNumber = 1;
    this.phase = 'freeze';
    this.phaseTimer = MR12_FREEZE_SEC;
    this.playerSide = startingPlayerSide;
    this.playerSquadScore = 0;
    this.enemySquadScore = 0;
    this.halftimeSwapped = false;
    this.lastRoundWinnerSide = null;
    this.winnerSquad = null;
  }

  public getSnapshot(): MR12Snapshot {
    const enemySide = oppositeSide(this.playerSide);
    const scoreT = this.playerSide === 'T' ? this.playerSquadScore : this.enemySquadScore;
    const scoreCT = this.playerSide === 'CT' ? this.playerSquadScore : this.enemySquadScore;

    return {
      roundNumber: this.roundNumber,
      phase: this.phase,
      phaseTimer: Math.max(0, this.phaseTimer),
      playerSide: this.playerSide,
      enemySide,
      scoreT,
      scoreCT,
      playerSquadScore: this.playerSquadScore,
      enemySquadScore: this.enemySquadScore,
      halftimeSwapped: this.halftimeSwapped,
      lastRoundWinnerSide: this.lastRoundWinnerSide,
      winnerSquad: this.winnerSquad,
    };
  }

  public getSquadForSide(side: SideId): SquadId {
    return side === this.playerSide ? 'player_squad' : 'enemy_squad';
  }

  public update(deltaSeconds: number, alive: MR12AliveCounts): MR12StepEvent {
    if (this.phase === 'match_end') {
      return {};
    }

    const dt = Math.max(0, Math.min(0.25, deltaSeconds));
    this.phaseTimer = Math.max(0, this.phaseTimer - dt);

    if (this.phase === 'freeze') {
      if (this.phaseTimer <= 0) {
        this.phase = 'live';
        this.phaseTimer = MR12_ROUND_SEC;
        return { roundLive: true };
      }
      return {};
    }

    if (this.phase === 'live') {
      if (alive.aliveT <= 0 && alive.aliveCT > 0) {
        return this.finishRound('CT', 'elimination');
      }
      if (alive.aliveCT <= 0 && alive.aliveT > 0) {
        return this.finishRound('T', 'elimination');
      }
      if (alive.aliveT <= 0 && alive.aliveCT <= 0) {
        // Karşılıklı son elemede savunan CT kazanır
        return this.finishRound('CT', 'elimination');
      }
      if (this.phaseTimer <= 0) {
        // Süre biterse savunan CT tarafı kazanır
        return this.finishRound('CT', 'timeout');
      }
      return {};
    }

    if (this.phase === 'round_end') {
      if (this.phaseTimer <= 0) {
        const totalRoundsPlayed = this.playerSquadScore + this.enemySquadScore;
        if (!this.halftimeSwapped && totalRoundsPlayed === MR12_HALF_ROUNDS) {
          this.phase = 'halftime';
          this.phaseTimer = MR12_HALFTIME_SEC;
          return { halftimeStarted: true };
        }
        return this.beginNextRound(false);
      }
      return {};
    }

    if (this.phase === 'halftime') {
      if (this.phaseTimer <= 0) {
        this.playerSide = oppositeSide(this.playerSide);
        this.halftimeSwapped = true;
        return this.beginNextRound(true);
      }
      return {};
    }

    return {};
  }

  private finishRound(winnerSide: SideId, reason: 'elimination' | 'timeout'): MR12StepEvent {
    const winnerSquad = this.getSquadForSide(winnerSide);
    if (winnerSquad === 'player_squad') {
      this.playerSquadScore += 1;
    } else {
      this.enemySquadScore += 1;
    }
    this.lastRoundWinnerSide = winnerSide;

    if (this.playerSquadScore >= MR12_WIN_SCORE || this.enemySquadScore >= MR12_WIN_SCORE) {
      this.phase = 'match_end';
      this.phaseTimer = 0;
      this.winnerSquad = winnerSquad;
      return {
        roundEnded: { winnerSide, reason },
        matchEnded: {
          winnerSquad,
          winnerSide,
          playerWon: winnerSquad === 'player_squad',
        },
      };
    }

    this.phase = 'round_end';
    this.phaseTimer = MR12_ROUND_END_SEC;
    return {
      roundEnded: { winnerSide, reason },
    };
  }

  private beginNextRound(sidesSwapped: boolean): MR12StepEvent {
    this.roundNumber += 1;
    this.phase = 'freeze';
    this.phaseTimer = MR12_FREEZE_SEC;
    return {
      roundStarted: true,
      sidesSwapped: sidesSwapped ? true : undefined,
    };
  }
}
