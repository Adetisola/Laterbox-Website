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
  readRequestTextWithByteLimit,
  resolveAllowedAdminProxyPath,
  resolveUpstreamAdminPath,
} from "../control-centre/bff-helpers.ts";

test("resolveAllowedAdminProxyPath allows valid admin paths and blocks traversal/unknown routes", () => {
  assert.equal(resolveAllowedAdminProxyPath(["overview"]), "overview");
  assert.equal(resolveAllowedAdminProxyPath(["ei", "overview"]), "ei/overview");
  assert.equal(resolveAllowedAdminProxyPath(["ei", "catalog", "status"]), "ei/catalog/status");
  assert.equal(resolveAllowedAdminProxyPath(["ei", "catalog", "sync"]), "ei/catalog/sync");
  assert.equal(resolveAllowedAdminProxyPath(["ei", "catalog", "migrate"]), "ei/catalog/migrate");
  assert.equal(resolveUpstreamAdminPath("ei/overview"), "/config/v1/admin/ei/overview");
  assert.equal(resolveUpstreamAdminPath("ei/catalog/status"), "/ei/v3/admin/catalog/status");
  assert.equal(resolveUpstreamAdminPath("ei/catalog/sync"), "/ei/v3/admin/catalog/sync");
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

test("notifications overview is proxied to the admin config route", () => {
  assert.equal(resolveAllowedAdminProxyPath(["notifications", "overview"]), "notifications/overview");
  assert.equal(
    resolveUpstreamAdminPath("notifications/overview"),
    "/config/v1/admin/notifications/overview"
  );
  assert.equal(resolveAllowedAdminProxyPath(["notifications", "events"]), null);
});

test("readRequestTextWithByteLimit accepts valid chunked UTF-8 bodies within limit", async () => {
  const encoder = new TextEncoder();
  const payload = JSON.stringify({ hello: "world", emoji: "🎬" });
  const bytes = encoder.encode(payload);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, 10));
      controller.enqueue(bytes.slice(10));
      controller.close();
    },
  });
  const req = new Request("https://admin.laterbox.xyz/api/admin/draft", {
    method: "POST",
    body: stream,
    // @ts-expect-error Node fetch requires duplex for streaming request bodies
    duplex: "half",
  });
  const result = await readRequestTextWithByteLimit(req, 512 * 1024);
  assert.deepEqual(result, { ok: true, text: payload });
});

test("readRequestTextWithByteLimit rejects oversized chunked stream and cancels early", async () => {
  let chunksPulled = 0;
  let wasCancelled = false;
  const chunk = new Uint8Array(256 * 1024).fill(0x61);
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      chunksPulled += 1;
      if (chunksPulled <= 10) {
        controller.enqueue(chunk);
      } else {
        controller.close();
      }
    },
    cancel() {
      wasCancelled = true;
    },
  });
  const req = new Request("https://admin.laterbox.xyz/api/admin/draft", {
    method: "POST",
    body: stream,
    // @ts-expect-error Node fetch requires duplex for streaming request bodies
    duplex: "half",
  });
  const result = await readRequestTextWithByteLimit(req, 512 * 1024);
  assert.deepEqual(result, { ok: false });
  assert.equal(wasCancelled, true);
  assert.ok(chunksPulled <= 4, `Expected early cancellation, pulled ${chunksPulled} chunks`);
});
