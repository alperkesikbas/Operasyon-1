import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../src/core/EventBus';

describe('EventBus', () => {
  it('abone olunan olayı yayınlandığında dinleyiciye iletir', () => {
    const bus = new EventBus();
    const handler = vi.fn();

    bus.on('engine:ready', handler);
    bus.emit('engine:ready', { width: 1280, height: 720, pixelRatio: 1.5 });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ width: 1280, height: 720, pixelRatio: 1.5 });
  });

  it('abonelikten çıkıldığında dinleyiciyi bir daha çağırmaz', () => {
    const bus = new EventBus();
    const handler = vi.fn();

    const unsubscribe = bus.on('engine:resized', handler);
    unsubscribe();
    bus.emit('engine:resized', { width: 800, height: 600, pixelRatio: 1 });

    expect(handler).not.toHaveBeenCalled();
    expect(bus.listenerCount('engine:resized')).toBe(0);
  });

  it('clear() tüm dinleyicileri temizler', () => {
    const bus = new EventBus();
    bus.on('engine:ready', vi.fn());
    bus.on('engine:error', vi.fn());

    expect(bus.listenerCount()).toBe(2);
    bus.clear();
    expect(bus.listenerCount()).toBe(0);
  });
});
