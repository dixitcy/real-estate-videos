// lib/firebase.js
import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore, enableIndexedDbPersistence } from "firebase/firestore";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";

let app, db, auth;

export function initFirebase() {
  // Avoid re-initializing during HMR
  if (!getApps().length) {
    app = initializeApp({
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
      // measurementId is optional; only for GA
    });
  } else {
    app = getApp();
  }

  db = getFirestore(app);
  auth = getAuth(app);

  // Only do browser-specific stuff client-side
  if (typeof window !== "undefined") {
    const path = window.location?.pathname || "/";
    const isLanding = path === "/";

    if (!isLanding) {
      enableIndexedDbPersistence(db).catch(() => {});
      // anonymous auth is fine for this app (but don't do it on the marketing landing page)
      signInAnonymously(auth).catch(() => {});
    }
  }
}

export { db };

// Promise that resolves when we have a user (anon or otherwise)
export function authReady() {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(getAuth(), (user) => {
      if (user) {
        unsub();
        resolve(user);
      }
    });
  });
}

export async function userId() {
  const u = await authReady();
  return u.uid;
}


// Ensure initialization on module import for consumers that only import { auth }
try { initFirebase(); } catch {}

export { auth };