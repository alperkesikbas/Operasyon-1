import { describe, expect, it, vi } from 'vitest';
import { GameLoop, MAX_DELTA_TIME } from '../../src/core/GameLoop';

describe('GameLoop', () => {
  it('çalışmıyorken step() çağrıldığında dinleyicileri çalıştırmaz', () => {
    const loop = new GameLoop();
    const callback = vi.fn();
    loop.subscribe(callback);

    const delta = loop.step(0.016);

    expect(delta).toBe(0);
    expect(callback).not.toHaveBeenCalled();
  });

  it('deltaTime değerini MAX_DELTA_TIME ile sınırlar', () => {
    const loop = new GameLoop();
    const callback = vi.fn();
    loop.subscribe(callback);
    loop.start();

    const delta = loop.step(0.5);

    expect(delta).toBe(MAX_DELTA_TIME);
    expect(callback).toHaveBeenCalledWith(MAX_DELTA_TIME);
  });

  it('negatif veya geçersiz deltaTime değerlerini 0 olarak işler', () => {
    const loop = new GameLoop();
    const callback = vi.fn();
    loop.subscribe(callback);
    loop.start();

    expect(loop.step(-0.1)).toBe(0);
    expect(loop.step(Number.NaN)).toBe(0);
    expect(callback).toHaveBeenCalledWith(0);
  });

  it('dispose() döngüyü durdurur ve abonelikleri temizler', () => {
    const loop = new GameLoop();
    const callback = vi.fn();
    loop.subscribe(callback);
    loop.start();

    loop.dispose();
    loop.step(0.016);

    expect(loop.isRunning()).toBe(false);
    expect(callback).not.toHaveBeenCalled();
  });
});
