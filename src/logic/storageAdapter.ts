/**
 * Durable key/value storage for progress, settings and the device id.
 * Web: localStorage. Native app: @capacitor/preferences (UserDefaults / SharedPreferences),
 * which the OS does not clear under storage pressure like WebView localStorage.
 */
export interface StorageAdapter {
  readonly kind: 'local' | 'preferences' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface WebStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createLocalStorageAdapter(storage: WebStorageLike): StorageAdapter {
  return {
    kind: 'local',
    async get(key) {
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    async set(key, value) {
      try {
        storage.setItem(key, value);
      } catch {
        // quota / private mode: ignore
      }
    },
    async remove(key) {
      try {
        storage.removeItem(key);
      } catch {
        // ignore
      }
    },
  };
}

/** Shape of `Preferences` from @capacitor/preferences (injected, so this file stays testable). */
export interface PreferencesLike {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
}

export function createPreferencesAdapter(preferences: PreferencesLike): StorageAdapter {
  return {
    kind: 'preferences',
    get: async (key) => (await preferences.get({ key })).value,
    set: (key, value) => preferences.set({ key, value }),
    remove: (key) => preferences.remove({ key }),
  };
}

export function createMemoryAdapter(initial: Record<string, string> = {}): StorageAdapter & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    kind: 'memory',
    data,
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => void data.set(key, value),
    remove: async (key) => void data.delete(key),
  };
}
