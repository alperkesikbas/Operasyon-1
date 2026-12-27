import { ScopeLevel, WeaponId } from '../data/weapons';
import { AudioSettings } from '../settings/settingsStore';
import {
  AUDIO_EVENT_IDS,
  AUDIO_MANIFEST,
  AudioBus,
  AudioEventId,
  AudioSourceMode,
  AudioStatusSummary,
  computeAudioStatusSummary,
  computeJitteredRateAndGain,
  shouldUseRealBuffer,
} from './AudioManifest';

type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export type AudioStatusListener = (summary: AudioStatusSummary) => void;

/**
 * Hibrit FPS ses motoru:
 * - public/assets/audio/ altındaki doğrulanmış CC0 1.0 gerçek kayıtları arka planda yükler ve önbelleğe alır.
 * - Eksik, tarayıcıda çözülemeyen veya "Sentez" moduna alınmış tüm slotlarda katmanlı Web Audio API sentezi +
 *   prosedürel açık alan/avlu yankısı (ConvolverNode) kullanır.
 * - Master zincirinde DynamicsCompressorNode ile üst üste gelen sprey ve AWP yankısında cızırtıyı/clipping'i önler.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxGain: GainNode | null = null;
  private movementGain: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private softClipCurve: Float32Array<ArrayBuffer> | null = null;

  private readonly decodedBuffers = new Map<AudioEventId, AudioBuffer>();
  private readonly loadedEventIds = new Set<AudioEventId>();
  private readonly statusListeners = new Set<AudioStatusListener>();
  private preloadStarted = false;

  private muted = false;
  private masterVolume = 0.8;
  private sfxVolume = 1.0;
  private movementVolume = 0.85;
  private sourceMode: AudioSourceMode = 'auto';
  private stepVariantCounter = 0;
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
    const modeChanged = this.sourceMode !== settings.sourceMode;
    this.muted = settings.muted;
    this.masterVolume = Math.max(0, Math.min(1, settings.masterVolume));
    this.sfxVolume = Math.max(0, Math.min(1, settings.sfxVolume));
    this.movementVolume = Math.max(0, Math.min(1, settings.movementVolume));
    this.sourceMode = settings.sourceMode;
    this.syncGainNodes();
    if (modeChanged) {
      this.emitStatus();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public getSourceStatusSummary(): AudioStatusSummary {
    return computeAudioStatusSummary(this.sourceMode, this.loadedEventIds);
  }

  public subscribeStatus(listener: AudioStatusListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /**
   * İlk kullanıcı etkileşiminde AudioContext'i başlatır/uyandırır ve gerçek kayıtları arka planda yükler.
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
    this.startPreloadRealAudio(ctx);
  }

  public playWeaponFire(weaponId: WeaponId): void {
    if (weaponId === 'rifle_ak') {
      this.playEvent('ak47');
      return;
    }
    if (weaponId === 'pistol_9mm') {
      this.playEvent('pistol');
      return;
    }
    if (weaponId === 'sniper_awp') {
      this.playEvent('awp');
      return;
    }
    this.playEvent('knife_swing');
  }

  public playAwpBolt(): void {
    this.playEvent('awp_bolt');
  }

  public playKnifeHit(): void {
    this.playEvent('knife_hit');
  }

  public playKnifeDeploy(): void {
    this.playEvent('knife_deploy');
  }

  public playReloadOut(): void {
    this.playEvent('reload_out');
  }

  public playReloadIn(): void {
    this.playEvent('reload_in');
  }

  public playReload(): void {
    this.playReloadOut();
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (!this.disposed) {
          this.playReloadIn();
        }
      }, 360);
    }
  }

  public playEmptyClick(): void {
    this.playEvent('empty_click');
  }

  public playScopeToggle(level: ScopeLevel): void {
    const ready = this.preparePlayback('sfx');
    if (!ready) {
      return;
    }
    const { ctx, out, now } = ready;
    const baseFreq = level === 1 ? 1520 : level === 2 ? 1920 : 1020;
    this.playTone(ctx, out, now, 'sine', baseFreq, baseFreq * 0.72, 0.036, 0.2);
    this.playFilteredNoise(ctx, out, now, 'bandpass', 3700, 4.2, 0.024, 0.14);
  }

  public playHit(isHeadshot: boolean): void {
    this.playEvent(isHeadshot ? 'headshot' : 'hit');
  }

  public playFootstep(): void {
    this.stepVariantCounter = (this.stepVariantCounter + 1) % 4;
    this.playEvent('footstep');
  }

  public playJump(): void {
    this.playEvent('jump');
  }

  public playLand(): void {
    this.playEvent('land');
  }

  public playWallImpact(): void {
    this.playEvent('impact');
  }

  /**
   * Ayarlar -> Ses sekmesindeki "Test Sesi" butonu için aktif ses kaynağı modunda kısa önizleme çalar.
   */
  public playTestSound(weapon: 'ak47' | 'awp' = 'ak47'): void {
    this.unlock();
    if (this.disposed || this.muted) {
      return;
    }
    this.playEvent(weapon);
    if (weapon === 'awp' && typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (!this.disposed && !this.muted) {
          this.playEvent('awp_bolt');
        }
      }, 420);
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.statusListeners.clear();
    this.decodedBuffers.clear();
    this.loadedEventIds.clear();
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
    this.compressor = null;
    this.sfxGain = null;
    this.movementGain = null;
    this.reverbConvolver = null;
    this.reverbReturnGain = null;
    this.noiseBuffer = null;
    this.softClipCurve = null;
  }

  private playEvent(eventId: AudioEventId): void {
    const entry = AUDIO_MANIFEST[eventId];
    const ready = this.preparePlayback(entry.bus);
    if (!ready) {
      return;
    }
    const { ctx, out, now } = ready;
    const realBuffer = this.decodedBuffers.get(eventId) ?? null;
    const useReal = shouldUseRealBuffer(this.sourceMode, realBuffer !== null);

    if (useReal && realBuffer) {
      this.playRealBuffer(ctx, out, now, realBuffer, entry);
      if (eventId === 'ak47') {
        // AK-47M gerçek kaydına yakın plan göğüs darbesi + gaz pistonu / sürgü mekanik çatırtısı ekle
        const jitter = 1 + (Math.random() * 2 - 1) * 0.035;
        this.playTone(ctx, out, now, 'triangle', 152 * jitter, 42 * jitter, 0.095, 0.36);
        this.playFilteredNoise(ctx, out, now, 'highpass', 3100 * jitter, 0.8, 0.038, 0.22);
        this.playFilteredNoise(ctx, out, now + 0.028, 'bandpass', 3650 * jitter, 4.0, 0.028, 0.19);
        this.playTone(ctx, out, now + 0.03, 'triangle', 1680 * jitter, 940 * jitter, 0.022, 0.12);
      } else if (eventId === 'awp') {
        // AWP gerçek kaydına .338 Lapua Magnum derin basınç dalgası + süpersonik namlu çatlaması ekle
        const jitter = 1 + (Math.random() * 2 - 1) * 0.025;
        this.playTone(ctx, out, now, 'sine', 112 * jitter, 24 * jitter, 0.34, 0.56);
        this.playTone(ctx, out, now, 'triangle', 185 * jitter, 44 * jitter, 0.14, 0.26);
        this.playFilteredNoise(ctx, out, now, 'highpass', 2250 * jitter, 0.75, 0.065, 0.28);
      } else if (eventId === 'headshot') {
        // Kafa vuruşunda gerçek metal tınısına çok ince yüksek frekanslı netlik tıkı ekle
        this.playTone(ctx, out, now, 'sine', 2840, 2580, 0.09, 0.16);
      }
      return;
    }

    this.playSynthesizedEvent(ctx, out, now, eventId);
  }

  private playRealBuffer(
    ctx: AudioContext,
    out: GainNode,
    now: number,
    buffer: AudioBuffer,
    entry: (typeof AUDIO_MANIFEST)[AudioEventId],
  ): void {
    const { playbackRate, gain } = computeJitteredRateAndGain(
      entry.baseGain,
      entry.pitchJitter,
      entry.gainJitter,
    );

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, now);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(gain, now);

    // AK-47M ve AWP gerçek kayıtlarında mobil hoparlörlerde tok ve net FPS vurgusu için EQ mastering
    if (entry.id === 'ak47') {
      const lowPunch = ctx.createBiquadFilter();
      lowPunch.type = 'peaking';
      lowPunch.frequency.setValueAtTime(175, now);
      lowPunch.Q.setValueAtTime(1.1, now);
      lowPunch.gain.setValueAtTime(4.8, now);

      const bark = ctx.createBiquadFilter();
      bark.type = 'peaking';
      bark.frequency.setValueAtTime(2350, now);
      bark.Q.setValueAtTime(1.25, now);
      bark.gain.setValueAtTime(3.6, now);

      src.connect(lowPunch);
      lowPunch.connect(bark);
      bark.connect(gainNode);
    } else if (entry.id === 'awp') {
      const subCannon = ctx.createBiquadFilter();
      subCannon.type = 'lowshelf';
      subCannon.frequency.setValueAtTime(165, now);
      subCannon.gain.setValueAtTime(6.2, now);

      const midBoom = ctx.createBiquadFilter();
      midBoom.type = 'peaking';
      midBoom.frequency.setValueAtTime(1050, now);
      midBoom.Q.setValueAtTime(0.95, now);
      midBoom.gain.setValueAtTime(3.4, now);

      src.connect(subCannon);
      subCannon.connect(midBoom);
      midBoom.connect(gainNode);
    } else {
      src.connect(gainNode);
    }

    gainNode.connect(out);

    if (entry.reverbSend > 0 && this.reverbConvolver) {
      const sendGain = ctx.createGain();
      sendGain.gain.setValueAtTime(entry.reverbSend, now);
      gainNode.connect(sendGain);
      sendGain.connect(this.reverbConvolver);
    }

    src.start(now);
  }

  /**
   * Katmanlı Web Audio API sentezi (her olay için özel tasarım + açık alan yankısı).
   */
  private playSynthesizedEvent(
    ctx: AudioContext,
    out: GainNode,
    now: number,
    eventId: AudioEventId,
  ): void {
    const entry = AUDIO_MANIFEST[eventId];
    const { playbackRate: pitchMul, gain: gainScale } = computeJitteredRateAndGain(
      1.0,
      entry.pitchJitter,
      entry.gainJitter,
    );

    const synthBus = ctx.createGain();
    synthBus.gain.setValueAtTime(gainScale, now);
    synthBus.connect(out);
    if (entry.reverbSend > 0 && this.reverbConvolver) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(entry.reverbSend, now);
      synthBus.connect(send);
      send.connect(this.reverbConvolver);
    }

    switch (eventId) {
      case 'ak47': {
        // 1) Güçlü göğüs bas darbesi (7.62x39mm düşük frekans vuruşu)
        this.playTone(ctx, synthBus, now, 'triangle', 166 * pitchMul, 36 * pitchMul, 0.14, 0.72);
        this.playTone(ctx, synthBus, now, 'sine', 96 * pitchMul, 32 * pitchMul, 0.11, 0.42);
        // 2) Çift bantlı barut patlaması + namlu çatlaması (waveshaper + bandpass)
        this.playSaturatedNoise(ctx, synthBus, now, 'bandpass', 980 * pitchMul, 0.85, 0.155, 0.72);
        this.playSaturatedNoise(ctx, synthBus, now, 'bandpass', 2150 * pitchMul, 1.25, 0.085, 0.48);
        this.playFilteredNoise(ctx, synthBus, now, 'highpass', 3100 * pitchMul, 0.75, 0.055, 0.36);
        // 3) Karakteristik AK metalik sürgü/gaz pistonu tıkırtısı
        this.playFilteredNoise(
          ctx,
          synthBus,
          now + 0.028,
          'bandpass',
          3650 * pitchMul,
          4.0,
          0.032,
          0.28,
        );
        this.playTone(
          ctx,
          synthBus,
          now + 0.03,
          'triangle',
          1720 * pitchMul,
          920 * pitchMul,
          0.026,
          0.18,
        );
        return;
      }

      case 'awp': {
        // 1) Ağır .338 Lapua Magnum derin basınç dalgası + harmonize gövde gümlemesi
        this.playTone(ctx, synthBus, now, 'sine', 124 * pitchMul, 22 * pitchMul, 0.44, 0.94);
        this.playTone(ctx, synthBus, now, 'sawtooth', 182 * pitchMul, 30 * pitchMul, 0.24, 0.42);
        this.playTone(ctx, synthBus, now, 'triangle', 420 * pitchMul, 155 * pitchMul, 0.075, 0.28);
        // 2) Yüksek basınçlı namlu patlaması + süpersonik çatlama + geniş avlu yankısı
        this.playSaturatedNoise(ctx, synthBus, now, 'lowpass', 1850 * pitchMul, 0.6, 0.4, 0.88);
        this.playSaturatedNoise(ctx, synthBus, now, 'bandpass', 1150 * pitchMul, 0.85, 0.22, 0.56);
        this.playFilteredNoise(ctx, synthBus, now, 'highpass', 2350 * pitchMul, 0.7, 0.13, 0.48);
        return;
      }

      case 'awp_bolt': {
        // İki aşamalı kurma kolu çekme + ileri kilitleme
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 2850 * pitchMul, 3.2, 0.048, 0.28);
        this.playTone(ctx, synthBus, now + 0.01, 'triangle', 960 * pitchMul, 620 * pitchMul, 0.036, 0.18);
        this.playFilteredNoise(
          ctx,
          synthBus,
          now + 0.22,
          'bandpass',
          3350 * pitchMul,
          3.5,
          0.052,
          0.32,
        );
        this.playTone(
          ctx,
          synthBus,
          now + 0.23,
          'triangle',
          1220 * pitchMul,
          790 * pitchMul,
          0.042,
          0.2,
        );
        return;
      }

      case 'pistol': {
        // Hızlı, kuru ve keskin 9MM çatlama + kısa mekanizma tıkı
        this.playTone(ctx, synthBus, now, 'triangle', 268 * pitchMul, 72 * pitchMul, 0.068, 0.44);
        this.playSaturatedNoise(ctx, synthBus, now, 'bandpass', 1920 * pitchMul, 1.15, 0.078, 0.56);
        this.playFilteredNoise(
          ctx,
          synthBus,
          now + 0.022,
          'bandpass',
          3950 * pitchMul,
          3.4,
          0.026,
          0.2,
        );
        return;
      }

      case 'knife_swing': {
        // Filtrelenmiş hızlı hava "whoosh"
        const src = this.createNoiseSource(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1.9;
        filter.frequency.setValueAtTime(2200 * pitchMul, now);
        filter.frequency.exponentialRampToValueAtTime(420 * pitchMul, now + 0.125);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.46, now + 0.022);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.135);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(synthBus);
        src.start(now);
        src.stop(now + 0.145);
        return;
      }

      case 'knife_hit': {
        // İsabette tok kesme / darbe sesi
        this.playTone(ctx, synthBus, now, 'triangle', 195 * pitchMul, 54 * pitchMul, 0.088, 0.52);
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 2550 * pitchMul, 1.4, 0.075, 0.48);
        this.playFilteredNoise(ctx, synthBus, now, 'lowpass', 720 * pitchMul, 0.9, 0.095, 0.36);
        return;
      }

      case 'knife_deploy': {
        // Kelebek bıçak iki kademeli metalik mandal açılışı
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 4300 * pitchMul, 4.5, 0.024, 0.2);
        this.playTone(ctx, synthBus, now, 'sine', 2950 * pitchMul, 2400 * pitchMul, 0.04, 0.12);
        this.playFilteredNoise(ctx, synthBus, now + 0.075, 'bandpass', 5100 * pitchMul, 5.0, 0.026, 0.24);
        this.playTone(ctx, synthBus, now + 0.078, 'sine', 3780 * pitchMul, 3150 * pitchMul, 0.055, 0.14);
        return;
      }

      case 'reload_out': {
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 2450 * pitchMul, 3.2, 0.052, 0.3);
        this.playTone(ctx, synthBus, now + 0.008, 'square', 680 * pitchMul, 420 * pitchMul, 0.036, 0.14);
        return;
      }

      case 'reload_in': {
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 3150 * pitchMul, 3.6, 0.055, 0.34);
        this.playTone(ctx, synthBus, now + 0.008, 'triangle', 1080 * pitchMul, 740 * pitchMul, 0.044, 0.22);
        return;
      }

      case 'empty_click': {
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 4250 * pitchMul, 4.4, 0.022, 0.28);
        this.playTone(ctx, synthBus, now, 'square', 1420 * pitchMul, 740 * pitchMul, 0.018, 0.16);
        return;
      }

      case 'hit': {
        // Net, kısa hitmarker tick
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 3050 * pitchMul, 2.6, 0.024, 0.34);
        this.playTone(ctx, synthBus, now, 'triangle', 540 * pitchMul, 210 * pitchMul, 0.032, 0.26);
        return;
      }

      case 'headshot': {
        // Parlak metalik CS "dink!" sesi
        this.playTone(ctx, synthBus, now, 'sine', 2760 * pitchMul, 2520 * pitchMul, 0.15, 0.44);
        this.playTone(ctx, synthBus, now, 'triangle', 4120 * pitchMul, 3840 * pitchMul, 0.115, 0.3);
        this.playFilteredNoise(ctx, synthBus, now, 'highpass', 3500 * pitchMul, 1.3, 0.032, 0.36);
        return;
      }

      case 'footstep': {
        // Zemine/adıma göre hafif farklı tonlu kum & taş adımları
        const surfaceTint = this.stepVariantCounter % 2 === 0 ? 1.0 : 1.14;
        this.playFilteredNoise(
          ctx,
          synthBus,
          now,
          'bandpass',
          760 * pitchMul * surfaceTint,
          1.35,
          0.075,
          0.22,
        );
        this.playTone(
          ctx,
          synthBus,
          now,
          'sine',
          118 * pitchMul * surfaceTint,
          54 * pitchMul,
          0.058,
          0.15,
        );
        return;
      }

      case 'jump': {
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 620 * pitchMul, 1.2, 0.085, 0.16);
        this.playTone(ctx, synthBus, now, 'sine', 92 * pitchMul, 145 * pitchMul, 0.065, 0.12);
        return;
      }

      case 'land': {
        this.playTone(ctx, synthBus, now, 'sine', 108 * pitchMul, 38 * pitchMul, 0.095, 0.34);
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 540 * pitchMul, 1.0, 0.105, 0.28);
        return;
      }

      case 'impact': {
        this.playFilteredNoise(ctx, synthBus, now, 'bandpass', 1880 * pitchMul, 1.8, 0.052, 0.3);
        this.playTone(ctx, synthBus, now, 'sine', 2850 * pitchMul, 1650 * pitchMul, 0.035, 0.12);
        return;
      }
    }
  }

  private startPreloadRealAudio(ctx: AudioContext): void {
    if (this.preloadStarted || typeof fetch !== 'function') {
      return;
    }
    this.preloadStarted = true;

    for (const id of AUDIO_EVENT_IDS) {
      const file = AUDIO_MANIFEST[id].file;
      if (!file) {
        continue;
      }
      void this.loadSingleBuffer(ctx, id, file);
    }
  }

  private async loadSingleBuffer(
    ctx: AudioContext,
    eventId: AudioEventId,
    url: string,
  ): Promise<void> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        return;
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.toLowerCase().includes('text/html')) {
        return;
      }
      const rawBuffer = await response.arrayBuffer();
      if (rawBuffer.byteLength < 1000 || this.disposed) {
        return;
      }
      const decoded = await ctx.decodeAudioData(rawBuffer.slice(0));
      if (this.disposed) {
        return;
      }
      this.decodedBuffers.set(eventId, decoded);
      this.loadedEventIds.add(eventId);
      this.emitStatus();
    } catch {
      // Dosya yoksa veya tarayıcı codec'i desteklemiyorsa sessizce katmanlı senteze düş
    }
  }

  private emitStatus(): void {
    const summary = this.getSourceStatusSummary();
    for (const listener of this.statusListeners) {
      listener(summary);
    }
  }

  private syncGainNodes(): void {
    if (!this.ctx || !this.masterGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const masterLevel = this.muted ? 0 : this.masterVolume * 0.92;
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

      // Master zincirinde DynamicsCompressor: sprey ve AWP yankısında cızırtı/clipping engeli
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -12;
      this.compressor.knee.value = 14;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume * 0.92;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.compressor);

      this.movementGain = this.ctx.createGain();
      this.movementGain.gain.value = this.movementVolume;
      this.movementGain.connect(this.compressor);

      // Prosedürel açık alan/avlu yankısı (ConvolverNode — AWP ve AK dış mekân kuyruğu)
      this.reverbConvolver = this.ctx.createConvolver();
      this.reverbConvolver.buffer = this.buildCourtyardImpulseResponse(this.ctx, 0.92);
      this.reverbReturnGain = this.ctx.createGain();
      this.reverbReturnGain.gain.value = 0.46;
      this.reverbConvolver.connect(this.reverbReturnGain);
      this.reverbReturnGain.connect(this.sfxGain);

      this.noiseBuffer = this.buildWhiteNoiseBuffer(this.ctx, 0.6);
      this.softClipCurve = this.buildSoftClipCurve(512);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private preparePlayback(
    bus: AudioBus = 'sfx',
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
    this.startPreloadRealAudio(ctx);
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

  /**
   * Açık çöl avlusu taş duvar yansımaları için kısa prosedürel dürtü yanıtı (IR).
   */
  private buildCourtyardImpulseResponse(ctx: AudioContext, durationSeconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    const earlyTaps = [0.022, 0.047, 0.079, 0.118, 0.165];

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i += 1) {
        const t = i / length;
        const decay = Math.pow(1 - t, 2.75);
        const white = Math.random() * 2 - 1;
        // Sıcak taş duvar sönümlemesi (basit tek kutuplu alçak geçiren)
        lp = lp * 0.68 + white * 0.32;
        data[i] = lp * decay * 0.55;
      }
      // Kısa erken duvar yansımaları (slap-back)
      for (let k = 0; k < earlyTaps.length; k += 1) {
        const tapOffset = Math.floor((earlyTaps[k]! + ch * 0.004) * ctx.sampleRate);
        if (tapOffset >= 0 && tapOffset < length) {
          const prev = data[tapOffset] ?? 0;
          data[tapOffset] = prev + (0.42 - k * 0.065) * (k % 2 === 0 ? 1 : -0.85);
        }
      }
    }
    return buffer;
  }

  private buildSoftClipCurve(samples: number): Float32Array<ArrayBuffer> {
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i += 1) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * 2.6);
    }
    return curve;
  }

  private createNoiseSource(ctx: AudioContext): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer ?? this.buildWhiteNoiseBuffer(ctx, 0.6);
    return src;
  }

  private playTone(
    ctx: AudioContext,
    out: AudioNode,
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
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    out: AudioNode,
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
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  private playSaturatedNoise(
    ctx: AudioContext,
    out: AudioNode,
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

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.softClipCurve ?? this.buildSoftClipCurve(512);
    shaper.oversample = '2x';

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(shaper);
    shaper.connect(gain);
    gain.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }
}
