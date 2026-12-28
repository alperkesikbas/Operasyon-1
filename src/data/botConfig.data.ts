export type GameModeId = 'range' | 'bots_mr12';
export type BotDifficultyId = 'easy' | 'medium' | 'hard';
export type SideId = 'T' | 'CT';
export type TeamSizeOption = 3 | 4 | 5;

export interface MatchSetupConfig {
  mode: GameModeId;
  difficulty: BotDifficultyId;
  startingSide: SideId;
  teamSize: TeamSizeOption;
}

export interface BotDifficultyProfile {
  readonly id: BotDifficultyId;
  readonly label: string;
  readonly reactionTimeSec: number;
  readonly burstCount: number;
  readonly burstIntervalSec: number;
  readonly burstCooldownSec: number;
  readonly hitChance: number;
  readonly damagePerHit: number;
  readonly moveSpeed: number;
  readonly strafeSpeed: number;
  readonly sightRange: number;
}

export const TEAM_SIZE_OPTIONS: readonly TeamSizeOption[] = [3, 4, 5];
export const DEFAULT_TEAM_SIZE: TeamSizeOption = 5;
export const MATCH_SETUP_STORAGE_KEY = 'operasyon1_mr12_setup_v1';

export const DEFAULT_MATCH_SETUP: Readonly<MatchSetupConfig> = {
  mode: 'bots_mr12',
  difficulty: 'medium',
  startingSide: 'CT',
  teamSize: DEFAULT_TEAM_SIZE,
};

export const BOT_DIFFICULTY_PROFILES: Readonly<Record<BotDifficultyId, BotDifficultyProfile>> = {
  easy: {
    id: 'easy',
    label: 'Kolay',
    reactionTimeSec: 0.78,
    burstCount: 2,
    burstIntervalSec: 0.24,
    burstCooldownSec: 1.4,
    hitChance: 0.26,
    damagePerHit: 10,
    moveSpeed: 3.1,
    strafeSpeed: 1.8,
    sightRange: 34,
  },
  medium: {
    id: 'medium',
    label: 'Orta',
    reactionTimeSec: 0.46,
    burstCount: 3,
    burstIntervalSec: 0.17,
    burstCooldownSec: 0.98,
    hitChance: 0.44,
    damagePerHit: 14,
    moveSpeed: 3.8,
    strafeSpeed: 2.4,
    sightRange: 42,
  },
  hard: {
    id: 'hard',
    label: 'Zor',
    reactionTimeSec: 0.26,
    burstCount: 4,
    burstIntervalSec: 0.13,
    burstCooldownSec: 0.68,
    hitChance: 0.64,
    damagePerHit: 18,
    moveSpeed: 4.4,
    strafeSpeed: 3.0,
    sightRange: 50,
  },
};

export function normalizeTeamSize(value: unknown): TeamSizeOption {
  if (value === 3 || value === 4 || value === 5) {
    return value;
  }
  const num = typeof value === 'number' ? Math.round(value) : DEFAULT_TEAM_SIZE;
  if (num <= 3) {
    return 3;
  }
  if (num >= 5) {
    return 5;
  }
  return 4;
}

export function normalizeMatchSetup(
  raw: Partial<MatchSetupConfig> | null | undefined,
): MatchSetupConfig {
  const mode: GameModeId =
    raw?.mode === 'range' || raw?.mode === 'bots_mr12' ? raw.mode : DEFAULT_MATCH_SETUP.mode;
  const difficulty: BotDifficultyId =
    raw?.difficulty === 'easy' || raw?.difficulty === 'medium' || raw?.difficulty === 'hard'
      ? raw.difficulty
      : DEFAULT_MATCH_SETUP.difficulty;
  const startingSide: SideId =
    raw?.startingSide === 'T' || raw?.startingSide === 'CT'
      ? raw.startingSide
      : DEFAULT_MATCH_SETUP.startingSide;
  const teamSize = normalizeTeamSize(raw?.teamSize ?? DEFAULT_TEAM_SIZE);
  return { mode, difficulty, startingSide, teamSize };
}

export function loadMatchSetup(): MatchSetupConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_MATCH_SETUP };
  }
  try {
    const raw = window.localStorage.getItem(MATCH_SETUP_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_MATCH_SETUP };
    }
    const parsed = JSON.parse(raw) as Partial<MatchSetupConfig>;
    return normalizeMatchSetup(parsed);
  } catch {
    return { ...DEFAULT_MATCH_SETUP };
  }
}

export function saveMatchSetup(config: MatchSetupConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(
      MATCH_SETUP_STORAGE_KEY,
      JSON.stringify(normalizeMatchSetup(config)),
    );
  } catch {
    // Depolama kısıtlıysa sessizce geç
  }
}
