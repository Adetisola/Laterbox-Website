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

test("fetchPinnedPublicUrl prefers IPv4 first and retries remaining records on timeout within shared budget", async () => {
  const openSockets = new Set<import("node:net").Socket>();
  const stalledServer = http.createServer((req) => {
    // Intentionally never send headers/response to simulate a blackhole endpoint
    openSockets.add(req.socket);
  });
  const healthyServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("healthy-fallback");
  });

  // Bind stalled server on 127.0.0.2 and healthy server on 127.0.0.1 on the SAME port
  await new Promise<void>((resolve) => healthyServer.listen(0, "127.0.0.1", resolve));
  const port = (healthyServer.address() as AddressInfo).port;
  await new Promise<void>((resolve) => stalledServer.listen(port, "127.0.0.2", resolve));

  try {
    // IPv6 listed first, stalled IPv4 second, healthy IPv4 third:
    // IPv4 records are sorted first; stalled 127.0.0.2 times out within its capped slice,
    // then healthy 127.0.0.1 succeeds without starving the overall timeout budget.
    const result = await fetchPinnedPublicUrl(`http://multi.example.:${port}/poster`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 1,
      timeoutMs: 900,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async (host) => {
        // Trailing dot should be stripped before lookup
        assert.equal(host, "multi.example");
        return [
          { address: "::1", family: 6 },
          { address: "127.0.0.2", family: 4 },
          { address: "127.0.0.1", family: 4 },
        ];
      },
      isBlockedIp: () => false,
    });
    assert.ok(result);
    assert.equal(result.status, 200);
    assert.equal(Buffer.from(result.body).toString("utf8"), "healthy-fallback");
  } finally {
    for (const sock of openSockets) sock.destroy();
    await Promise.all([
      new Promise<void>((resolve) => stalledServer.close(() => resolve())),
      new Promise<void>((resolve) => healthyServer.close(() => resolve())),
    ]);
  }
});

test("fetchPinnedPublicUrl strips Referer, Authorization, and Cookie on cross-origin redirects and bounds slow DNS", async () => {
  const seenHeaders: Array<{ host?: string; referer?: string; auth?: string; cookie?: string; accept?: string }> = [];
  const server = http.createServer((req, res) => {
    seenHeaders.push({
      host: req.headers.host,
      referer: req.headers.referer,
      auth: req.headers.authorization,
      cookie: req.headers.cookie,
      accept: req.headers.accept,
    });
    if (req.url === "/start") {
      const port = (server.address() as AddressInfo).port;
      res.writeHead(302, { Location: `http://other-cdn.example:${port}/final` });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("redirected-ok");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const result = await fetchPinnedPublicUrl(`http://origin-a.example:${port}/start`, {
      validateUrl: (raw) => new URL(raw),
      headers: {
        Accept: "image/jpeg",
        Referer: "https://moviebox.ph/",
        Authorization: "Bearer secret",
        Cookie: "sid=abc",
      },
      maxRedirects: 2,
      timeoutMs: 2000,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: () => false,
    });
    assert.ok(result);
    assert.equal(seenHeaders.length, 2);
    assert.equal(seenHeaders[0].referer, "https://moviebox.ph/");
    assert.equal(seenHeaders[0].auth, "Bearer secret");
    assert.equal(seenHeaders[0].cookie, "sid=abc");
    // Cross-origin hop must strip sensitive headers while keeping Accept
    assert.equal(seenHeaders[1].referer, undefined);
    assert.equal(seenHeaders[1].auth, undefined);
    assert.equal(seenHeaders[1].cookie, undefined);
    assert.equal(seenHeaders[1].accept, "image/jpeg");

    // Slow DNS lookup must abort cleanly within timeoutMs
    let dnsTimer: ReturnType<typeof setTimeout> | undefined;
    const dnsTimedOut = await fetchPinnedPublicUrl(`http://slow-dns.example:${port}/start`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 0,
      timeoutMs: 120,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: () =>
        new Promise((resolve) => {
          dnsTimer = setTimeout(() => resolve([{ address: "127.0.0.1", family: 4 }]), 2000);
        }),
      isBlockedIp: () => false,
    });
    if (dnsTimer) clearTimeout(dnsTimer);
    assert.equal(dnsTimedOut, null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("fetchPinnedPublicUrl destroys streams on decompression error and returns null on final record ETIMEDOUT", async () => {
  let socketClosed = false;
  let closeResolve: (() => void) | undefined;
  const closePromise = new Promise<void>((resolve) => {
    closeResolve = resolve;
  });

  const badGzipServer = http.createServer((_req, res) => {
    res.socket?.once("close", () => {
      socketClosed = true;
      closeResolve?.();
    });
    res.writeHead(200, { "Content-Type": "text/plain", "Content-Encoding": "gzip" });
    // Flush invalid gzip bytes while keeping response stream open to verify client destroys res + gunzip
    res.write(Buffer.from([0x1f, 0x8b, 0xff, 0xff, 0x00, 0x00]));
  });
  await new Promise<void>((resolve) => badGzipServer.listen(0, "127.0.0.1", resolve));
  const badPort = (badGzipServer.address() as AddressInfo).port;

  try {
    await assert.rejects(() =>
      fetchPinnedPublicUrl(`http://corrupt-gzip.example:${badPort}/doc`, {
        validateUrl: (raw) => new URL(raw),
        maxRedirects: 0,
        timeoutMs: 2000,
        maxBytes: 1024,
        truncateAtMaxBytes: false,
        lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
        isBlockedIp: () => false,
      })
    );
    await Promise.race([
      closePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 500)),
    ]);
    assert.equal(socketClosed, true);
  } finally {
    badGzipServer.closeAllConnections();
    await new Promise<void>((resolve) => badGzipServer.close(() => resolve()));
  }

  // Final DNS record ETIMEDOUT with slight positive timer jitter (+5ms) must still return null
  const openSockets = new Set<import("node:net").Socket>();
  const stalledServer = http.createServer((req) => {
    openSockets.add(req.socket);
  });
  await new Promise<void>((resolve) => stalledServer.listen(0, "127.0.0.1", resolve));
  const stalledPort = (stalledServer.address() as AddressInfo).port;
  const realDateNow = Date.now;
  const frozenNow = realDateNow();
  Date.now = () => frozenNow;

  try {
    const res = await fetchPinnedPublicUrl(`http://jitter-timeout.example:${stalledPort}/slow`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 0,
      timeoutMs: 60,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: () => false,
    });
    assert.equal(res, null);
  } finally {
    Date.now = realDateNow;
    for (const sock of openSockets) sock.destroy();
    await new Promise<void>((resolve) => stalledServer.close(() => resolve()));
  }
});

test("fetchPinnedPublicUrl switches to full remaining deadline after response headers arrive on multi-IP hosts", async () => {
  const slowBodyServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "image/jpeg" });
    res.write(Buffer.from("part1-"));
    // Exceeds per-attempt connect slice (~75ms for 8 IPs with 600ms total) but stays well within total deadline
    setTimeout(() => {
      res.end(Buffer.from("part2-complete"));
    }, 180);
  });
  await new Promise<void>((resolve) => slowBodyServer.listen(0, "127.0.0.1", resolve));
  const port = (slowBodyServer.address() as AddressInfo).port;

  try {
    const eightRecords = Array.from({ length: 8 }, () => ({
      address: "127.0.0.1",
      family: 4,
    }));
    const res = await fetchPinnedPublicUrl(`http://cdn-multi-ip.example:${port}/poster.jpg`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 0,
      timeoutMs: 600,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => eightRecords,
      isBlockedIp: () => false,
    });
    assert.ok(res);
    assert.equal(res.status, 200);
    assert.equal(Buffer.from(res.body).toString("utf8"), "part1-part2-complete");
  } finally {
    slowBodyServer.closeAllConnections();
    await new Promise<void>((resolve) => slowBodyServer.close(() => resolve()));
  }
});

test("fetchPinnedPublicUrl does not reuse keep-alive sockets when DNS answer rotates", async () => {
  let serverACount = 0;
  let serverBCount = 0;

  const serverA = http.createServer((_req, res) => {
    serverACount += 1;
    res.writeHead(200, { "Content-Type": "text/plain", Connection: "keep-alive" });
    res.end("server-a");
  });
  const serverB = http.createServer((_req, res) => {
    serverBCount += 1;
    res.writeHead(200, { "Content-Type": "text/plain", Connection: "keep-alive" });
    res.end("server-b");
  });

  await new Promise<void>((resolve) => serverA.listen(0, "127.0.0.1", resolve));
  const port = (serverA.address() as AddressInfo).port;
  await new Promise<void>((resolve) => serverB.listen(port, "127.0.0.2", resolve));

  let activeIp = "127.0.0.1";
  let lookupCalls = 0;

  try {
    const first = await fetchPinnedPublicUrl(`http://rotating-cdn.example:${port}/poster.jpg`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 0,
      timeoutMs: 2000,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => {
        lookupCalls += 1;
        return [{ address: activeIp, family: 4 }];
      },
      isBlockedIp: () => false,
    });
    assert.ok(first);
    assert.equal(Buffer.from(first.body).toString("utf8"), "server-a");

    activeIp = "127.0.0.2";
    const second = await fetchPinnedPublicUrl(`http://rotating-cdn.example:${port}/poster.jpg`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 0,
      timeoutMs: 2000,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => {
        lookupCalls += 1;
        return [{ address: activeIp, family: 4 }];
      },
      isBlockedIp: () => false,
    });
    assert.ok(second);
    assert.equal(Buffer.from(second.body).toString("utf8"), "server-b");
    assert.equal(lookupCalls, 2);
    assert.equal(serverACount, 1);
    assert.equal(serverBCount, 1);
  } finally {
    serverA.closeAllConnections();
    serverB.closeAllConnections();
    await Promise.all([
      new Promise<void>((resolve) => serverA.close(() => resolve())),
      new Promise<void>((resolve) => serverB.close(() => resolve())),
    ]);
  }
});

test("fetchPinnedPublicUrl rejects promptly on protocol upgrade or close before headers", async () => {
  const upgradedSockets = new Set<import("node:net").Socket>();
  const upgradeServer = http.createServer((_req, res) => {
    res.writeHead(200);
    res.end();
  });
  upgradeServer.on("upgrade", (_req, socket) => {
    upgradedSockets.add(socket as import("node:net").Socket);
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n\r\n"
    );
    const closeTimer = setTimeout(() => socket.destroy(), 500);
    socket.on("close", () => {
      clearTimeout(closeTimer);
      upgradedSockets.delete(socket as import("node:net").Socket);
    });
  });
  await new Promise<void>((resolve) => upgradeServer.listen(0, "127.0.0.1", resolve));
  const port = (upgradeServer.address() as AddressInfo).port;

  try {
    const start = Date.now();
    await assert.rejects(() =>
      fetchPinnedPublicUrl(`http://upgrade.example:${port}/poster.jpg`, {
        validateUrl: (raw) => new URL(raw),
        headers: { Connection: "Upgrade", Upgrade: "websocket" },
        maxRedirects: 0,
        timeoutMs: 3000,
        maxBytes: 1024,
        truncateAtMaxBytes: false,
        lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
        isBlockedIp: () => false,
      })
    );
    assert.ok(Date.now() - start < 1000, "Upgrade rejection should settle well before timeoutMs");
  } finally {
    for (const sock of upgradedSockets) sock.destroy();
    upgradeServer.closeAllConnections();
    await new Promise<void>((resolve) => upgradeServer.close(() => resolve()));
  }

  // Raw TCP FIN before any HTTP response headers arrive must also reject cleanly
  const net = await import("node:net");
  const finServer = net.createServer((socket) => {
    socket.once("data", () => {
      socket.end();
    });
  });
  await new Promise<void>((resolve) => finServer.listen(0, "127.0.0.1", resolve));
  const finPort = (finServer.address() as AddressInfo).port;

  try {
    const start = Date.now();
    await assert.rejects(() =>
      fetchPinnedPublicUrl(`http://early-close.example:${finPort}/poster.jpg`, {
        validateUrl: (raw) => new URL(raw),
        maxRedirects: 0,
        timeoutMs: 3000,
        maxBytes: 1024,
        truncateAtMaxBytes: false,
        lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
        isBlockedIp: () => false,
      })
    );
    assert.ok(Date.now() - start < 1000, "Early close rejection should settle well before timeoutMs");
  } finally {
    await new Promise<void>((resolve) => finServer.close(() => resolve()));
  }
});

test("fetchPinnedPublicUrl clamps attempt timeouts to remaining budget and aborts if headers arrive past deadline", async () => {
  // 1. Remaining budget < 50ms must never schedule a 50ms timer slice
  const recordedDelays: number[] = [];
  const realSetTimeout = globalThis.setTimeout;
  const openSockets = new Set<import("node:net").Socket>();
  const stalledServer = http.createServer((req) => {
    openSockets.add(req.socket);
  });
  await new Promise<void>((resolve) => stalledServer.listen(0, "127.0.0.1", resolve));
  const stalledPort = (stalledServer.address() as AddressInfo).port;

  try {
    globalThis.setTimeout = ((fn: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
      if (typeof delay === "number") recordedDelays.push(delay);
      return realSetTimeout(fn, delay, ...args);
    }) as typeof setTimeout;

    const res = await fetchPinnedPublicUrl(`http://tiny-budget.example:${stalledPort}/poster.jpg`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 0,
      timeoutMs: 12,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => [
        { address: "127.0.0.1", family: 4 },
        { address: "127.0.0.1", family: 4 },
      ],
      isBlockedIp: () => false,
    });
    assert.equal(res, null);
    assert.ok(recordedDelays.length > 0);
    for (const delay of recordedDelays) {
      assert.ok(delay <= 12, `Expected timer delay <= 12ms, got ${delay}ms`);
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    for (const sock of openSockets) sock.destroy();
    await new Promise<void>((resolve) => stalledServer.close(() => resolve()));
  }

  // 2. Headers arriving when deadlineMs - Date.now() <= 0 must abort immediately without granting 1ms
  const realDateNow = Date.now;
  let fakeNow = realDateNow();
  const timeoutMs = 100;
  const deadlineMs = fakeNow + timeoutMs;
  const lateTimerDelays: number[] = [];

  const lateHeaderServer = http.createServer((_req, res) => {
    fakeNow = deadlineMs;
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("late-body");
  });
  await new Promise<void>((resolve) => lateHeaderServer.listen(0, "127.0.0.1", resolve));
  const latePort = (lateHeaderServer.address() as AddressInfo).port;

  try {
    Date.now = () => fakeNow;
    globalThis.setTimeout = ((fn: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
      if (fakeNow >= deadlineMs && typeof delay === "number") lateTimerDelays.push(delay);
      return realSetTimeout(fn, delay, ...args);
    }) as typeof setTimeout;

    const res = await fetchPinnedPublicUrl(`http://past-deadline.example:${latePort}/poster.jpg`, {
      validateUrl: (raw) => new URL(raw),
      maxRedirects: 0,
      timeoutMs,
      maxBytes: 1024,
      truncateAtMaxBytes: false,
      lookupAll: async () => [{ address: "127.0.0.1", family: 4 }],
      isBlockedIp: () => false,
    });
    assert.equal(fakeNow, deadlineMs, "The server should send the response at the deadline");
    assert.deepEqual(lateTimerDelays, [], "No body timer should be scheduled at the deadline");
    assert.equal(res, null);
  } finally {
    Date.now = realDateNow;
    globalThis.setTimeout = realSetTimeout;
    lateHeaderServer.closeAllConnections();
    await new Promise<void>((resolve) => lateHeaderServer.close(() => resolve()));
  }
});
