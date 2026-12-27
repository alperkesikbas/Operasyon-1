import { describe, expect, it } from 'vitest';
import {
  AUDIO_EVENT_IDS,
  AUDIO_MANIFEST,
  AudioEventId,
  computeAudioStatusSummary,
  computeJitteredRateAndGain,
  formatAudioStatusText,
  sanitizeAudioSourceMode,
  shouldUseRealBuffer,
} from '../../src/audio/AudioManifest';
import { createDefaultSettings, sanitizeSettings } from '../../src/settings/settingsStore';

describe('AudioManifest & Hibrit Ses Durumu', () => {
  it('tüm hedef ses olayları geçerli manifest girişlerine sahiptir', () => {
    const requiredEvents: AudioEventId[] = [
      'ak47',
      'pistol',
      'awp',
      'awp_bolt',
      'knife_swing',
      'knife_hit',
      'knife_deploy',
      'reload_out',
      'reload_in',
      'empty_click',
      'hit',
      'headshot',
      'footstep',
      'jump',
      'land',
      'impact',
    ];
    for (const id of requiredEvents) {
      expect(AUDIO_EVENT_IDS).toContain(id);
      const entry = AUDIO_MANIFEST[id];
      expect(entry.id).toBe(id);
      expect(entry.baseGain).toBeGreaterThan(0);
      expect(entry.pitchJitter).toBeGreaterThanOrEqual(0.03);
      expect(entry.pitchJitter).toBeLessThanOrEqual(0.05);
      if (entry.file !== null) {
        expect(entry.file).toMatch(/^\.\/assets\/audio\/.+\.(wav|ogg|mp3)$/);
      }
    }
  });

  it('ses kaynağı modu (auto/real/synth) bozuk girdilerde varsayılana düşer', () => {
    expect(sanitizeAudioSourceMode('auto')).toBe('auto');
    expect(sanitizeAudioSourceMode('real')).toBe('real');
    expect(sanitizeAudioSourceMode('synth')).toBe('synth');
    expect(sanitizeAudioSourceMode('invalid')).toBe('auto');
    expect(sanitizeAudioSourceMode(null, 'synth')).toBe('synth');

    const sanitized = sanitizeSettings(
      { audio: { sourceMode: 'broken-mode', masterVolume: 0.7 } },
      createDefaultSettings(),
    );
    expect(sanitized.audio.sourceMode).toBe('auto');
    expect(sanitized.audio.masterVolume).toBe(0.7);
  });

  it('gerçek kayıt / sentez sayımını ve mod geçişini doğru hesaplar', () => {
    const loaded = new Set<AudioEventId>(['ak47', 'awp', 'pistol', 'footstep']);

    const autoSummary = computeAudioStatusSummary('auto', loaded);
    expect(autoSummary.realCount).toBe(4);
    expect(autoSummary.synthCount).toBe(AUDIO_EVENT_IDS.length - 4);
    expect(formatAudioStatusText(autoSummary)).toBe(
      `4 gerçek kayıt · ${AUDIO_EVENT_IDS.length - 4} sentez`,
    );

    const synthSummary = computeAudioStatusSummary('synth', loaded);
    expect(synthSummary.realCount).toBe(0);
    expect(synthSummary.synthCount).toBe(AUDIO_EVENT_IDS.length);
    expect(shouldUseRealBuffer('synth', true)).toBe(false);
    expect(shouldUseRealBuffer('auto', true)).toBe(true);
    expect(shouldUseRealBuffer('real', false)).toBe(false);
  });

  it('pitch ve ses seviyesi varyasyonunu güvenli sınırlarda uygular', () => {
    const low = computeJitteredRateAndGain(0.8, 0.04, 0.05, () => 0);
    const high = computeJitteredRateAndGain(0.8, 0.04, 0.05, () => 1);
    expect(low.playbackRate).toBeCloseTo(0.96, 5);
    expect(high.playbackRate).toBeCloseTo(1.04, 5);
    expect(low.gain).toBeCloseTo(0.76, 5);
    expect(high.gain).toBeCloseTo(0.84, 5);
  });
});
