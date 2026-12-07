"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "@firebase/app";
import {
  getToken as getAppCheckToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "@firebase/app-check";
import {
  getAuth,
  signInAnonymously,
  signOut,
  type Auth,
} from "@firebase/auth";

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedAppCheck: AppCheck | null = null;
let appCheckInitialized = false;
let inFlightSignIn: Promise<string | null> | null = null;

export interface PublicFirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  recaptchaEnterpriseSiteKey?: string;
}

export function getPublicFirebaseWebConfig(): PublicFirebaseWebConfig | null {
  const apiKey = (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "").trim();
  if (!apiKey) return null;

  const projectId = (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "gen-lang-client-0860665988"
  ).trim();
  const authDomain = (
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
    `${projectId}.firebaseapp.com`
  ).trim();
  const storageBucket =
    (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "").trim() || undefined;
  const messagingSenderId =
    (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "").trim() ||
    undefined;
  const appId =
    (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "").trim() || undefined;
  const recaptchaEnterpriseSiteKey =
    (
      process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_RECAPTCHA_SITE_KEY || ""
    ).trim() || undefined;

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    recaptchaEnterpriseSiteKey,
  };
}

export function isFirebaseWebConfigured(): boolean {
  return getPublicFirebaseWebConfig() !== null;
}

function getSingletonFirebaseAuth(): Auth | null {
  if (typeof window === "undefined") return null;
  const cfg = getPublicFirebaseWebConfig();
  if (!cfg) return null;

  if (!cachedApp) {
    cachedApp =
      getApps().length > 0
        ? getApp()
        : initializeApp({
            apiKey: cfg.apiKey,
            authDomain: cfg.authDomain,
            projectId: cfg.projectId,
            storageBucket: cfg.storageBucket,
            messagingSenderId: cfg.messagingSenderId,
            appId: cfg.appId,
          });
  }

  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }

  if (!appCheckInitialized) {
    appCheckInitialized = true;
    if (cfg.recaptchaEnterpriseSiteKey && cfg.appId) {
      try {
        cachedAppCheck = initializeAppCheck(cachedApp, {
          provider: new ReCaptchaEnterpriseProvider(
            cfg.recaptchaEnterpriseSiteKey
          ),
          isTokenAutoRefreshEnabled: true,
        });
      } catch {
        cachedAppCheck = null;
      }
    }
  }

  return cachedAuth;
}

export async function getOptionalWebAppCheckToken(): Promise<string | null> {
  getSingletonFirebaseAuth();
  if (!cachedAppCheck) return null;
  try {
    const res = await getAppCheckToken(cachedAppCheck, false);
    return res.token?.trim() || null;
  } catch {
    return null;
  }
}

export async function ensureAnonymousGuestToken(
  forceRefresh = false
): Promise<string | null> {
  const auth = getSingletonFirebaseAuth();
  if (!auth) return null;

  if (!forceRefresh && inFlightSignIn) {
    return inFlightSignIn;
  }

  const run = async (): Promise<string | null> => {
    try {
      await auth.authStateReady();
      let user = auth.currentUser;
      if (!user) {
        const cred = await signInAnonymously(auth);
        user = cred.user;
      }
      try {
        return await user.getIdToken(forceRefresh);
      } catch {
        // Recover from revoked or invalidated anonymous user session
        await signOut(auth).catch(() => {});
        const fresh = await signInAnonymously(auth);
        return await fresh.user.getIdToken(true);
      }
    } catch {
      return null;
    } finally {
      inFlightSignIn = null;
    }
  };

  inFlightSignIn = run();
  return inFlightSignIn;
}

export async function resetAnonymousSessionAndRefreshToken(): Promise<
  string | null
> {
  const auth = getSingletonFirebaseAuth();
  if (!auth) return null;
  try {
    await signOut(auth).catch(() => {});
    const fresh = await signInAnonymously(auth);
    return await fresh.user.getIdToken(true);
  } catch {
    return null;
  }
}
