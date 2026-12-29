import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { MotionConfig } from 'framer-motion';
import { ThemeProvider } from 'contexts/theme/ThemeContext';
import { router } from 'router/router';
import ErrorBoundary from './ErrorBoundary';
import StagingBadge from 'views/components/StagingBadge';
import { initAnalytics } from 'utils/analytics';
import useSWUpdate from 'hooks/useSWUpdate';
import { skipAnimationsWithoutWebAnimations } from 'utils/motionSupport';

skipAnimationsWithoutWebAnimations();

export default function App() {
  useSWUpdate();

  // Umami runs cookieless and stores no personal data, so it loads on every visit with no
  // consent wall; the footer says so and the privacy policy spells it out.
  useEffect(() => {
    initAnalytics();
  }, []);

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <RouterProvider router={router} />
          <StagingBadge />
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
