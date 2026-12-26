/**
 * Hash routes of the app shell (mobile UI §2).
 * - Tabs: `#/stages` (المسار, also `#/` and anything unknown), `#/hadiths`, `#/circle`, `#/progress`.
 * - Pages over the tabs: `#/settings`, `#/reader` and `#/reader/<id>`.
 * Old links keep working: `#/hero` and `#/` open the path.
 */
export type TabView = 'stages' | 'hadiths' | 'circle' | 'progress';
export type AppView = TabView | 'settings' | 'reader';

export const TAB_VIEWS: readonly TabView[] = ['stages', 'hadiths', 'circle', 'progress'];

export function isTabView(view: AppView): view is TabView {
  return (TAB_VIEWS as readonly string[]).includes(view);
}

const ROUTES: Record<string, AppView> = {
  stages: 'stages',
  hadiths: 'hadiths',
  circle: 'circle',
  progress: 'progress',
  settings: 'settings',
  reader: 'reader',
};

export function parseAppViewFromHash(hash: string): AppView {
  const normalized = hash.trim().split('?')[0].toLowerCase().replace(/^#\/?/, '');
  if (normalized.startsWith('reader/')) return 'reader';
  return ROUTES[normalized] ?? 'stages';
}

/** Hadith of the reader view: `#/reader/<id>`; plain `#/reader` opens Jibril (null here). */
export function parseReaderHadithId(hash: string): string | null {
  const match = /^#\/reader\/(nawawi-\d{1,2})$/i.exec(hash.trim().split('?')[0]);
  return match ? match[1].toLowerCase() : null;
}

export function getHashForView(view: AppView, readerHadithId?: string | null): string {
  if (view === 'reader' && readerHadithId) return `#/reader/${readerHadithId}`;
  return `#/${view}`;
}

export function parseInitialAppView(hash: string, pathname = '/'): AppView {
  if (hash && hash !== '#/' && hash !== '#') {
    return parseAppViewFromHash(hash);
  }
  const cleanPath = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  return ROUTES[cleanPath.slice(1)] ?? 'stages';
}
