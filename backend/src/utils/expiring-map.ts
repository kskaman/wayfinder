/** Keeps values in memory for a limited time, and drops the oldest when there are too many. */
export class ExpiringMap<T> {
  /** A Map keeps the order things were added in, so the oldest come first. */
  private readonly entries = new Map<string, { value: T; addedAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxSize: number,
  ) {}

  set(key: string, value: T) {
    this.entries.delete(key);
    this.entries.set(key, { value, addedAt: Date.now() });
    this.removeOld();
  }

  get(key: string): T | undefined {
    this.removeOld();
    return this.entries.get(key)?.value;
  }

  private removeOld() {
    for (const [key, { addedAt }] of this.entries) {
      const isExpired = Date.now() - addedAt > this.ttlMs;
      if (!isExpired && this.entries.size <= this.maxSize) return;
      this.entries.delete(key);
    }
  }
}
