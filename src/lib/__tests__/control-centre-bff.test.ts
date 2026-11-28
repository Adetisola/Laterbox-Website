import assert from "node:assert/strict";
import test from "node:test";
import {
  ADMIN_SESSION_COOKIE_NAME,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  extractSessionCookie,
  isFirebaseNetworkAuthError,
  isSameOriginMutationAllowed,
  mapFirebaseSignInRestError,
  resolveAllowedAdminProxyPath,
} from "../control-centre/bff-helpers.ts";

test("resolveAllowedAdminProxyPath allows valid admin paths and blocks traversal/unknown routes", () => {
  assert.equal(resolveAllowedAdminProxyPath(["overview"]), "overview");
  assert.equal(resolveAllowedAdminProxyPath(["ei", "overview"]), "ei/overview");
  assert.equal(resolveAllowedAdminProxyPath(["releases"]), "releases");
  assert.equal(resolveAllowedAdminProxyPath(["draft", "validate"]), "draft/validate");
  assert.equal(resolveAllowedAdminProxyPath(["revisions", "42"]), "revisions/42");

  assert.equal(resolveAllowedAdminProxyPath(undefined), null);
  assert.equal(resolveAllowedAdminProxyPath([]), null);
  assert.equal(resolveAllowedAdminProxyPath(["..", "published"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["revisions", "abc"]), null);
  assert.equal(resolveAllowedAdminProxyPath(["unknown"]), null);
});

test("isSameOriginMutationAllowed enforces same host/origin for mutating requests", () => {
  assert.equal(
    isSameOriginMutationAllowed({
      origin: "https://laterbox-control-centre.vercel.app",
      host: "laterbox-control-centre.vercel.app",
    }),
    true
  );
  assert.equal(
    isSameOriginMutationAllowed({
      origin: "https://evil.example.com",
      host: "laterbox-control-centre.vercel.app",
    }),
    false
  );
  assert.equal(
    isSameOriginMutationAllowed({
      referer: "https://laterbox-control-centre.vercel.app/settings",
      host: "laterbox-control-centre.vercel.app",
    }),
    true
  );
  assert.equal(isSameOriginMutationAllowed({ host: "laterbox-control-centre.vercel.app" }), false);
});

test("session cookie formatting and extraction sets HttpOnly, SameSite=Lax, and Secure when HTTPS", () => {
  const cookie = buildSessionCookieHeader("abc+123==", 3600, true);
  assert.ok(cookie.includes(`${ADMIN_SESSION_COOKIE_NAME}=abc%2B123%3D%3D`));
  assert.ok(cookie.includes("HttpOnly"));
  assert.ok(cookie.includes("SameSite=Lax"));
  assert.ok(cookie.includes("Secure"));

  const cleared = buildClearSessionCookieHeader(true);
  assert.ok(cleared.includes("Max-Age=0"));

  assert.equal(
    extractSessionCookie(`other=1; ${ADMIN_SESSION_COOKIE_NAME}=abc%2B123%3D%3D; theme=dark`),
    "abc+123=="
  );
  assert.equal(extractSessionCookie("theme=dark"), null);
});

test("mapFirebaseSignInRestError and isFirebaseNetworkAuthError handle REST and network failures cleanly", () => {
  assert.deepEqual(mapFirebaseSignInRestError("INVALID_LOGIN_CREDENTIALS"), {
    status: 401,
    message: "Invalid email address or password.",
  });
  assert.deepEqual(mapFirebaseSignInRestError("TOO_MANY_ATTEMPTS_TRY_LATER : Access to this account"), {
    status: 429,
    message: "Too many sign-in attempts. Please wait a few minutes and try again.",
  });
  assert.equal(isFirebaseNetworkAuthError(new Error("Firebase: Error (auth/network-request-failed).")), true);
  assert.equal(isFirebaseNetworkAuthError(new Error("Invalid email")), false);
});
