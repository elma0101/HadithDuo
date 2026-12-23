/**
 * Address of the API. Empty on the web (same-origin, relative URLs); set to the hosted
 * API for mobile builds through `VITE_API_BASE_URL` (Capacitor pages live on
 * capacitor://localhost or https://localhost, where relative /api URLs reach nothing).
 */
export function joinApiUrl(base: string | undefined, path: string): string {
  const trimmed = (base ?? '').trim().replace(/\/+$/, '');
  return `${trimmed}${path.startsWith('/') ? path : `/${path}`}`;
}

export function apiUrl(path: string): string {
  return joinApiUrl(import.meta.env?.VITE_API_BASE_URL as string | undefined, path);
}
