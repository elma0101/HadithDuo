/**
 * Anonymous device id: a random UUID made on first launch, sent as `X-Device-Id` with
 * recitation requests only, so the server can apply its daily limit. No personal data.
 */
export const DEVICE_ID_KEY = 'hadithduo_device_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function randomUuid(random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => crypto.getRandomValues(b)): string {
  const b = random(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The stored id, or a new one (stored). Works without storage (a new id per launch). */
export function getOrCreateDeviceId(storage: KeyValueStorage | null): string {
  try {
    const existing = storage?.getItem(DEVICE_ID_KEY);
    if (existing && UUID.test(existing)) return existing;
  } catch {
    // unreadable storage: fall through
  }
  const id = randomUuid();
  try {
    storage?.setItem(DEVICE_ID_KEY, id);
  } catch {
    // storage full or unavailable: the id lives for this launch only
  }
  return id;
}

let cached: string | null = null;

/** Loads (or creates and stores) the device id through the app's durable storage. */
export async function initDeviceId(adapter: {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}): Promise<string> {
  const existing = await adapter.get(DEVICE_ID_KEY).catch(() => null);
  if (existing && UUID.test(existing)) {
    cached = existing;
    return existing;
  }
  const id = randomUuid();
  await adapter.set(DEVICE_ID_KEY, id).catch(() => {});
  cached = id;
  return id;
}

export function getDeviceId(): string {
  if (!cached) cached = getOrCreateDeviceId(typeof window !== 'undefined' ? window.localStorage : null);
  return cached;
}
