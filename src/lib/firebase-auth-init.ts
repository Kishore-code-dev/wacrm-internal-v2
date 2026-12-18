import type { FirebaseApp } from 'firebase/app';
import type {
  Auth,
  Dependencies,
  Persistence,
  PopupRedirectResolver,
} from 'firebase/auth';

export interface FirebaseAuthInitDeps {
  initializeAuth: (app: FirebaseApp, deps?: Dependencies) => Auth;
  getAuth: (app: FirebaseApp) => Auth;
  browserLocalPersistence: Persistence;
  browserSessionPersistence: Persistence;
  inMemoryPersistence: Persistence;
  browserPopupRedirectResolver: PopupRedirectResolver;
  isBrowser: boolean;
}

/**
 * Builds Firebase Auth dependencies that avoid IndexedDB persistence.
 *
 * Firebase Auth's default `getAuth(app)` enables `indexedDBLocalPersistence`,
 * which runs a cross-tab IndexedDB polling timer that throws `DB_TIMEOUT`
 * inside constrained/embedded iframe contexts. Using Web Storage with
 * in-memory fallback avoids IndexedDB polling while preserving popup sign-in.
 */
export function buildFirebaseAuthDependencies(
  deps: Pick<
    FirebaseAuthInitDeps,
    | 'browserLocalPersistence'
    | 'browserSessionPersistence'
    | 'inMemoryPersistence'
    | 'browserPopupRedirectResolver'
    | 'isBrowser'
  >,
): Dependencies {
  if (!deps.isBrowser) {
    return {
      persistence: deps.inMemoryPersistence,
    };
  }

  return {
    persistence: [
      deps.browserLocalPersistence,
      deps.browserSessionPersistence,
      deps.inMemoryPersistence,
    ],
    popupRedirectResolver: deps.browserPopupRedirectResolver,
  };
}

export function initFirebaseAuth(
  app: FirebaseApp,
  deps: FirebaseAuthInitDeps,
): Auth {
  try {
    return deps.initializeAuth(app, buildFirebaseAuthDependencies(deps));
  } catch {
    return deps.getAuth(app);
  }
}
