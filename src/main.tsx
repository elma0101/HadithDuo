import {createRoot} from 'react-dom/client';
import Root from './Root.tsx';
import {parseReviewRoute} from './review/reviewRoute';
import './fonts';
import './index.css';

// Dev server: a hadith JSON file changed (vite.config.ts › hadith-content-changes). The
// learner app reloads to pick it up; the review screen keeps its state (it reads the API).
import.meta.hot?.on('hadithduo:content-changed', () => {
  if (!parseReviewRoute(window.location.hash)) window.location.reload();
});

createRoot(document.getElementById('root')!).render(<Root />);
