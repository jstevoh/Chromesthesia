import { initializeApp } from 'firebase/app';
import { initializeAnalytics, isSupported, logEvent, setAnalyticsCollectionEnabled, setConsent, setUserProperties } from 'firebase/analytics';
import type { Sender } from './analytics';

// Loaded only once visits may be counted (src/consent/), so nothing here runs before that.
const firebaseConfig = {
  apiKey: "AIzaSyCvYxc78C6c1UYG9R9CseWuTs8umgcE7sU",
  authDomain: "chromesthesia-app.firebaseapp.com",
  projectId: "chromesthesia-app",
  storageBucket: "chromesthesia-app.firebasestorage.app",
  messagingSenderId: "893760100292",
  appId: "1:893760100292:web:bf7dcd683e011768aaf691",
  measurementId: "G-VM9HTQRLCE",
};

export async function openAnalytics(): Promise<Sender | null> {
  if (!await isSupported()) return null;
  // Counting only: nothing for ads, and the address without what may follow it.
  setConsent({ analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  const analytics = initializeAnalytics(initializeApp(firebaseConfig), {
    config: { allow_google_signals: false, allow_ad_personalization_signals: false, page_location: location.origin + location.pathname },
  });
  return {
    event: (name, params) => logEvent(analytics, name, params),
    user: (properties) => setUserProperties(analytics, properties),
    collect: (on) => setAnalyticsCollectionEnabled(analytics, on),
  };
}
