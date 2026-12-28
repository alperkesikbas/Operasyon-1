type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export const LOBBY_MUSIC_URL = '/audio/lobby-music.mp3';
export const LOBBY_FADE_IN_SEC = 1.2;
export const LOBBY_FADE_OUT_SEC = 0.8;
export const LOBBY_MUSIC_BASE_GAIN = 0.34;

/**
 * Hicaz / Phrygian Dominant gamı (D / Re temelinde): D, Eb, F#, G, A, Bb, C
 * Sinematik çöl ve taktik atmosfer için sıcak orta-alt oktav frekansları.
 */
export const HICAZ_SCALE_HZ: readonly number[] = [
  146.83, // D3
  155.56, // Eb3
  185.0, // F#3
  196.0, // G3
  220.0, // A3
  233.08, // Bb3
  261.63, // C4
  293.66, // D4
  311.13, // Eb4
  369.99, // F#4
  392.0, // G4
  440.0, // A4
];

// Yavaş, kulağı yormayan mistik Hicaz motif dizilimi (indeksler HICAZ_SCALE_HZ üzerinden)
const MYSTICAL_MOTIF_INDICES: readonly number[] = [
  7, 8, 9, 7, 4, 5, 4, 2, 0, 4, 7, 9, 10, 9, 8, 7,
];

export type LobbyMusicMode = 'idle' | 'file' | 'procedural';

export function computeEffectiveLobbyMusicGain(
  enabled: boolean,
  globalMuted: boolean,
  masterVolume: number,
): number {
  if (!enabled || globalMuted) {
    return 0;
  }
  const safeMaster = Number.isFinite(masterVolume) ? Math.max(0, Math.min(1, masterVolume)) : 0.8;
  return LOBBY_MUSIC_BASE_GAIN * safeMaster;
}

/**
 * Lobi ekranı için hibrit sinematik & mistik çöl arka plan müziği oynatıcısı.
 * - Öncelikle `/audio/lobby-music.mp3` dosyasını arar; varsa kesintisiz loop olarak çalar.
 * - Dosya yoksa Web Audio API ile D (Re) drone, Hicaz (Phrygian Dominant) yankılı notalar
 *   ve yumuşak çöl rüzgârı dokusunu prosedürel olarak sentezler.
 * - Mobil autoplay kısıtlamasını ilk dokunuşta 1.2s fade-in ile çözer; oyuna geçerken 0.8s fade-out ile tamamen durur.
 * - Sekme arka plana atıldığında (`visibilitychange`) otomatik durur, geri dönünce lobi açıksa devam eder.
 */
export class LobbyMusicPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private reverbNode: ConvolverNode | null = null;

  private fileSource: AudioBufferSourceNode | null = null;
  private realTrackBuffer: AudioBuffer | null = null;
  private fileCheckState: 'unloaded' | 'loading' | 'ready' | 'missing' = 'unloaded';

  private droneNodes: AudioNode[] = [];
  private droneOscillators: OscillatorNode[] = [];
  private windSource: AudioBufferSourceNode | null = null;
  private noteTimerId: number | null = null;
  private stopTimerId: number | null = null;
  private motifStep = 0;

  private lobbyActive = false;
  private enabled = true;
  private globalMuted = false;
  private masterVolume = 0.8;
  private isPlaying = false;
  private mode: LobbyMusicMode = 'idle';
  private disposed = false;

  private readonly onUserGestureBound: () => void;
  private readonly onVisibilityChangeBound: () => void;

  constructor() {
    this.onUserGestureBound = () => {
      this.handleUserGesture();
    };
    this.onVisibilityChangeBound = () => {
      this.handleVisibilityChange();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.onUserGestureBound, { passive: true });
      window.addEventListener('touchstart', this.onUserGestureBound, { passive: true });
      window.addEventListener('keydown', this.onUserGestureBound, { passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
  }

  public getMode(): LobbyMusicMode {
    return this.mode;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) {
      return;
    }
    this.enabled = enabled;
    this.syncPlaybackState();
  }

  public applyAudioSettings(muted: boolean, masterVolume: number, lobbyMusicEnabled: boolean): void {
    this.globalMuted = muted;
    this.masterVolume = Number.isFinite(masterVolume) ? Math.max(0, Math.min(1, masterVolume)) : 0.8;
    this.enabled = lobbyMusicEnabled;
    this.syncPlaybackState();
  }

  public setLobbyActive(active: boolean): void {
    if (this.lobbyActive === active) {
      return;
    }
    this.lobbyActive = active;
    this.syncPlaybackState();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onUserGestureBound);
      window.removeEventListener('touchstart', this.onUserGestureBound);
      window.removeEventListener('keydown', this.onUserGestureBound);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
    this.stopImmediately();
    if (this.ctx) {
      this.ctx.close().catch(() => {
        // Kapanış hatalarını yoksay
      });
      this.ctx = null;
    }
  }

  private shouldPlayNow(): boolean {
    if (this.disposed || !this.lobbyActive || !this.enabled || this.globalMuted) {
      return false;
    }
    if (typeof document !== 'undefined' && document.hidden) {
      return false;
    }
    return computeEffectiveLobbyMusicGain(this.enabled, this.globalMuted, this.masterVolume) > 0;
  }

  private syncPlaybackState(): void {
    if (this.disposed) {
      return;
    }

    if (!this.shouldPlayNow()) {
      if (this.isPlaying) {
        this.fadeOutAndStop(LOBBY_FADE_OUT_SEC);
      }
      return;
    }

    if (this.isPlaying && this.ctx && this.masterGain) {
      // Zaten çalıyorsa yalnızca ses seviyesini yumuşakça güncelle
      this.cancelPendingStop();
      const targetGain = computeEffectiveLobbyMusicGain(
        this.enabled,
        this.globalMuted,
        this.masterVolume,
      );
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(targetGain, now + 0.35);
      return;
    }

    this.tryStartWithFadeIn();
  }

  private handleUserGesture(): void {
    if (!this.shouldPlayNow()) {
      return;
    }
    if (!this.isPlaying || (this.ctx && this.ctx.state === 'suspended')) {
      this.tryStartWithFadeIn();
    }
  }

  private handleVisibilityChange(): void {
    if (typeof document === 'undefined') {
      return;
    }
    if (document.hidden) {
      if (this.isPlaying) {
        this.fadeOutAndStop(0.25);
      }
    } else if (this.shouldPlayNow()) {
      this.tryStartWithFadeIn();
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    const AudioCtx = window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.value = 0;
      masterGain.connect(ctx.destination);

      // Mistik yankı zinciri (delay + feedback low-pass + sıcak reverb)
      const delayNode = ctx.createDelay(1.2);
      delayNode.delayTime.value = 0.44;
      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 1350;
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = 0.42;

      delayNode.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayFilter.connect(masterGain);

      const reverbNode = ctx.createConvolver();
      reverbNode.buffer = this.createWarmReverbImpulse(ctx, 2.8);
      const reverbGain = ctx.createGain();
      reverbGain.gain.value = 0.45;
      reverbNode.connect(reverbGain);
      reverbGain.connect(masterGain);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.delayNode = delayNode;
      this.reverbNode = reverbNode;
      return ctx;
    } catch {
      return null;
    }
  }

  private tryStartWithFadeIn(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return;
    }

    const startPlayback = (): void => {
      if (!this.shouldPlayNow() || !this.ctx || !this.masterGain) {
        return;
      }
      this.cancelPendingStop();

      if (!this.isPlaying) {
        if (this.fileCheckState === 'ready' && this.realTrackBuffer) {
          this.startFileLoop(this.ctx, this.realTrackBuffer);
        } else {
          this.startProceduralLoop(this.ctx);
          if (this.fileCheckState === 'unloaded') {
            this.probeExternalTrack(this.ctx);
          }
        }
        this.isPlaying = true;
      }

      const targetGain = computeEffectiveLobbyMusicGain(
        this.enabled,
        this.globalMuted,
        this.masterVolume,
      );
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(targetGain, now + LOBBY_FADE_IN_SEC);
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            startPlayback();
          }
        })
        .catch(() => {
          // Tarayıcı autoplay kilidi: ilk kullanıcı dokunuşunda tekrar denenecek
        });
      return;
    }

    startPlayback();
  }

  private probeExternalTrack(ctx: AudioContext): void {
    if (this.fileCheckState !== 'unloaded' || typeof fetch === 'undefined') {
      return;
    }
    this.fileCheckState = 'loading';
    fetch(LOBBY_MUSIC_URL)
      .then((res) => {
        if (!res.ok) {
          throw new Error('Not found');
        }
        const contentType = res.headers.get('content-type') ?? '';
        if (contentType.includes('text/html')) {
          throw new Error('HTML fallback');
        }
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        if (this.disposed) {
          return;
        }
        this.realTrackBuffer = decoded;
        this.fileCheckState = 'ready';
        if (this.isPlaying && this.shouldPlayNow() && this.ctx) {
          this.stopProceduralNodes();
          this.startFileLoop(this.ctx, decoded);
        }
      })
      .catch(() => {
        this.fileCheckState = 'missing';
      });
  }

  private startFileLoop(ctx: AudioContext, buffer: AudioBuffer): void {
    if (!this.masterGain) {
      return;
    }
    this.stopFileLoop();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(this.masterGain);
    src.start(0);
    this.fileSource = src;
    this.mode = 'file';
  }

  private stopFileLoop(): void {
    if (this.fileSource) {
      try {
        this.fileSource.stop();
        this.fileSource.disconnect();
      } catch {
        // Zaten durmuş olabilir
      }
      this.fileSource = null;
    }
  }

  private startProceduralLoop(ctx: AudioContext): void {
    if (!this.masterGain) {
      return;
    }
    this.stopProceduralNodes();
    this.mode = 'procedural';

    const now = ctx.currentTime;

    // 1. Derin, sıcak alt bas drone (D / Re temelinde: D1 + D2 + A2)
    const droneBus = ctx.createGain();
    droneBus.gain.value = 0.42;

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 185;
    droneFilter.Q.value = 1.6;

    // Yavaş nefes alan LFO (0.075 Hz)
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.075;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 65;
    lfo.connect(lfoGain);
    lfoGain.connect(droneFilter.frequency);
    lfo.start(now);

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.value = 36.71; // D1
    const subGain = ctx.createGain();
    subGain.gain.value = 0.52;
    oscSub.connect(subGain);
    subGain.connect(droneFilter);
    oscSub.start(now);

    const oscRoot = ctx.createOscillator();
    oscRoot.type = 'triangle';
    oscRoot.frequency.value = 73.42; // D2
    const rootGain = ctx.createGain();
    rootGain.gain.value = 0.36;
    oscRoot.connect(rootGain);
    rootGain.connect(droneFilter);
    oscRoot.start(now);

    const oscFifth = ctx.createOscillator();
    oscFifth.type = 'sine';
    oscFifth.frequency.value = 110.0; // A2
    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.14;
    oscFifth.connect(fifthGain);
    fifthGain.connect(droneFilter);
    oscFifth.start(now);

    droneFilter.connect(droneBus);
    droneBus.connect(this.masterGain);
    if (this.reverbNode) {
      droneBus.connect(this.reverbNode);
    }

    this.droneOscillators = [lfo, oscSub, oscRoot, oscFifth];
    this.droneNodes = [droneBus, droneFilter, lfoGain, subGain, rootGain, fifthGain];

    // 2. Arka planda çok kısık, yumuşak çöl rüzgârı dokusu
    const windBuffer = this.createWindNoiseBuffer(ctx, 4.0);
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = windBuffer;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 1.3;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.032;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.masterGain);
    windSrc.start(now);
    this.windSource = windSrc;
    this.droneNodes.push(windFilter, windGain);

    // 3. Seyrek, yavaş ve uzun yankılı Hicaz mistik arp/ud/pad notaları
    this.scheduleNextMysticalNote(650);
  }

  private scheduleNextMysticalNote(delayMs: number): void {
    if (this.noteTimerId !== null) {
      window.clearTimeout(this.noteTimerId);
      this.noteTimerId = null;
    }
    if (typeof window === 'undefined' || !this.isPlaying || this.mode !== 'procedural') {
      return;
    }
    this.noteTimerId = window.setTimeout(() => {
      this.noteTimerId = null;
      if (!this.isPlaying || this.mode !== 'procedural' || !this.ctx) {
        return;
      }
      this.playMysticalNote(this.ctx);
      const nextDelay = 2500 + Math.random() * 2100;
      this.scheduleNextMysticalNote(nextDelay);
    }, delayMs);
  }

  private playMysticalNote(ctx: AudioContext): void {
    if (!this.masterGain) {
      return;
    }
    const idx = MYSTICAL_MOTIF_INDICES[this.motifStep % MYSTICAL_MOTIF_INDICES.length] ?? 7;
    this.motifStep = (this.motifStep + 1) % MYSTICAL_MOTIF_INDICES.length;
    const freq = HICAZ_SCALE_HZ[idx] ?? 293.66;

    const now = ctx.currentTime;
    const duration = 2.8;

    // Ud / mistik arp gövdesi: hafif detune edilmiş üçgen + yumuşak sinüs harmonik
    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.setValueAtTime(freq, now);

    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(freq * 1.003, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1650, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + duration);
    filter.Q.value = 1.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.18, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    if (this.delayNode) {
      env.connect(this.delayNode);
    }
    if (this.reverbNode) {
      env.connect(this.reverbNode);
    }

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + duration + 0.05);
    oscB.stop(now + duration + 0.05);
  }

  private fadeOutAndStop(fadeSeconds: number): void {
    this.cancelPendingStop();
    if (!this.ctx || !this.masterGain) {
      this.stopImmediately();
      return;
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + fadeSeconds);

    if (typeof window !== 'undefined') {
      this.stopTimerId = window.setTimeout(() => {
        this.stopTimerId = null;
        if (!this.shouldPlayNow()) {
          this.stopImmediately();
        }
      }, Math.ceil(fadeSeconds * 1000) + 40);
    } else {
      this.stopImmediately();
    }
  }

  private cancelPendingStop(): void {
    if (this.stopTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.stopTimerId);
      this.stopTimerId = null;
    }
  }

  private stopImmediately(): void {
    this.cancelPendingStop();
    this.stopFileLoop();
    this.stopProceduralNodes();
    this.isPlaying = false;
    this.mode = 'idle';
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0, now);
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {
          // Yoksay
        });
      }
    }
  }

  private stopProceduralNodes(): void {
    if (this.noteTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.noteTimerId);
      this.noteTimerId = null;
    }
    for (const osc of this.droneOscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Yoksay
      }
    }
    this.droneOscillators = [];

    if (this.windSource) {
      try {
        this.windSource.stop();
        this.windSource.disconnect();
      } catch {
        // Yoksay
      }
      this.windSource = null;
    }

    for (const node of this.droneNodes) {
      try {
        node.disconnect();
      } catch {
        // Yoksay
      }
    }
    this.droneNodes = [];
  }

  private createWindNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.2;
    }
    return buffer;
  }

  private createWarmReverbImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i += 1) {
        const decay = Math.pow(1 - i / length, 2.6);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    return buffer;
  }
}
