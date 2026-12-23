import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { CrashBoundary } from './crash/CrashBoundary';
import { watchForErrors } from './crash/crashLog';
import { followAnswer } from './consent/consent';
import { setAnalyticsAnswer } from './lib/analytics';
import { watchForInstall } from './pwa/install';
import { startServiceWorker } from './pwa/updates';

watchForErrors();
watchForInstall();
startServiceWorker();

// Visits are counted only after a yes; see src/consent/.
followAnswer(answer => { void setAnalyticsAnswer(answer); });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary>
      <App />
    </CrashBoundary>
  </StrictMode>,
);
