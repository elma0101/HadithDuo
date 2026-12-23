import {lazy, Suspense, useEffect, useState} from 'react';
import App from './App.tsx';
import {parseReviewRoute} from './review/reviewRoute';
import type {StartupState} from './appStorage';

// Dev-only content review screen (#/review). `import.meta.env.DEV` is false in production
// builds, so this branch and the lazy chunk are removed (checked by check-bundle-drafts).
const ReviewApp = import.meta.env.DEV ? lazy(() => import('./review/ReviewApp')) : null;

interface RootProps {
  startup?: StartupState;
}

export default function Root({ startup }: RootProps = {}) {
  const [isReview, setIsReview] = useState(() => Boolean(ReviewApp && parseReviewRoute(window.location.hash)));
  useEffect(() => {
    if (!ReviewApp) return;
    const onHash = () => setIsReview(Boolean(parseReviewRoute(window.location.hash)));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  if (ReviewApp && isReview) {
    return (
      <Suspense fallback={null}>
        <ReviewApp />
      </Suspense>
    );
  }
  return <App initialProgress={startup?.progress} saver={startup?.saver} startup={startup} />;
}
