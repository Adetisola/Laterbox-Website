import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanonicalRequest,
  canonicalizeQuery,
  generateNonce,
  getMaxClockSkewSeconds,
  getWebServiceHeaderName,
  hashBody,
  nowSeconds,
  parseWebServiceHeader,
  signRequest,
} from "../upstream-service-auth.ts";

const TEST_SECRET = "test-secret-do-not-use-in-production-0123456789abcdef";

// Temporarily set the env var for tests that need getWebServiceSecret.
function withSecret(fn: () => void): void {
  const prev = process.env.LATERBOX_WEB_SERVICE_KEY;
  process.env.LATERBOX_WEB_SERVICE_KEY = TEST_SECRET;
  try {
    fn();
  } finally {
    process.env.LATERBOX_WEB_SERVICE_KEY = prev;
  }
}

test("canonicalizeQuery sorts and encodes parameters deterministically", () => {
  assert.equal(canonicalizeQuery(""), "");
  assert.equal(canonicalizeQuery("b=2&a=1"), "a=1&b=2");
  assert.equal(canonicalizeQuery("a=2&a=1"), "a=1&a=2");
  assert.equal(canonicalizeQuery("c=3&a=1&b=2"), "a=1&b=2&c=3");
  // Percent-encodes special characters
  assert.equal(canonicalizeQuery("q=hello world"), "q=hello%20world");
});

test("buildCanonicalRequest produces LF-joined canonical string", () => {
  const canon = buildCanonicalRequest(
    "GET",
    "/detail/{subject_id}",
    "",
    1700000000,
    "abcdef0123456789",
    ""
  );
  assert.equal(
    canon,
    "v1\nGET\n/detail/{subject_id}\n\n1700000000\nabcdef0123456789\n"
  );
});

test("signRequest returns header value with v1= prefix", () => {
  withSecret(() => {
    const header = signRequest({
      method: "GET",
      pathTemplate: "/home",
    });
    assert.ok(header.startsWith("v1="));
    const parts = header.slice("v1=".length).split(".");
    assert.equal(parts.length, 3);
    const [ts, nonce, sig] = parts;
    assert.ok(Number.isFinite(Number(ts)));
    assert.equal(nonce.length, 32); // 16 bytes = 32 hex chars
    assert.equal(sig.length, 64); // SHA-256 hex
  });
});

test("signRequest is deterministic for identical inputs", () => {
  withSecret(() => {
    const a = signRequest({
      method: "GET",
      pathTemplate: "/movies",
      query: "sort=popular&page=1",
      timestamp: 1700000000,
      nonce: "fixednonce0123456789abcdef",
      body: null,
    });
    const b = signRequest({
      method: "GET",
      pathTemplate: "/movies",
      query: "sort=popular&page=1",
      timestamp: 1700000000,
      nonce: "fixednonce0123456789abcdef",
      body: null,
    });
    assert.equal(a, b);
  });
});

test("signRequest produces different signatures for different paths", () => {
  withSecret(() => {
    const a = signRequest({
      method: "GET",
      pathTemplate: "/home",
      timestamp: 1700000000,
      nonce: "fixednonce0123456789abcdef",
    });
    const b = signRequest({
      method: "GET",
      pathTemplate: "/movies",
      timestamp: 1700000000,
      nonce: "fixednonce0123456789abcdef",
    });
    assert.notEqual(a, b);
  });
});

test("signRequest includes body hash for POST requests", () => {
  withSecret(() => {
    const body = JSON.stringify({ url: "https://example.com" });
    const withHash = signRequest({
      method: "POST",
      pathTemplate: "/api/inbox/resolve/twitter",
      body,
      timestamp: 1700000000,
      nonce: "fixednonce0123456789abcdef",
    });
    const withoutHash = signRequest({
      method: "POST",
      pathTemplate: "/api/inbox/resolve/twitter",
      body: null,
      timestamp: 1700000000,
      nonce: "fixednonce0123456789abcdef",
    });
    assert.notEqual(withHash, withoutHash);
  });
});

test("hashBody returns SHA-256 hex for non-empty body, empty string otherwise", async () => {
  const { createHash } = await import("node:crypto");
  assert.equal(hashBody(null), "");
  assert.equal(hashBody(undefined), "");
  assert.equal(hashBody(""), "");
  const expected = createHash("sha256").update("hello", "utf8").digest("hex");
  assert.equal(hashBody("hello"), expected);
});

test("generateNonce returns 32-char hex string", () => {
  const n1 = generateNonce();
  const n2 = generateNonce();
  assert.equal(n1.length, 32);
  assert.equal(n2.length, 32);
  assert.notEqual(n1, n2);
  // Valid hex
  assert.match(n1, /^[0-9a-f]{32}$/);
});

test("nowSeconds returns integer Unix seconds", () => {
  const ts = nowSeconds();
  assert.ok(Number.isInteger(ts));
  assert.ok(ts > 1700000000);
});

test("getMaxClockSkewSeconds returns 60", () => {
  assert.equal(getMaxClockSkewSeconds(), 60);
});

test("getWebServiceHeaderName returns X-Laterbox-Web-Service", () => {
  assert.equal(getWebServiceHeaderName(), "X-Laterbox-Web-Service");
});

test("parseWebServiceHeader parses valid header", () => {
  const parsed = parseWebServiceHeader("v1=1700000000.abcdef0123456789.sig");
  assert.ok(parsed);
  assert.equal(parsed!.timestamp, 1700000000);
  assert.equal(parsed!.nonce, "abcdef0123456789");
  assert.equal(parsed!.signature, "sig");
});

test("parseWebServiceHeader rejects null and malformed headers", () => {
  assert.equal(parseWebServiceHeader(null), null);
  assert.equal(parseWebServiceHeader(""), null);
  assert.equal(parseWebServiceHeader("v2=1700000000.abc.sig"), null);
  assert.equal(parseWebServiceHeader("v1=notanumber.abc.sig"), null);
  assert.equal(parseWebServiceHeader("v1=1700000000"), null);
  assert.equal(parseWebServiceHeader("v1=1700000000.abc"), null);
});

test("signRequest throws when LATERBOX_WEB_SERVICE_KEY is missing", () => {
  const prev = process.env.LATERBOX_WEB_SERVICE_KEY;
  delete process.env.LATERBOX_WEB_SERVICE_KEY;
  try {
    assert.throws(() => {
      signRequest({
        method: "GET",
        pathTemplate: "/home",
      });
    }, /LATERBOX_WEB_SERVICE_KEY is not configured/);
  } finally {
    process.env.LATERBOX_WEB_SERVICE_KEY = prev;
  }
});
