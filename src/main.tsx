import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { CrashBoundary } from './crash/CrashBoundary';
import { watchForErrors } from './crash/crashLog';
import { initFirebaseAnalytics } from './lib/firebase';
import { initAnalytics } from './lib/analytics';

watchForErrors();

// Initialize analytics outside the React tree — runs once, no re-renders
initFirebaseAnalytics().then(analyticsInstance => {
  if (analyticsInstance) {
    initAnalytics(analyticsInstance);
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary>
      <App />
    </CrashBoundary>
  </StrictMode>,
);
