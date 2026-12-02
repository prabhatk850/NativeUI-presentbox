import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

// FIREBASE_* from .env, inlined at build time by babel.config.js (Metro) and vite.config.mjs (web).
// The Firebase web config is public by design; access is guarded by Firebase rules and authorized domains.
const app = initializeApp({
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.FIREBASE_PROJECT_ID,
  appId: process.env.FIREBASE_APP_ID,
});

// ponytail: on native this keeps the session in memory, so the user signs in again after an app restart;
// install @react-native-async-storage/async-storage and use initializeAuth + getReactNativePersistence to keep it.
export const auth = getAuth(app);
