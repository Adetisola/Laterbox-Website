"use client";

import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  setPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
} from "firebase/auth";

export interface FirebaseWebConfigStatus {
  configured: boolean;
  missingKeys: string[];
}

function resolveEffectiveAuthDomain(configuredDomain: string): string {
  if (typeof window !== "undefined") {
    const host = window.location.hostname?.trim().toLowerCase();
    if (host === "admin.laterbox.xyz" || host === "laterbox-control-centre.vercel.app") {
      return host;
    }
  }
  return configuredDomain;
}

function readFirebaseWebConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ?? "";
  const configuredAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ?? "";
  const authDomain = resolveEffectiveAuthDomain(configuredAuthDomain);
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ?? "";
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ?? "";

  const missingKeys: string[] = [];
  if (!apiKey) missingKeys.push("NEXT_PUBLIC_FIREBASE_API_KEY");
  if (!authDomain) missingKeys.push("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN");
  if (!projectId) missingKeys.push("NEXT_PUBLIC_FIREBASE_PROJECT_ID");

  return {
    config: {
      apiKey,
      authDomain,
      projectId,
      ...(appId ? { appId } : {}),
    },
    configured: missingKeys.length === 0,
    missingKeys,
  };
}

export function getFirebaseWebConfigStatus(): FirebaseWebConfigStatus {
  const { configured, missingKeys } = readFirebaseWebConfig();
  return { configured, missingKeys };
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

async function ensureAuth(): Promise<Auth> {
  const { config, configured, missingKeys } = readFirebaseWebConfig();
  if (!configured) {
    throw new Error(
      `Firebase Web SDK is not configured. Set: ${missingKeys.join(", ")}`
    );
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
    // Security: avoid indefinite localStorage token persistence for admin accounts
    await setPersistence(cachedAuth, browserSessionPersistence);
  }
  return cachedAuth;
}

export async function signInWithEmailPasswordForToken(
  email: string,
  password: string
): Promise<string> {
  const auth = await ensureAuth();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user.getIdToken(true);
}

export async function signInWithGoogleForToken(): Promise<string> {
  const auth = await ensureAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const credential = await signInWithPopup(auth, provider);
  return credential.user.getIdToken(true);
}

export async function signOutFirebaseClient(): Promise<void> {
  if (!cachedAuth) return;
  try {
    await firebaseSignOut(cachedAuth);
  } catch {
    // Ignore client cleanup error; BFF session cookie is cleared server-side
  }
}
