export class StorageService {
  constructor(private readonly namespace = 'omnihub-labs') {}

  get<T>(key: string, fallback: T): T {
    try {
      const raw = window.localStorage.getItem(this.toKey(key));
      if (raw === null) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch (error) {
        console.warn(`[labs] invalid stored value for ${key}`, error);
        return fallback;
      }
    } catch (error) {
      console.warn(`[labs] failed to read ${key}`, error);
      return fallback;
    }
  }

  set<T>(key: string, value: T): boolean {
    try {
      window.localStorage.setItem(this.toKey(key), JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn(`[labs] failed to store ${key}`, error);
      return false;
    }
  }

  remove(key: string): void {
    try {
      window.localStorage.removeItem(this.toKey(key));
    } catch (error) {
      console.warn(`[labs] failed to remove ${key}`, error);
    }
  }

  private toKey(key: string): string {
    return `${this.namespace}:${key}`;
  }
}
