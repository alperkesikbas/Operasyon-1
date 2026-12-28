export type GameModeId = 'range' | 'bots';
export type BotDifficultyId = 'easy' | 'medium' | 'hard';

export interface MatchSetupConfig {
  mode: GameModeId;
  botCount: number;
  difficulty: BotDifficultyId;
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

export const MIN_BOT_COUNT = 1;
export const MAX_BOT_COUNT = 5;
export const DEFAULT_BOT_COUNT = 3;
export const MATCH_SETUP_STORAGE_KEY = 'operasyon1_match_setup_v1';

export const DEFAULT_MATCH_SETUP: Readonly<MatchSetupConfig> = {
  mode: 'bots',
  botCount: DEFAULT_BOT_COUNT,
  difficulty: 'medium',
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
    moveSpeed: 3.0,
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
    moveSpeed: 3.7,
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
    moveSpeed: 4.3,
    strafeSpeed: 3.0,
    sightRange: 50,
  },
};

export function clampBotCount(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_BOT_COUNT;
  }
  return Math.max(MIN_BOT_COUNT, Math.min(MAX_BOT_COUNT, Math.round(value)));
}

export function normalizeMatchSetup(raw: Partial<MatchSetupConfig> | null | undefined): MatchSetupConfig {
  const mode: GameModeId = raw?.mode === 'range' || raw?.mode === 'bots' ? raw.mode : DEFAULT_MATCH_SETUP.mode;
  const difficulty: BotDifficultyId =
    raw?.difficulty === 'easy' || raw?.difficulty === 'medium' || raw?.difficulty === 'hard'
      ? raw.difficulty
      : DEFAULT_MATCH_SETUP.difficulty;
  const botCount = clampBotCount(raw?.botCount ?? DEFAULT_MATCH_SETUP.botCount);
  return { mode, botCount, difficulty };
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
    window.localStorage.setItem(MATCH_SETUP_STORAGE_KEY, JSON.stringify(normalizeMatchSetup(config)));
  } catch {
    // Depolama kısıtlıysa sessizce geç
  }
}
