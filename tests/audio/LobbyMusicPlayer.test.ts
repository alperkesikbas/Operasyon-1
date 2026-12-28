import { describe, expect, it } from 'vitest';
import {
  HICAZ_SCALE_HZ,
  LOBBY_FADE_IN_SEC,
  LOBBY_FADE_OUT_SEC,
  LOBBY_MUSIC_BASE_GAIN,
  LOBBY_MUSIC_URL,
  LobbyMusicPlayer,
  computeEffectiveLobbyMusicGain,
} from '../../src/audio/LobbyMusicPlayer';
import { createDefaultSettings, sanitizeSettings } from '../../src/settings/settingsStore';

describe('LobbyMusicPlayer', () => {
  it('defines Hicaz / Phrygian Dominant scale on D and hybrid audio constants', () => {
    expect(LOBBY_MUSIC_URL).toBe('/audio/lobby-music.mp3');
    expect(LOBBY_FADE_IN_SEC).toBe(1.2);
    expect(LOBBY_FADE_OUT_SEC).toBe(0.8);
    expect(HICAZ_SCALE_HZ[0]).toBeCloseTo(146.83, 1); // D3
    expect(HICAZ_SCALE_HZ[1]).toBeCloseTo(155.56, 1); // Eb3
    expect(HICAZ_SCALE_HZ[2]).toBeCloseTo(185.0, 1); // F#3
  });

  it('computes effective lobby music gain respecting enabled, muted, and masterVolume', () => {
    expect(computeEffectiveLobbyMusicGain(false, false, 1.0)).toBe(0);
    expect(computeEffectiveLobbyMusicGain(true, true, 1.0)).toBe(0);
    expect(computeEffectiveLobbyMusicGain(true, false, 1.0)).toBeCloseTo(LOBBY_MUSIC_BASE_GAIN, 4);
    expect(computeEffectiveLobbyMusicGain(true, false, 0.5)).toBeCloseTo(
      LOBBY_MUSIC_BASE_GAIN * 0.5,
      4,
    );
  });

  it('persists and sanitizes lobbyMusicEnabled in SettingsStore', () => {
    const defaults = createDefaultSettings(false);
    expect(defaults.audio.lobbyMusicEnabled).toBe(true);

    const disabled = sanitizeSettings({ audio: { lobbyMusicEnabled: false } }, defaults);
    expect(disabled.audio.lobbyMusicEnabled).toBe(false);

    const fallback = sanitizeSettings({ audio: { lobbyMusicEnabled: 'invalid' } }, defaults);
    expect(fallback.audio.lobbyMusicEnabled).toBe(true);
  });

  it('constructs and disposes safely in non-browser Node/Vitest environment', () => {
    const player = new LobbyMusicPlayer();
    expect(player.getMode()).toBe('idle');
    player.setLobbyActive(true);
    player.setEnabled(false);
    player.setLobbyActive(false);
    player.dispose();
    expect(player.getMode()).toBe('idle');
  });
});
