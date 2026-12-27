import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import test from "node:test";
import {
  authenticateWebGuestRequest,
  buildUpstreamGuestHeaders,
  enforceGuestRateLimit,
  extractClientIp,
  GuestAuthError,
  resetGuestAuthRateLimitsForTesting,
  verifyFirebaseAnonymousIdToken,
} from "../web-guest-auth.ts";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const TEST_PROJECT = "gen-lang-client-0860665988";
const TEST_KID = "test-key-1";

function signTestJwt(
  payloadOverrides?: Record<string, unknown>,
  headerOverrides?: Record<string, unknown>
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = {
    alg: "RS256",
    typ: "JWT",
    kid: TEST_KID,
    ...headerOverrides,
  };
  const payload = {
    iss: `https://securetoken.google.com/${TEST_PROJECT}`,
    aud: TEST_PROJECT,
    auth_time: nowSec - 10,
    user_id: "anon-uid-123",
    sub: "anon-uid-123",
    iat: nowSec - 10,
    exp: nowSec + 3600,
    firebase: {
      identities: {},
      sign_in_provider: "anonymous",
    },
    ...payloadOverrides,
  };

  const hB64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const pB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signer = createSign("RSA-SHA256");
  signer.update(`${hB64}.${pB64}`);
  signer.end();
  const sig = signer.sign(privateKey).toString("base64url");
  return `${hB64}.${pB64}.${sig}`;
}

const testKeyResolver = async (kid: string) =>
  kid === TEST_KID ? publicKey : null;

test("verifyFirebaseAnonymousIdToken accepts valid anonymous Firebase RS256 tokens", async () => {
  const token = signTestJwt();
  const verified = await verifyFirebaseAnonymousIdToken(token, {
    projectId: TEST_PROJECT,
    keyResolver: testKeyResolver,
  });
  assert.equal(verified.uid, "anon-uid-123");
});

test("verifyFirebaseAnonymousIdToken rejects expired, tampered, wrong-project, and non-anonymous tokens", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const expired = signTestJwt({ exp: nowSec - 120, iat: nowSec - 3720 });
  await assert.rejects(
    () =>
      verifyFirebaseAnonymousIdToken(expired, {
        projectId: TEST_PROJECT,
        keyResolver: testKeyResolver,
      }),
    (err: unknown) =>
      err instanceof GuestAuthError && err.code === "guest_token_expired"
  );

  const valid = signTestJwt();
  const tampered = `${valid.slice(0, -4)}AAAA`;
  await assert.rejects(
    () =>
      verifyFirebaseAnonymousIdToken(tampered, {
        projectId: TEST_PROJECT,
        keyResolver: testKeyResolver,
      }),
    (err: unknown) =>
      err instanceof GuestAuthError && err.code === "guest_token_bad_signature"
  );

  const wrongProj = signTestJwt({
    aud: "other-proj",
    iss: "https://securetoken.google.com/other-proj",
  });
  await assert.rejects(
    () =>
      verifyFirebaseAnonymousIdToken(wrongProj, {
        projectId: TEST_PROJECT,
        keyResolver: testKeyResolver,
      }),
    (err: unknown) =>
      err instanceof GuestAuthError && err.code === "guest_token_wrong_project"
  );

  const nonAnon = signTestJwt({
    firebase: { sign_in_provider: "google.com" },
  });
  await assert.rejects(
    () =>
      verifyFirebaseAnonymousIdToken(nonAnon, {
        projectId: TEST_PROJECT,
        keyResolver: testKeyResolver,
      }),
    (err: unknown) =>
      err instanceof GuestAuthError && err.code === "guest_provider_invalid"
  );
});

test("authenticateWebGuestRequest enforces X-Laterbox-Client: web, rejects spoofed Android version headers, and forwards guest headers", async () => {
  resetGuestAuthRateLimitsForTesting();
  const token = signTestJwt();

  // Reject spoofed X-Laterbox-Version-Code
  await assert.rejects(
    () =>
      authenticateWebGuestRequest(
        new Headers({
          "X-Laterbox-Client": "web",
          "X-Laterbox-Version-Code": "999999",
          "X-Firebase-Auth": token,
        }),
        "catalogue",
        {
          projectId: TEST_PROJECT,
          keyResolver: testKeyResolver,
          requireTokenWhenConfigured: true,
        }
      ),
    (err: unknown) =>
      err instanceof GuestAuthError &&
      err.status === 400 &&
      err.code === "forbidden_android_version_header"
  );

  // Reject missing or non-web client header
  await assert.rejects(
    () =>
      authenticateWebGuestRequest(
        new Headers({
          "X-Laterbox-Client": "android",
          "X-Firebase-Auth": token,
        }),
        "catalogue",
        {
          projectId: TEST_PROJECT,
          keyResolver: testKeyResolver,
          requireTokenWhenConfigured: true,
        }
      ),
    (err: unknown) =>
      err instanceof GuestAuthError &&
      err.status === 400 &&
      err.code === "invalid_client_header"
  );

  // Valid guest request returns verified session and builds clean upstream headers
  const session = await authenticateWebGuestRequest(
    new Headers({
      "X-Laterbox-Client": "web",
      "X-Firebase-Auth": token,
      "X-Real-IP": "203.0.113.42",
    }),
    "catalogue",
    {
      projectId: TEST_PROJECT,
      keyResolver: testKeyResolver,
      requireTokenWhenConfigured: true,
    }
  );
  assert.ok(session);
  assert.equal(session.uid, "anon-uid-123");

  const upstream = buildUpstreamGuestHeaders(session);
  assert.equal(upstream["X-Laterbox-Client"], "web");
  assert.equal(upstream["X-Firebase-Auth"], token);
  assert.equal("X-Laterbox-Version-Code" in upstream, false);
  assert.equal("X-API-Key" in upstream, false);
});

test("buildUpstreamGuestHeaders attaches X-Laterbox-Web-Service when signing options provided", () => {
  const prev = process.env.LATERBOX_WEB_SERVICE_KEY;
  process.env.LATERBOX_WEB_SERVICE_KEY = "test-secret-do-not-use-in-production-0123456789abcdef";
  try {
    const token = signTestJwt();
    const session = {
      uid: "anon-uid-123",
      idToken: token,
      clientIp: "203.0.113.42",
      issuedAt: Math.floor(Date.now() / 1000),
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    };

    // Without signing options: no HMAC header
    const withoutSig = buildUpstreamGuestHeaders(session);
    assert.equal("X-Laterbox-Web-Service" in withoutSig, false);

    // With signing options: HMAC header attached
    const withSig = buildUpstreamGuestHeaders(session, {
      method: "GET",
      path: "/home",
    });
    assert.ok("X-Laterbox-Web-Service" in withSig);
    assert.ok(withSig["X-Laterbox-Web-Service"]!.startsWith("v1="));
    assert.equal(withSig["X-Laterbox-Client"], "web");
    assert.equal(withSig["X-Firebase-Auth"], token);

    // Secret never appears in headers
    const headerValue = withSig["X-Laterbox-Web-Service"]!;
    assert.ok(!headerValue.includes("test-secret"));
  } finally {
    process.env.LATERBOX_WEB_SERVICE_KEY = prev;
  }
});

test("buildUpstreamGuestHeaders signs POST inbox resolver with body hash", () => {
  const prev = process.env.LATERBOX_WEB_SERVICE_KEY;
  process.env.LATERBOX_WEB_SERVICE_KEY = "test-secret-do-not-use-in-production-0123456789abcdef";
  try {
    const token = signTestJwt();
    const session = {
      uid: "anon-uid-123",
      idToken: token,
      clientIp: "203.0.113.42",
      issuedAt: Math.floor(Date.now() / 1000),
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    };
    const body = JSON.stringify({ url: "https://x.com/user/status/123" });

    const headers = buildUpstreamGuestHeaders(session, {
      method: "POST",
      path: "/api/inbox/resolve/twitter",
      body,
    });
    assert.ok("X-Laterbox-Web-Service" in headers);
    assert.ok(headers["X-Laterbox-Web-Service"]!.startsWith("v1="));
  } finally {
    process.env.LATERBOX_WEB_SERVICE_KEY = prev;
  }
});

test("enforceGuestRateLimit applies endpoint-specific quotas per UID and IP", () => {
  resetGuestAuthRateLimitsForTesting();
  const baseNow = 1_765_000_000_000;

  // stream category allows 20 requests per UID per minute
  for (let i = 0; i < 20; i += 1) {
    enforceGuestRateLimit("uid-stream", "198.51.100.1", "stream", baseNow + i * 100);
  }
  assert.throws(
    () => enforceGuestRateLimit("uid-stream", "198.51.100.1", "stream", baseNow + 3000),
    (err: unknown) =>
      err instanceof GuestAuthError &&
      err.status === 429 &&
      err.code === "guest_rate_limited"
  );
});

test("extractClientIp ignores spoofed x-vercel-forwarded-for outside Vercel", () => {
  const prev = process.env.VERCEL;
  delete process.env.VERCEL;
  try {
    const h = new Headers({
      "x-vercel-forwarded-for": "1.2.3.4",
      "x-real-ip": "203.0.113.99",
    });
    assert.equal(extractClientIp(h), "203.0.113.99");
    const hXff = new Headers({
      "x-vercel-forwarded-for": "1.2.3.4",
      "x-forwarded-for": "198.51.100.10, 203.0.113.77",
    });
    assert.equal(extractClientIp(hXff), "203.0.113.77");
  } finally {
    if (prev === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prev;
  }
});
