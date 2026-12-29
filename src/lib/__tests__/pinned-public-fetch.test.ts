import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { fetchPinnedPublicUrl } from "../pinned-public-fetch.ts";
import { isPrivateOrLocalIpLiteral } from "../shared-title.ts";

function validatePublicWebUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || isPrivateOrLocalIpLiteral(host)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

test("fetchPinnedPublicUrl rejects hostnames resolving to any private IP (mixed or single)", async () => {
  const mixedRes = await fetchPinnedPublicUrl("https://rebind.example/page", {
    validateUrl: validatePublicWebUrl,
    maxRedirects: 2,
    timeoutMs: 2000,
    maxBytes: 1024,
    truncateAtMaxBytes: false,
    lookupAll: async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ],
  });
  assert.equal(mixedRes, null);

  const linkLocalRes = await fetchPinnedPublicUrl("https://meta.example/latest", {
    validateUrl: validatePublicWebUrl,
    maxRedirects: 2,
    timeoutMs: 2000,
    maxBytes: 1024,
    truncateAtMaxBytes: false,
    lookupAll: async () => [{ address: "169.254.169.254", family: 4 }],
  });
  assert.equal(linkLocalRes, null);
});

test("fetchPinnedPublicUrl connects to pinned address and preserves Host header", async () => {
  let receivedHost: string | undefined;
  let lookupCalls = 0;

  const server = http.createServer((req, res) => {
    receivedHost = req.headers.host;
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<html><title>Pinned OK</title></html>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const result = await fetchPinnedPublicUrl(`http://pinned-test.example:${port}/hello?a=1`, {
      validateUrl: (raw) => {
        try {
          const u = new URL(raw);
          return u.protocol === "http:" ? u : null;
        } catch {
          return null;
        }
      },
      maxRedirects: 2,
      timeoutMs: 2000,
      maxBytes: 4096,
      truncateAtMaxBytes: true,
      lookupAll: async (host) => {
        lookupCalls += 1;
        assert.equal(host, "pinned-test.example");
        return [{ address: "127.0.0.1", family: 4 }];
      },
      isBlockedIp: () => false,
    });

    assert.ok(result);
    assert.equal(result.status, 200);
    assert.equal(lookupCalls, 1);
    assert.equal(receivedHost, `pinned-test.example:${port}`);
    assert.equal(Buffer.from(result.body).toString("utf8"), "<html><title>Pinned OK</title></html>");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("fetchPinnedPublicUrl re-validates redirects and enforces maxRedirects", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/to-private") {
      res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data" });
      res.end();
      return;
    }
    if (req.url === "/loop-1") {
      res.writeHead(302, { Location: "/loop-2" });
      res.end();
      return;
    }
    if (req.url === "/loop-2") {
      res.writeHead(302, { Location: "/final" });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("final-ok");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const blockedRedirect = await fetchPinnedPublicUrl(`http://hop.example:${port}/to-private`, {
      validateUrl: (raw) => {
        const u = validatePublicWebUrl(raw);
        return u;
      },
      maxRedirects: 3,
      timeoutMs: 2000,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: (addr) => addr === "169.254.169.254",
    });
    assert.equal(blockedRedirect, null);

    const tooMany = await fetchPinnedPublicUrl(`http://hop.example:${port}/loop-1`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 1,
      timeoutMs: 2000,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: () => false,
    });
    assert.equal(tooMany, null);

    const ok = await fetchPinnedPublicUrl(`http://hop.example:${port}/loop-1`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 2,
      timeoutMs: 2000,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: () => false,
    });
    assert.ok(ok);
    assert.equal(ok.finalUrl.pathname, "/final");
    assert.equal(Buffer.from(ok.body).toString("utf8"), "final-ok");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("fetchPinnedPublicUrl supports truncation and strict byte-limit rejection", async () => {
  const payload = "A".repeat(4096);
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(payload);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const truncated = await fetchPinnedPublicUrl(`http://big.example:${port}/doc`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 1,
      timeoutMs: 2000,
      maxBytes: 100,
      truncateAtMaxBytes: true,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: () => false,
    });
    assert.ok(truncated);
    assert.equal(truncated.body.byteLength, 100);

    const rejected = await fetchPinnedPublicUrl(`http://big.example:${port}/img`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 1,
      timeoutMs: 2000,
      maxBytes: 100,
      truncateAtMaxBytes: false,
      rejectOnOversizeHeader: true,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: () => false,
    });
    assert.equal(rejected, null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
