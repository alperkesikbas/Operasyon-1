import { describe, expect, it } from 'vitest';
import {
  ARMS_GLB_FILE,
  WEAPON_GLB_FILES,
  hasGlbMagicHeader,
} from '../../src/weapons/ViewmodelGlbLoader';

describe('ViewmodelGlbLoader', () => {
  it('maps expected drop-in GLB filenames for all weapons and arms', () => {
    expect(WEAPON_GLB_FILES).toEqual({
      rifle_ak: 'ak47.glb',
      pistol_9mm: 'pistol.glb',
      sniper_awp: 'awp.glb',
      knife_tactical: 'knife.glb',
    });
    expect(ARMS_GLB_FILE).toBe('arms.glb');
  });

  it('accepts valid binary glTF magic headers', () => {
    const valid = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0]);
    expect(hasGlbMagicHeader(valid.buffer)).toBe(true);
  });

  it('rejects HTML SPA fallback responses and truncated buffers', () => {
    const htmlBytes = new TextEncoder().encode('<!doctype html><html></html>');
    expect(hasGlbMagicHeader(htmlBytes.buffer)).toBe(false);

    const shortGlb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0]);
    expect(hasGlbMagicHeader(shortGlb.buffer)).toBe(false);
  });
});
