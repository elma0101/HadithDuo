import {createRoot} from 'react-dom/client';
import Root from './Root.tsx';
import {loadStartupState} from './appStorage';
import {parseReviewRoute} from './review/reviewRoute';
import './fonts';
import './index.css';

// Dev server: a hadith JSON file changed (vite.config.ts › hadith-content-changes). The
// learner app reloads to pick it up; the review screen keeps its state (it reads the API).
import.meta.hot?.on('hadithduo:content-changed', () => {
  if (!parseReviewRoute(window.location.hash)) window.location.reload();
});

// Progress is loaded before the first render (no empty-progress flash): a short
// navy loading screen first, then the app.
const root = createRoot(document.getElementById('root')!);
root.render(<div className="min-h-[100dvh] bg-[#14172b]" aria-busy="true" />);
loadStartupState()
  .then((startup) => root.render(<Root startup={startup} />))
  .catch(() => root.render(<Root />));
