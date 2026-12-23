export const MAX_DELTA_TIME = 0.05;

export type UpdateCallback = (deltaSeconds: number) => void;

/**
 * Kare süresi (deltaTime) sınırlı oyun güncelleme döngüsü.
 * Sekme arka plana gidip döndüğünde fizik/hareket sıçramasını önler.
 */
export class GameLoop {
  private readonly callbacks = new Set<UpdateCallback>();
  private running = false;

  public subscribe(callback: UpdateCallback): () => void {
    this.callbacks.add(callback);
    return () => {
      this.callbacks.delete(callback);
    };
  }

  public start(): void {
    this.running = true;
  }

  public stop(): void {
    this.running = false;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public step(rawDeltaSeconds: number): number {
    if (!this.running) {
      return 0;
    }

    const clampedDelta =
      !Number.isFinite(rawDeltaSeconds) || rawDeltaSeconds <= 0
        ? 0
        : Math.min(rawDeltaSeconds, MAX_DELTA_TIME);

    for (const callback of this.callbacks) {
      callback(clampedDelta);
    }

    return clampedDelta;
  }

  public dispose(): void {
    this.running = false;
    this.callbacks.clear();
  }
}
