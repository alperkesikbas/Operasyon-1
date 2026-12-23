import { describe, expect, it } from 'vitest';
import { resolveZoneLabel } from '../../src/ui/MinimapRadar';

describe('MinimapRadar — Bölge Çözümleme', () => {
  it('oyuncunun başlangıç noktasında MID bölgesini döndürür', () => {
    expect(resolveZoneLabel(0, -10.5)).toBe('MID');
  });

  it('A Site, B Site, A Long ve B Tunnels konumlarını doğru sınıflandırır', () => {
    expect(resolveZoneLabel(21, 22)).toBe('A SITE');
    expect(resolveZoneLabel(-20, 22)).toBe('B SITE');
    expect(resolveZoneLabel(24, -4)).toBe('A LONG');
    expect(resolveZoneLabel(-22, -2)).toBe('B TUNNELS');
  });
});
