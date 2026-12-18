import { getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { initFirebaseAuth } from './firebase-auth-init';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const auth = initFirebaseAuth(app, {
  initializeAuth,
  getAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  isBrowser: typeof window !== 'undefined',
});
export const googleAuthProvider = new GoogleAuthProvider();
