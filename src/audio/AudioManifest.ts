export type AudioSourceMode = 'auto' | 'real' | 'synth';
export type AudioBus = 'sfx' | 'movement';

export type AudioEventId =
  | 'ak47'
  | 'pistol'
  | 'awp'
  | 'awp_bolt'
  | 'knife_swing'
  | 'knife_hit'
  | 'knife_deploy'
  | 'reload_out'
  | 'reload_in'
  | 'empty_click'
  | 'hit'
  | 'headshot'
  | 'footstep'
  | 'jump'
  | 'land'
  | 'impact';

export interface AudioEventManifestEntry {
  readonly id: AudioEventId;
  /** public/assets/audio/ içindeki gerçek kayıt yolu (null = yalnızca sentez) */
  readonly file: string | null;
  readonly bus: AudioBus;
  /** Gerçek kayıt oynatılırken temel kazanç çarpanı */
  readonly baseGain: number;
  /** Robotik tekrarı kırmak için ± oynatma hızı (pitch) sapması (ör. 0.04 = ±%4) */
  readonly pitchJitter: number;
  /** ± ses seviyesi sapması */
  readonly gainJitter: number;
  /** Prosedürel açık alan/avlu yankısına gönderim oranı (0..1) */
  readonly reverbSend: number;
}

export interface AudioStatusSummary {
  readonly mode: AudioSourceMode;
  readonly realCount: number;
  readonly synthCount: number;
  readonly totalCount: number;
  readonly loadedRealFiles: number;
  readonly configuredRealFiles: number;
}

export const AUDIO_SOURCE_MODES: ReadonlyArray<AudioSourceMode> = ['auto', 'real', 'synth'];

/**
 * Hibrit ses motoru manifesti:
 * Doğrulanmış CC0 1.0 kayıtları gerçek oynatma olarak yüklenir;
 * indirilemeyen, tarayıcıda çözülemeyen veya sentez olarak bırakılan tüm slotlar
 * katmanlı Web Audio API sentezine sorunsuz düşer.
 */
export const AUDIO_MANIFEST: Readonly<Record<AudioEventId, AudioEventManifestEntry>> = {
  ak47: {
    id: 'ak47',
    file: './assets/audio/ak47.wav',
    bus: 'sfx',
    baseGain: 0.88,
    pitchJitter: 0.038,
    gainJitter: 0.045,
    reverbSend: 0.28,
  },
  pistol: {
    id: 'pistol',
    file: './assets/audio/pistol.wav',
    bus: 'sfx',
    baseGain: 0.72,
    pitchJitter: 0.045,
    gainJitter: 0.05,
    reverbSend: 0.16,
  },
  awp: {
    id: 'awp',
    file: './assets/audio/awp.wav',
    bus: 'sfx',
    baseGain: 1.0,
    pitchJitter: 0.03,
    gainJitter: 0.035,
    reverbSend: 0.54,
  },
  awp_bolt: {
    id: 'awp_bolt',
    file: './assets/audio/awp_bolt.wav',
    bus: 'sfx',
    baseGain: 0.56,
    pitchJitter: 0.03,
    gainJitter: 0.04,
    reverbSend: 0.06,
  },
  knife_swing: {
    id: 'knife_swing',
    file: './assets/audio/knife_swing.wav',
    bus: 'sfx',
    baseGain: 0.62,
    pitchJitter: 0.05,
    gainJitter: 0.05,
    reverbSend: 0.05,
  },
  knife_hit: {
    id: 'knife_hit',
    file: './assets/audio/knife_hit.ogg',
    bus: 'sfx',
    baseGain: 0.74,
    pitchJitter: 0.045,
    gainJitter: 0.05,
    reverbSend: 0.12,
  },
  knife_deploy: {
    id: 'knife_deploy',
    file: './assets/audio/knife_deploy.ogg',
    bus: 'sfx',
    baseGain: 0.36,
    pitchJitter: 0.04,
    gainJitter: 0.04,
    reverbSend: 0.04,
  },
  reload_out: {
    id: 'reload_out',
    file: './assets/audio/reload_out.wav',
    bus: 'sfx',
    baseGain: 0.54,
    pitchJitter: 0.035,
    gainJitter: 0.04,
    reverbSend: 0.04,
  },
  reload_in: {
    id: 'reload_in',
    file: './assets/audio/reload_in.wav',
    bus: 'sfx',
    baseGain: 0.58,
    pitchJitter: 0.035,
    gainJitter: 0.04,
    reverbSend: 0.05,
  },
  empty_click: {
    id: 'empty_click',
    file: './assets/audio/empty_click.ogg',
    bus: 'sfx',
    baseGain: 0.48,
    pitchJitter: 0.04,
    gainJitter: 0.04,
    reverbSend: 0.02,
  },
  hit: {
    id: 'hit',
    file: null,
    bus: 'sfx',
    baseGain: 0.55,
    pitchJitter: 0.035,
    gainJitter: 0.04,
    reverbSend: 0,
  },
  headshot: {
    id: 'headshot',
    file: './assets/audio/headshot.ogg',
    bus: 'sfx',
    baseGain: 0.52,
    pitchJitter: 0.03,
    gainJitter: 0.03,
    reverbSend: 0.08,
  },
  footstep: {
    id: 'footstep',
    file: './assets/audio/footstep.ogg',
    bus: 'movement',
    baseGain: 0.42,
    pitchJitter: 0.05,
    gainJitter: 0.07,
    reverbSend: 0.05,
  },
  jump: {
    id: 'jump',
    file: null,
    bus: 'movement',
    baseGain: 0.34,
    pitchJitter: 0.045,
    gainJitter: 0.05,
    reverbSend: 0.03,
  },
  land: {
    id: 'land',
    file: null,
    bus: 'movement',
    baseGain: 0.45,
    pitchJitter: 0.045,
    gainJitter: 0.06,
    reverbSend: 0.06,
  },
  impact: {
    id: 'impact',
    file: './assets/audio/impact.ogg',
    bus: 'movement',
    baseGain: 0.44,
    pitchJitter: 0.05,
    gainJitter: 0.06,
    reverbSend: 0.14,
  },
};

export const AUDIO_EVENT_IDS: ReadonlyArray<AudioEventId> = Object.keys(
  AUDIO_MANIFEST,
) as AudioEventId[];

const VALID_AUDIO_SOURCE_MODES = new Set<AudioSourceMode>(AUDIO_SOURCE_MODES);

export function sanitizeAudioSourceMode(
  value: unknown,
  fallback: AudioSourceMode = 'auto',
): AudioSourceMode {
  return typeof value === 'string' && VALID_AUDIO_SOURCE_MODES.has(value as AudioSourceMode)
    ? (value as AudioSourceMode)
    : fallback;
}

export function shouldUseRealBuffer(mode: AudioSourceMode, hasLoadedBuffer: boolean): boolean {
  if (mode === 'synth') {
    return false;
  }
  return hasLoadedBuffer;
}

export function computeJitteredRateAndGain(
  baseGain: number,
  pitchJitter: number,
  gainJitter: number,
  rng: () => number = Math.random,
): { playbackRate: number; gain: number } {
  const safePitch = Math.max(0, Math.min(0.25, pitchJitter));
  const safeGain = Math.max(0, Math.min(0.35, gainJitter));
  const pitchOffset = (rng() * 2 - 1) * safePitch;
  const gainOffset = (rng() * 2 - 1) * safeGain;
  return {
    playbackRate: Math.max(0.5, 1 + pitchOffset),
    gain: Math.max(0.01, baseGain * (1 + gainOffset)),
  };
}

export function computeAudioStatusSummary(
  mode: AudioSourceMode,
  loadedEvents: ReadonlySet<AudioEventId>,
): AudioStatusSummary {
  const totalCount = AUDIO_EVENT_IDS.length;
  let configuredRealFiles = 0;
  let loadedRealFiles = 0;
  let realCount = 0;

  for (const id of AUDIO_EVENT_IDS) {
    const entry = AUDIO_MANIFEST[id];
    if (entry.file !== null) {
      configuredRealFiles += 1;
      const isLoaded = loadedEvents.has(id);
      if (isLoaded) {
        loadedRealFiles += 1;
      }
      if (shouldUseRealBuffer(mode, isLoaded)) {
        realCount += 1;
      }
    }
  }

  return {
    mode,
    realCount,
    synthCount: Math.max(0, totalCount - realCount),
    totalCount,
    loadedRealFiles,
    configuredRealFiles,
  };
}

export function formatAudioStatusText(summary: AudioStatusSummary): string {
  if (summary.mode === 'synth') {
    return `0 gerçek kayıt · ${summary.totalCount} sentez`;
  }
  return `${summary.realCount} gerçek kayıt · ${summary.synthCount} sentez`;
}
