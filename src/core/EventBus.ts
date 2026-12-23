/**
 * Oyun genelindeki tip güvenli olay haritası.
 * Yeni sistemler eklendikçe olay tipleri yalnızca burada tanımlanır.
 */
export interface GameEventMap {
  'engine:ready': { width: number; height: number; pixelRatio: number };
  'engine:resized': { width: number; height: number; pixelRatio: number };
  'engine:error': { title: string; message: string; detail: string };
}

type EventKey = keyof GameEventMap;
type EventHandler<K extends EventKey> = (payload: GameEventMap[K]) => void;

/**
 * Sistemler arası gevşek bağlı (decoupled) haberleşme hattı.
 */
export class EventBus {
  private readonly listeners = new Map<EventKey, Set<EventHandler<EventKey>>>();

  public on<K extends EventKey>(event: K, handler: EventHandler<K>): () => void {
    let handlers = this.listeners.get(event);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(event, handlers);
    }
    const typedHandler = handler as EventHandler<EventKey>;
    handlers.add(typedHandler);

    return () => {
      this.off(event, handler);
    };
  }

  public off<K extends EventKey>(event: K, handler: EventHandler<K>): void {
    const handlers = this.listeners.get(event);
    if (!handlers) {
      return;
    }
    handlers.delete(handler as EventHandler<EventKey>);
    if (handlers.size === 0) {
      this.listeners.delete(event);
    }
  }

  public emit<K extends EventKey>(event: K, payload: GameEventMap[K]): void {
    const handlers = this.listeners.get(event);
    if (!handlers) {
      return;
    }
    for (const handler of handlers) {
      handler(payload);
    }
  }

  public listenerCount(event?: EventKey): number {
    if (event) {
      return this.listeners.get(event)?.size ?? 0;
    }
    let total = 0;
    for (const handlers of this.listeners.values()) {
      total += handlers.size;
    }
    return total;
  }

  public clear(): void {
    this.listeners.clear();
  }
}
