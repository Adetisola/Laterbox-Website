"use client";

import React, { useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LaterboxBrandMark } from "@/components/control-centre/ui/LaterboxBrandMark";
import { AlertBanner, FormField, inputClassName } from "@/components/control-centre/ui/AdminPrimitives";
import {
  ADMIN_AUTH_FENCE_HEADER,
  isFirebaseNetworkAuthError,
  isPlainJsonRecord,
} from "@/lib/control-centre/bff-helpers";
import { normalizeAdminApiError, normalizeThrownError } from "@/lib/control-centre/error-normalization";
import {
  getFirebaseWebConfigStatus,
  signInWithGoogleForToken,
} from "@/lib/control-centre/firebase-client";
import {
  SIGN_IN_REQUEST_TIMEOUT_MS,
  SessionAuthCoordinationUnavailableError,
  advanceAuthFenceFloor,
  linkAbortSignals,
  notifyCrossTabSessionChanged,
  readJsonWithAbortSignal,
  runSignInWithSessionBarrier,
} from "@/lib/control-centre/session-barrier";

function formatSignInError(err: unknown, fallback: string): string {
  if (err instanceof SessionAuthCoordinationUnavailableError) {
    return err.message;
  }
  if (
    err &&
    typeof err === "object" &&
    "name" in err &&
    (err.name === "TimeoutError" || err.name === "AbortError")
  ) {
    return err.name === "TimeoutError"
      ? "Sign-in request timed out. Please try again."
      : "Sign-in request timed out or was interrupted. Please try again.";
  }
  return normalizeThrownError(err, fallback).message;
}

function handleStaleAuthFenceResponse(res: Response, data: unknown): void {
  if (res.status === 409 && isPlainJsonRecord(data) && data.code === "stale_auth_fence") {
    const currentVersion = data.currentVersion;
    if (
      typeof currentVersion === "number" &&
      Number.isSafeInteger(currentVersion) &&
      currentVersion > 0
    ) {
      advanceAuthFenceFloor(currentVersion);
    }
  }
}

function extractSessionVersion(data: unknown, fallback: number): number {
  if (
    isPlainJsonRecord(data) &&
    typeof data.sessionVersion === "number" &&
    Number.isSafeInteger(data.sessionVersion) &&
    data.sessionVersion > 0
  ) {
    return data.sessionVersion;
  }
  return fallback;
}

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
  const [error, setError] = useState<string | null>(null);
  const firebaseStatus = getFirebaseWebConfigStatus();

  async function exchangeTokenForSession(idToken: string) {
    const { res, data, authFence } = await runSignInWithSessionBarrier(async (leaseSignal, authFence) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort(
          new DOMException("Sign-in request timed out. Please try again.", "TimeoutError")
        );
      }, SIGN_IN_REQUEST_TIMEOUT_MS);
      const { signal, cleanup } = linkAbortSignals([controller.signal, leaseSignal]);
      try {
        if (signal.aborted) {
          throw (
            signal.reason ??
            new DOMException("Sign-in request was interrupted. Please try again.", "AbortError")
          );
        }
        const response = await fetch("/api/auth/session", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            [ADMIN_AUTH_FENCE_HEADER]: String(authFence),
          },
          body: JSON.stringify({ idToken, expiresHours: 8 }),
          signal,
        });
        const payload = await readJsonWithAbortSignal(response, signal);
        return { res: response, data: payload, authFence };
      } finally {
        cleanup();
        clearTimeout(timeoutId);
      }
    });
    if (!res.ok) {
      handleStaleAuthFenceResponse(res, data);
      const normalized = normalizeAdminApiError(
        res.status,
        data,
        "Your account is not authorized for Control Centre access."
      );
      throw new Error(normalized.message);
    }
    notifyCrossTabSessionChanged("signed_in", extractSessionVersion(data, authFence));
    await onAuthenticated();
  }

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { res, data, authFence } = await runSignInWithSessionBarrier(async (leaseSignal, authFence) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
          controller.abort(
            new DOMException("Sign-in request timed out. Please try again.", "TimeoutError")
          );
        }, SIGN_IN_REQUEST_TIMEOUT_MS);
        const { signal, cleanup } = linkAbortSignals([controller.signal, leaseSignal]);
        try {
          if (signal.aborted) {
            throw (
              signal.reason ??
              new DOMException("Sign-in request was interrupted. Please try again.", "AbortError")
            );
          }
          const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              [ADMIN_AUTH_FENCE_HEADER]: String(authFence),
            },
            body: JSON.stringify({
              email: email.trim(),
              password,
              expiresHours: 8,
            }),
            signal,
          });
          const payload = await readJsonWithAbortSignal(response, signal);
          return { res: response, data: payload, authFence };
        } finally {
          cleanup();
          clearTimeout(timeoutId);
        }
      });
      if (!res.ok) {
        handleStaleAuthFenceResponse(res, data);
        const normalized = normalizeAdminApiError(
          res.status,
          data,
          "Sign-in failed."
        );
        throw new Error(normalized.message);
      }
      notifyCrossTabSessionChanged("signed_in", extractSessionVersion(data, authFence));
      await onAuthenticated();
    } catch (err) {
      setError(formatSignInError(err, "Sign-in failed."));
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
      if (isFirebaseNetworkAuthError(err)) {
        setError(
          "Google Sign-In could not reach the Firebase auth service from your browser. Sign in with Email & Password above instead."
        );
      } else {
        setError(formatSignInError(err, "Google Sign-In failed."));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-primary)]">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--surface-primary)]">
        <LaterboxBrandMark />
        <ThemeToggle />
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-primary)] p-6 sm:p-8 shadow-sm">
          <div className="mb-6">
            <p className="text-[11px] font-mono-meta uppercase tracking-wider text-[var(--accent-primary)]">
              Restricted Control Plane
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight mt-1.5 text-[var(--text-primary)]">
              Sign in to Control Centre
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Authenticate with an authorized Firebase administrator account to manage remote configuration, feature flags, and release policies.
            </p>
          </div>

          {!firebaseStatus.configured && (
            <div className="mb-5">
              <AlertBanner
                tone="warning"
                title="Firebase Web SDK configuration required"
                message={`Missing environment variables: ${firebaseStatus.missingKeys.join(", ")}`}
              />
            </div>
          )}

          {(error || externalError) && (
            <div className="mb-5">
              <AlertBanner tone="danger" message={error || externalError || "Authentication failed."} />
            </div>
          )}

          <form onSubmit={handleEmailSignIn} className="space-y-4">
            <FormField label="Administrator Email" htmlFor="cc-email" required>
              <input
                id="cc-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting || !firebaseStatus.configured}
                placeholder="admin@example.com"
                className={inputClassName(false)}
              />
            </FormField>

            <FormField label="Password" htmlFor="cc-password" required>
              <input
                id="cc-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting || !firebaseStatus.configured}
                placeholder="••••••••••••"
                className={inputClassName(false)}
              />
            </FormField>

            <button
              type="submit"
              disabled={submitting || !firebaseStatus.configured}
              className="w-full rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)] py-2.5 px-4 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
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
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-secondary)] text-[var(--text-primary)] py-2.5 px-4 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            Continue with Google
          </button>

          <p className="mt-6 text-[11px] text-[var(--text-tertiary)] leading-relaxed">
            Protected by server-verified Firebase Admin custom claims and an HttpOnly session cookie.
          </p>
        </div>
      </div>
    </div>
  );
}
