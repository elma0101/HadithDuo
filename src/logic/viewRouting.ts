export type AppView = 'hero' | 'stages' | 'settings' | 'reader';

export function parseAppViewFromHash(hash: string): AppView {
  const normalized = hash.trim().split('?')[0].toLowerCase();
  if (normalized === '#/stages' || normalized === '#stages') {
    return 'stages';
  }
  if (normalized === '#/settings' || normalized === '#settings') {
    return 'settings';
  }
  if (normalized === '#/reader' || normalized === '#reader' || normalized.startsWith('#/reader/')) {
    return 'reader';
  }
  return 'hero';
}

/** Hadith of the reader view: `#/reader/<id>`; plain `#/reader` opens Jibril (null here). */
export function parseReaderHadithId(hash: string): string | null {
  const match = /^#\/reader\/(nawawi-\d{1,2})$/i.exec(hash.trim().split('?')[0]);
  return match ? match[1].toLowerCase() : null;
}

export function getHashForView(view: AppView, readerHadithId?: string | null): string {
  if (view === 'reader' && readerHadithId) return `#/reader/${readerHadithId}`;
  switch (view) {
    case 'stages':
      return '#/stages';
    case 'settings':
      return '#/settings';
    case 'reader':
      return '#/reader';
    default:
      return '#/';
  }
}

export function parseInitialAppView(hash: string, pathname = '/'): AppView {
  if (hash && hash !== '#/' && hash !== '#') {
    return parseAppViewFromHash(hash);
  }
  const cleanPath = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (cleanPath === '/stages') return 'stages';
  if (cleanPath === '/settings') return 'settings';
  if (cleanPath === '/reader') return 'reader';
  return parseAppViewFromHash(hash);
}
