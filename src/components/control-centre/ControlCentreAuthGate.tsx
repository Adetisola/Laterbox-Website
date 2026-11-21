"use client";

import React, { useState } from "react";
import {
  getFirebaseWebConfigStatus,
  signInWithEmailPasswordForToken,
  signInWithGoogleForToken,
} from "@/lib/control-centre/firebase-client";

interface ControlCentreAuthGateProps {
  onAuthenticated: () => Promise<void> | void;
  externalError?: string | null;
}

export function ControlCentreAuthGate({
  onAuthenticated,
  externalError,
}: ControlCentreAuthGateProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(externalError ?? null);
  const firebaseStatus = getFirebaseWebConfigStatus();

  async function exchangeTokenForSession(idToken: string) {
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken, expiresHours: 8 }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        data.detail || "Your account is not authorized for Control Centre access."
      );
    }
    await onAuthenticated();
  }

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const idToken = await signInWithEmailPasswordForToken(email, password);
      await exchangeTokenForSession(idToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setSubmitting(true);
    try {
      const idToken = await signInWithGoogleForToken();
      await exchangeTokenForSession(idToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-6 py-12 bg-[var(--bg-primary)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-8 shadow-sm">
        <div className="mb-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-1 text-xs font-mono-meta text-[var(--text-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)]" />
            RESTRICTED ADMIN PLANE
          </div>
          <h1 className="font-editorial text-3xl font-medium tracking-tight mt-4 text-[var(--text-primary)]">
            Laterbox Control Centre
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            Sign in with an authorized Firebase administrator account (`admin: true` claim) to manage remote configuration and releases.
          </p>
        </div>

        {!firebaseStatus.configured && (
          <div className="mb-5 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--accent-container)] p-4 text-xs text-[var(--text-primary)]">
            <p className="font-semibold">Firebase Web SDK configuration required</p>
            <p className="mt-1 text-[var(--text-secondary)]">
              Add the missing environment variables on this Vercel project before signing in:
            </p>
            <ul className="mt-2 list-disc list-inside font-mono-meta text-[11px] space-y-0.5">
              {firebaseStatus.missingKeys.map((k) => (
                <li key={k}>{k}</li>
              ))}
            </ul>
          </div>
        )}

        {(error || externalError) && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-3.5 text-xs text-[var(--status-danger)]"
          >
            {error || externalError}
          </div>
        )}

        <form onSubmit={handleEmailSignIn} className="space-y-4">
          <div>
            <label
              htmlFor="cc-email"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
            >
              Administrator Email
            </label>
            <input
              id="cc-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting || !firebaseStatus.configured}
              placeholder="admin@example.com"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="cc-password"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
            >
              Password
            </label>
            <input
              id="cc-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting || !firebaseStatus.configured}
              placeholder="••••••••••••"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !firebaseStatus.configured}
            className="w-full rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)] py-2.5 px-4 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? "Verifying administrator claim…" : "Sign in with Email"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[var(--border-subtle)]" />
          <span className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--text-tertiary)]">
            or
          </span>
          <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={submitting || !firebaseStatus.configured}
          className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] py-2.5 px-4 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
        >
          Continue with Google
        </button>

        <p className="mt-6 text-[11px] text-[var(--text-tertiary)] leading-relaxed">
          Protected by Vercel SSO, server-verified Firebase Admin custom claims, and an `HttpOnly` session cookie. Ordinary app accounts without admin privileges are rejected server-side.
        </p>
      </div>
    </div>
  );
}
