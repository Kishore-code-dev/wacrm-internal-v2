import test from 'node:test';
import assert from 'node:assert/strict';
import type { FirebaseApp } from 'firebase/app';
import type {
  Auth,
  Dependencies,
  Persistence,
  PopupRedirectResolver,
} from 'firebase/auth';
import {
  buildFirebaseAuthDependencies,
  initFirebaseAuth,
} from './firebase-auth-init';

const mockLocal = { type: 'LOCAL' } as unknown as Persistence;
const mockSession = { type: 'SESSION' } as unknown as Persistence;
const mockMemory = { type: 'NONE' } as unknown as Persistence;
const mockResolver = { _type: 'popup' } as unknown as PopupRedirectResolver;
const mockApp = { name: '[DEFAULT]' } as unknown as FirebaseApp;

test('buildFirebaseAuthDependencies uses Web Storage + memory fallback in browser without IndexedDB', () => {
  const deps = buildFirebaseAuthDependencies({
    browserLocalPersistence: mockLocal,
    browserSessionPersistence: mockSession,
    inMemoryPersistence: mockMemory,
    browserPopupRedirectResolver: mockResolver,
    isBrowser: true,
  });

  assert.deepEqual(deps.persistence, [mockLocal, mockSession, mockMemory]);
  assert.equal(deps.popupRedirectResolver, mockResolver);
});

test('buildFirebaseAuthDependencies uses in-memory persistence and omits popup resolver during SSR', () => {
  const deps = buildFirebaseAuthDependencies({
    browserLocalPersistence: mockLocal,
    browserSessionPersistence: mockSession,
    inMemoryPersistence: mockMemory,
    browserPopupRedirectResolver: mockResolver,
    isBrowser: false,
  });

  assert.equal(deps.persistence, mockMemory);
  assert.equal(deps.popupRedirectResolver, undefined);
});

test('initFirebaseAuth returns initialized Auth instance when initializeAuth succeeds', () => {
  const expectedAuth = { name: 'initialized-auth' } as unknown as Auth;
  let capturedDeps: Dependencies | undefined;

  const auth = initFirebaseAuth(mockApp, {
    initializeAuth: (_app, deps) => {
      capturedDeps = deps;
      return expectedAuth;
    },
    getAuth: () => {
      throw new Error('getAuth should not be called');
    },
    browserLocalPersistence: mockLocal,
    browserSessionPersistence: mockSession,
    inMemoryPersistence: mockMemory,
    browserPopupRedirectResolver: mockResolver,
    isBrowser: true,
  });

  assert.equal(auth, expectedAuth);
  assert.deepEqual(capturedDeps?.persistence, [mockLocal, mockSession, mockMemory]);
});

test('initFirebaseAuth falls back to getAuth when Auth is already initialized', () => {
  const fallbackAuth = { name: 'existing-auth' } as unknown as Auth;

  const auth = initFirebaseAuth(mockApp, {
    initializeAuth: () => {
      throw new Error('Firebase: Error (auth/already-initialized).');
    },
    getAuth: () => fallbackAuth,
    browserLocalPersistence: mockLocal,
    browserSessionPersistence: mockSession,
    inMemoryPersistence: mockMemory,
    browserPopupRedirectResolver: mockResolver,
    isBrowser: true,
  });

  assert.equal(auth, fallbackAuth);
});
