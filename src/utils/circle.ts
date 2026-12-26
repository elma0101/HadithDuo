/**
 * The phone's side of the circle. Until the learner joins, nothing here sends anything. Recalls
 * are kept in the app's storage and sent when there is a network.
 */
import type { CircleProfile } from '../logic/circleNames';
import { dropEvents, EVENTS_PER_REQUEST, keepEvents, readCircleMember, type CircleEvent, type CircleMember } from '../logic/circleOutbox';
import type { Everyone, MyCircle } from '../logic/circleTypes';
import { readCircleMemory, type CircleMemory, type CircleProblem } from '../logic/circleView';
import { createMemoryAdapter, type StorageAdapter } from '../logic/storageAdapter';
import { apiUrl } from './apiBase';

export const CIRCLE_KEY = 'hadithduo_circle_v1';
/** The last rankings received and what was already shown. */
export const CIRCLE_VIEW_KEY = 'hadithduo_circle_view_v1';
const TIMEOUT_MS = 15_000;

export type CircleResult<T> = { ok: true; value: T } | { ok: false; problem: CircleProblem };

const PROBLEMS: Record<number, CircleProblem> = { 400: 'invalid', 401: 'gone', 429: 'busy' };

async function request<T>(method: string, path: string, token: string | null, body?: unknown): Promise<CircleResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(apiUrl(`/api/circle${path}`), {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 204) return { ok: true, value: undefined as T };
    const answer = (await res.json().catch(() => null)) as (T & { code?: string }) | null;
    if (res.ok && answer) return { ok: true, value: answer };
    if (answer?.code === 'too_soon' || answer?.code === 'name_taken') return { ok: false, problem: answer.code };
    // A 401 or 400 that is not ours (a proxy, a captive network) must not erase anything.
    if ((res.status === 401 && answer?.code !== 'unknown_learner') || (res.status === 400 && answer?.code !== 'invalid')) {
      return { ok: false, problem: 'unavailable' };
    }
    return { ok: false, problem: PROBLEMS[res.status] ?? 'unavailable' };
  } catch {
    return { ok: false, problem: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

let storage: StorageAdapter = createMemoryAdapter();
let member: CircleMember | null = null;
let memory: CircleMemory = {};
const listeners = new Set<() => void>();
let sending: Promise<void> | null = null;

async function keep(next: CircleMember | null): Promise<void> {
  member = next;
  if (!next) memory = {};
  listeners.forEach((tell) => tell());
  if (!next) await storage.remove(CIRCLE_VIEW_KEY).catch(() => {});
  await (next ? storage.set(CIRCLE_KEY, JSON.stringify(next)) : storage.remove(CIRCLE_KEY)).catch(() => {});
}

/** Reads what the phone kept; called once before the first render. */
export async function initCircle(adapter: StorageAdapter): Promise<void> {
  storage = adapter;
  member = readCircleMember(await adapter.get(CIRCLE_KEY).catch(() => null));
  memory = member ? readCircleMemory(await adapter.get(CIRCLE_VIEW_KEY).catch(() => null)) : {};
}

/** Told when the learner joins, leaves, or gets another name. */
export function onCircleChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const circleMemory = (): CircleMemory => memory;

export function rememberCircle(part: CircleMemory): void {
  if (!member) return;
  memory = { ...memory, ...part };
  void storage.set(CIRCLE_VIEW_KEY, JSON.stringify(memory)).catch(() => {});
}

/** The learner's name and emblem, or null before joining. */
export const circleProfile = (): CircleProfile | null => member?.profile ?? null;

export async function joinCircle(profile: CircleProfile, known: { passage: string; daysAgo: number }[]): Promise<CircleResult<void>> {
  if (member) return { ok: true, value: undefined };
  const res = await request<{ token: string }>('POST', '/join', null, { ...profile, known });
  if (!res.ok) return res;
  await keep({ token: res.value.token, profile, waiting: [] });
  return { ok: true, value: undefined };
}

/** Keeps finished recalls and sends them. Does nothing before joining. */
export async function sendToCircle(events: readonly CircleEvent[]): Promise<void> {
  if (!member) return;
  if (events.length > 0) await keep(keepEvents(member, events, Date.now()));
  await flushCircle();
}

/** Sends what is waiting, oldest first; what fails stays for the next time. */
export function flushCircle(): Promise<void> {
  sending ??= sendWaiting().finally(() => {
    sending = null;
  });
  return sending;
}

async function sendWaiting(): Promise<void> {
  while (member && member.waiting.length > 0) {
    const { token } = member;
    const batch = member.waiting.slice(0, EVENTS_PER_REQUEST);
    const res = await request<void>('POST', '/events', token, { sentAt: Date.now(), events: batch });
    if (member?.token !== token) return; // left meanwhile
    if (!res.ok && res.problem === 'gone') return keep(null);
    // `invalid`: the server will never take them; keeping them would block the next ones.
    if (!res.ok && res.problem !== 'invalid') return;
    await keep(dropEvents(member, batch));
  }
}

async function read<T>(path: string): Promise<CircleResult<T>> {
  if (!member) return { ok: false, problem: 'gone' };
  await flushCircle();
  if (!member) return { ok: false, problem: 'gone' };
  const { token } = member;
  const res = await request<T>('GET', path, token);
  if (!res.ok && res.problem === 'gone' && member?.token === token) await keep(null);
  return res;
}

export async function fetchMyCircle(): Promise<CircleResult<MyCircle>> {
  const res = await read<MyCircle>('/mine');
  if (res.ok && member) {
    // The server may have given another adjective, when the name was taken in the circle.
    const { noun, adjective, emblem } = res.value.me;
    const was = member.profile;
    if (was.noun !== noun || was.adjective !== adjective || was.emblem !== emblem) await keep({ ...member, profile: { noun, adjective, emblem } });
    rememberCircle({ mine: { data: res.value, at: Date.now() } });
  }
  return res;
}

export async function fetchEveryone(): Promise<CircleResult<Everyone>> {
  const res = await read<Everyone>('/all');
  if (res.ok) rememberCircle({ everyone: { data: res.value, at: Date.now() } });
  return res;
}

export async function changeCircleProfile(profile: CircleProfile): Promise<CircleResult<void>> {
  if (!member) return { ok: false, problem: 'gone' };
  const { token } = member;
  const res = await request<void>('PATCH', '/me', token, profile);
  if (member?.token !== token) return res;
  if (res.ok) await keep({ ...member, profile });
  else if (res.problem === 'gone') await keep(null);
  return res;
}

/** Leaves and erases everything on the server. Without an answer, nothing is said to be done. */
export async function leaveCircle(): Promise<CircleResult<void>> {
  if (!member) return { ok: true, value: undefined };
  const res = await request<void>('DELETE', '/me', member.token);
  if (!res.ok && res.problem !== 'gone') return res;
  await keep(null);
  return { ok: true, value: undefined };
}
