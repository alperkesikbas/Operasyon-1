import { ScopeLevel, WeaponId } from '../data/weapons';
import { AudioSettings } from '../settings/settingsStore';

type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

/**
 * Tamamen çevrimdışı, Web Audio API tabanlı prosedürel ses motoru.
 * Dışarıdan hiçbir ses dosyası indirmez; tüm silah patlamaları, kurma sesleri,
 * şarjör/dürbün klikleri, headshot "dink" efekti ve kum ayak sesleri kodla sentezlenir.
 * Mobil tarayıcı politikasına uygun olarak ilk dokunuşta/tıklamada otomatik uyanır.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private movementGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 0.8;
  private sfxVolume = 1.0;
  private movementVolume = 0.85;
  private disposed = false;

  private readonly onUnlockBound: () => void;

  constructor() {
    this.onUnlockBound = () => {
      this.unlock();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.onUnlockBound, { passive: true });
      window.addEventListener('touchstart', this.onUnlockBound, { passive: true });
      window.addEventListener('keydown', this.onUnlockBound, { passive: true });
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGainNodes();
  }

  public applyAudioSettings(settings: Readonly<AudioSettings>): void {
    this.muted = settings.muted;
    this.masterVolume = Math.max(0, Math.min(1, settings.masterVolume));
    this.sfxVolume = Math.max(0, Math.min(1, settings.sfxVolume));
    this.movementVolume = Math.max(0, Math.min(1, settings.movementVolume));
    this.syncGainNodes();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * İlk kullanıcı etkileşiminde AudioContext'i başlatır veya uyandırır.
   */
  public unlock(): void {
    if (this.disposed) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Tarayıcı kullanıcı etkileşimi bekliyorsa sessizce atla
      });
    }
  }

  public playWeaponFire(weaponId: WeaponId): void {
    const ready = this.preparePlayback();
    if (!ready) {
      return;
    }
    const { ctx, out, now } = ready;

    if (weaponId === 'rifle_ak') {
      // Tok bas vuruşu + keskin barut patlaması
      this.playTone(ctx, out, now, 'triangle', 148, 40, 0.14, 0.58);
      this.playFilteredNoise(ctx, out, now, 'bandpass', 950, 0.9, 0.16, 0.65);
      this.playFilteredNoise(ctx, out, now, 'highpass', 2400, 0.7, 0.075, 0.34);
      return;
    }

    if (weaponId === 'pistol_9mm') {
      // Kısa, keskin tabanca patlaması
      this.playTone(ctx, out, now, 'triangle', 250, 68, 0.075, 0.42);
      this.playFilteredNoise(ctx, out, now, 'bandpass', 1750, 1.1, 0.085, 0.52);
      return;
    }

    if (weaponId === 'sniper_awp') {
      // Ağır gök gürültüsü gibi keskin nişancı patlaması + kurma kolu klik-klak
      this.playTone(ctx, out, now, 'sine', 112, 26, 0.34, 0.85);
      this.playTone(ctx, out, now, 'sawtooth', 165, 38, 0.18, 0.35);
      this.playFilteredNoise(ctx, out, now, 'lowpass', 1800, 0.6, 0.36, 0.82);
      this.playFilteredNoise(ctx, out, now, 'highpass', 2000, 0.7, 0.14, 0.42);

      // Kurma kolu (bolt-action) mekanik sesleri (+0.52sn ve +0.76sn)
      this.playFilteredNoise(ctx, out, now + 0.52, 'bandpass', 2800, 3.0, 0.045, 0.24);
      this.playTone(ctx, out, now + 0.53, 'triangle', 920, 620, 0.035, 0.14);
      this.playFilteredNoise(ctx, out, now + 0.76, 'bandpass', 3200, 3.2, 0.05, 0.28);
      this.playTone(ctx, out, now + 0.77, 'triangle', 1180, 780, 0.04, 0.16);
      return;
    }

    // Taktik Bıçak: hızlı hava yarma (whoosh)
    const src = this.createNoiseSource(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.12);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);
    src.stop(now + 0.14);
  }

  public playReload(): void {
    const ready = this.preparePlayback();
    if (!ready) {
      return;
    }
    const { ctx, out, now } = ready;

    // Şarjör çıkarma tıkırtısı + takma klik sesi
    this.playFilteredNoise(ctx, out, now, 'bandpass', 2400, 3.2, 0.05, 0.28);
    this.playTone(ctx, out, now + 0.01, 'square', 680, 420, 0.035, 0.12);

    this.playFilteredNoise(ctx, out, now + 0.34, 'bandpass', 3100, 3.5, 0.055, 0.32);
    this.playTone(ctx, out, now + 0.35, 'triangle', 1050, 740, 0.045, 0.18);
  }

  public playScopeToggle(level: ScopeLevel): void {
    const ready = this.preparePlayback();
    if (!ready) {
      return;
    }
    const { ctx, out, now } = ready;

    const baseFreq = level === 1 ? 1480 : level === 2 ? 1860 : 980;
    this.playTone(ctx, out, now, 'sine', baseFreq, baseFreq * 0.72, 0.038, 0.22);
    this.playFilteredNoise(ctx, out, now, 'bandpass', 3600, 4.0, 0.025, 0.16);
  }

  public playHit(isHeadshot: boolean): void {
    const ready = this.preparePlayback();
    if (!ready) {
      return;
    }
    const { ctx, out, now } = ready;

    if (isHeadshot) {
      // Belirgin metalik CS "dink!" sesi
      this.playTone(ctx, out, now, 'sine', 2680, 2480, 0.14, 0.42);
      this.playTone(ctx, out, now, 'triangle', 3960, 3720, 0.11, 0.28);
      this.playFilteredNoise(ctx, out, now, 'highpass', 3400, 1.2, 0.03, 0.35);
    } else {
      // Hafif gövde vuruş sesi
      this.playTone(ctx, out, now, 'sine', 190, 75, 0.06, 0.34);
      this.playFilteredNoise(ctx, out, now, 'lowpass', 900, 1.0, 0.045, 0.24);
    }
  }

  public playFootstep(): void {
    const ready = this.preparePlayback('movement');
    if (!ready) {
      return;
    }
    const { ctx, out, now } = ready;

    // Kumda tok ve hafif hışırtılı adım sesi
    const pitchJitter = 0.9 + Math.random() * 0.22;
    this.playFilteredNoise(ctx, out, now, 'bandpass', 780 * pitchJitter, 1.3, 0.075, 0.19);
    this.playTone(ctx, out, now, 'sine', 115 * pitchJitter, 58, 0.055, 0.12);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onUnlockBound);
      window.removeEventListener('touchstart', this.onUnlockBound);
      window.removeEventListener('keydown', this.onUnlockBound);
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {
        // Kapatma sırasında hata olursa sessizce geç
      });
      this.ctx = null;
    }
    this.masterGain = null;
    this.sfxGain = null;
    this.movementGain = null;
    this.noiseBuffer = null;
  }

  private syncGainNodes(): void {
    if (!this.ctx || !this.masterGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const masterLevel = this.muted ? 0 : this.masterVolume * 0.9;
    this.masterGain.gain.setTargetAtTime(masterLevel, now, 0.015);
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.015);
    }
    if (this.movementGain) {
      this.movementGain.gain.setTargetAtTime(this.movementVolume, now, 0.015);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    const Ctor = window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    try {
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume * 0.9;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this.movementGain = this.ctx.createGain();
      this.movementGain.gain.value = this.movementVolume;
      this.movementGain.connect(this.masterGain);

      this.noiseBuffer = this.buildWhiteNoiseBuffer(this.ctx, 0.5);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private preparePlayback(
    bus: 'sfx' | 'movement' = 'sfx',
  ): { ctx: AudioContext; out: GainNode; now: number } | null {
    if (this.disposed || this.muted || this.masterVolume <= 0.001) {
      return null;
    }
    const ctx = this.ensureContext();
    const out = bus === 'movement' ? this.movementGain : this.sfxGain;
    if (!ctx || !out) {
      return null;
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Kullanıcı etkileşimi bekleniyor
      });
    }
    return { ctx, out, now: ctx.currentTime };
  }

  private buildWhiteNoiseBuffer(ctx: AudioContext, durationSeconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      channel[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createNoiseSource(ctx: AudioContext): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer ?? this.buildWhiteNoiseBuffer(ctx, 0.5);
    return src;
  }

  private playTone(
    ctx: AudioContext,
    out: GainNode,
    startTime: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    out: GainNode,
    startTime: number,
    filterType: BiquadFilterType,
    frequency: number,
    q: number,
    duration: number,
    peakGain: number,
  ): void {
    const src = this.createNoiseSource(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }
}
