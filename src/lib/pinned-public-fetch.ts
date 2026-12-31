import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { PassThrough, Transform } from "node:stream";
import zlib from "node:zlib";
import { isPrivateOrLocalIpLiteral } from "./shared-title.ts";

export interface ResolvedAddress {
  address: string;
  family: number;
}

export interface PinnedPublicFetchOptions {
  validateUrl: (rawUrl: string) => URL | null;
  headers?: Record<string, string>;
  maxRedirects: number;
  timeoutMs: number;
  maxBytes: number;
  truncateAtMaxBytes: boolean;
  rejectOnOversizeHeader?: boolean;
  /** Injectable strictly for unit testing. Defaults to dns.lookup({ all: true, verbatim: true }). */
  lookupAll?: (hostname: string) => Promise<ResolvedAddress[]>;
  /** Injectable strictly for unit testing. Defaults to isPrivateOrLocalIpLiteral. */
  isBlockedIp?: (address: string) => boolean;
}

export interface PinnedPublicFetchResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Uint8Array;
  finalUrl: URL;
}

const RETRYABLE_HOP_ERROR_CODES = new Set([
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENETDOWN",
  "EHOSTDOWN",
  "EADDRNOTAVAIL",
]);

function normalizeHost(hostname: string): string {
  const unbracketed =
    hostname.startsWith("[") && hostname.endsWith("]")
      ? hostname.slice(1, -1)
      : hostname;
  return unbracketed.replace(/\.+$/, "");
}

function defaultLookupAll(hostname: string): Promise<ResolvedAddress[]> {
  return dns.lookup(hostname, { all: true, verbatim: true });
}

function isIpLiteral(value: string): boolean {
  if (net.isIP(value) !== 0) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return true;
  if (value.includes(":")) return true;
  return false;
}

function createDecompressStream(contentEncoding: string): Transform | null {
  const normalized = contentEncoding.trim().toLowerCase();
  if (!normalized || normalized === "identity") return null;
  if (normalized === "gzip" || normalized === "x-gzip") return zlib.createGunzip();
  if (normalized === "deflate") return zlib.createInflate();
  if (normalized === "br") return zlib.createBrotliDecompress();
  return null;
}

function stripCrossOriginSensitiveHeaders(
  headers: Record<string, string>
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === "referer" || lower === "authorization" || lower === "cookie") {
      continue;
    }
    next[key] = value;
  }
  return next;
}

async function lookupAllWithTimeout(
  lookupAll: (hostname: string) => Promise<ResolvedAddress[]>,
  hostname: string,
  timeoutMs: number
): Promise<ResolvedAddress[] | null> {
  if (timeoutMs <= 0) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    return await Promise.race([
      lookupAll(hostname).catch(() => null),
      timeoutPromise,
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

async function readResponseBodyBounded(
  res: http.IncomingMessage,
  maxBytes: number,
  truncateAtMaxBytes: boolean,
  rejectOnOversizeHeader: boolean
): Promise<Uint8Array | null> {
  if (rejectOnOversizeHeader) {
    const rawLen = res.headers["content-length"];
    if (typeof rawLen === "string") {
      const parsedLen = Number(rawLen);
      if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
        res.destroy();
        return null;
      }
    }
  }

  const rawEncoding =
    typeof res.headers["content-encoding"] === "string"
      ? res.headers["content-encoding"]
      : "";
  const decompress = createDecompressStream(rawEncoding);

  return new Promise<Uint8Array | null>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let settled = false;

    const finishOk = (bytes: Uint8Array) => {
      if (settled) return;
      settled = true;
      resolve(bytes);
    };

    const finishNull = () => {
      if (settled) return;
      settled = true;
      resolve(null);
    };

    const finishErr = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const source = decompress ? res.pipe(decompress) : res;
    if (decompress) {
      res.on("error", (err) => {
        decompress.destroy();
        finishErr(err);
      });
    }

    source.on("data", (chunk: Buffer | Uint8Array) => {
      if (settled) return;
      const buf = chunk instanceof Buffer ? chunk : Buffer.from(chunk);
      if (totalBytes + buf.byteLength > maxBytes) {
        if (truncateAtMaxBytes) {
          const remaining = maxBytes - totalBytes;
          if (remaining > 0) {
            chunks.push(buf.subarray(0, remaining));
            totalBytes += remaining;
          }
          if (source instanceof PassThrough || source === decompress) {
            source.destroy();
          }
          res.destroy();
          finishOk(Buffer.concat(chunks, totalBytes));
        } else {
          if (decompress) decompress.destroy();
          res.destroy();
          finishNull();
        }
        return;
      }
      chunks.push(buf);
      totalBytes += buf.byteLength;
    });

    source.on("end", () => {
      finishOk(Buffer.concat(chunks, totalBytes));
    });

    source.on("error", (err) => {
      if (decompress) decompress.destroy();
      res.destroy();
      finishErr(err);
    });

    res.on("close", () => {
      if (!res.complete) {
        if (decompress) decompress.destroy();
        finishNull();
      }
    });
  });
}

function createTimeoutError(): NodeJS.ErrnoException {
  const err = new Error("Request timed out") as NodeJS.ErrnoException;
  err.code = "ETIMEDOUT";
  return err;
}

function executePinnedHop(
  url: URL,
  pinned: ResolvedAddress,
  cleanHost: string,
  headers: Record<string, string>,
  connectTimeoutMs: number,
  deadlineMs: number
): Promise<http.IncomingMessage> {
  const isHttps = url.protocol === "https:";
  const lib = isHttps ? https : http;
  const port = url.port ? Number(url.port) : isHttps ? 443 : 80;
  const requestHeaders: Record<string, string> = {
    ...headers,
    Host: url.host,
    "Accept-Encoding": "identity",
  };

  const options: https.RequestOptions = {
    protocol: url.protocol,
    hostname: cleanHost,
    port,
    path: `${url.pathname}${url.search}`,
    method: "GET",
    headers: requestHeaders,
    agent: false,
    timeout: connectTimeoutMs,
    lookup: (_hostname, opts, cb) => {
      const callback = typeof opts === "function" ? opts : cb;
      const wantsAll =
        typeof opts === "object" && opts !== null && Boolean(opts.all);
      if (wantsAll) {
        (
          callback as (
            err: null,
            addresses: Array<{ address: string; family: number }>
          ) => void
        )(null, [{ address: pinned.address, family: pinned.family }]);
      } else {
        (
          callback as (err: null, address: string, family: number) => void
        )(null, pinned.address, pinned.family);
      }
    },
  };

  if (isHttps && !isIpLiteral(cleanHost)) {
    options.servername = cleanHost;
  }

  return new Promise<http.IncomingMessage>((resolve, reject) => {
    let settled = false;
    let responseReceived = false;
    let activeTimer: ReturnType<typeof setTimeout> | null = null;
    const clearActiveTimer = () => {
      if (activeTimer !== null) {
        clearTimeout(activeTimer);
        activeTimer = null;
      }
    };
    const settleResolve = (res: http.IncomingMessage) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const settleReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearActiveTimer();
      reject(err);
    };

    const req = lib.request(options, (res) => {
      responseReceived = true;
      clearActiveTimer();
      const remainingBodyMs = deadlineMs - Date.now();
      if (remainingBodyMs <= 0) {
        const timeoutErr = createTimeoutError();
        res.on("error", () => {});
        res.destroy();
        req.destroy(timeoutErr);
        settleReject(timeoutErr);
        return;
      }
      req.setTimeout(remainingBodyMs);
      activeTimer = setTimeout(() => {
        req.destroy(createTimeoutError());
      }, remainingBodyMs);
      res.on("end", clearActiveTimer);
      res.on("close", clearActiveTimer);
      res.on("error", clearActiveTimer);
      settleResolve(res);
    });

    activeTimer = setTimeout(() => {
      req.destroy(createTimeoutError());
    }, connectTimeoutMs);

    req.on("upgrade", (_res, socket) => {
      socket.on("error", () => {});
      socket.destroy();
      const err = new Error("Upstream protocol upgrade is not supported") as NodeJS.ErrnoException;
      err.code = "ECONNRESET";
      settleReject(err);
    });

    req.on("error", (err) => {
      settleReject(err);
    });
    req.on("timeout", () => {
      clearActiveTimer();
      req.destroy(createTimeoutError());
    });
    req.on("close", () => {
      if (!responseReceived) {
        const err = new Error("Connection closed before response headers were received") as NodeJS.ErrnoException;
        err.code = "ECONNRESET";
        settleReject(err);
      }
    });

    req.end();
  });
}

export async function fetchPinnedPublicUrl(
  initialUrl: URL | string,
  options: PinnedPublicFetchOptions
): Promise<PinnedPublicFetchResult | null> {
  const lookupAll = options.lookupAll ?? defaultLookupAll;
  const isBlockedIp = options.isBlockedIp ?? isPrivateOrLocalIpLiteral;
  const deadlineMs = Date.now() + options.timeoutMs;
  let currentRaw = typeof initialUrl === "string" ? initialUrl : initialUrl.toString();
  let currentHeaders: Record<string, string> = { ...(options.headers ?? {}) };

  for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) return null;

    const validated = options.validateUrl(currentRaw);
    if (!validated) return null;

    const cleanHost = normalizeHost(validated.hostname);
    if (!cleanHost || isBlockedIp(cleanHost)) return null;

    let records: ResolvedAddress[] | null;
    if (isIpLiteral(cleanHost)) {
      records = [{ address: cleanHost, family: cleanHost.includes(":") ? 6 : 4 }];
    } else {
      records = await lookupAllWithTimeout(lookupAll, cleanHost, remainingMs);
    }

    if (!records || records.length === 0) return null;
    if (records.some((rec) => !rec.address || isBlockedIp(rec.address))) {
      return null;
    }

    // Prefer IPv4 records first for IPv4-only container bridges, and retry remaining validated records
    // on transient reachability errors or per-attempt timeouts without re-resolving DNS.
    const orderedRecords = [...records].sort(
      (a, b) => (a.family === 4 ? 0 : 1) - (b.family === 4 ? 0 : 1)
    );
    let res: http.IncomingMessage | null = null;
    let lastHopErr: unknown = null;

    for (let i = 0; i < orderedRecords.length; i += 1) {
      const pinned = orderedRecords[i];
      const attemptRemainingMs = deadlineMs - Date.now();
      if (attemptRemainingMs <= 0) {
        return null;
      }
      const remainingRecords = orderedRecords.length - i;
      const attemptTimeoutMs =
        remainingRecords > 1
          ? Math.min(
              attemptRemainingMs,
              Math.max(50, Math.floor(attemptRemainingMs / remainingRecords))
            )
          : attemptRemainingMs;
      try {
        res = await executePinnedHop(
          validated,
          pinned,
          cleanHost,
          currentHeaders,
          attemptTimeoutMs,
          deadlineMs
        );
        break;
      } catch (err) {
        lastHopErr = err;
        const code = (err as NodeJS.ErrnoException | null)?.code;
        const isRetryable =
          typeof code === "string" && RETRYABLE_HOP_ERROR_CODES.has(code);
        if (!isRetryable) {
          throw err;
        }
        if (remainingRecords === 1 && code === "ETIMEDOUT") {
          return null;
        }
      }
    }

    if (!res) {
      if (deadlineMs - Date.now() <= 0) return null;
      if (lastHopErr) throw lastHopErr;
      return null;
    }

    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400) {
      const locationHeader = res.headers.location;
      const location = Array.isArray(locationHeader)
        ? locationHeader[0]
        : locationHeader;
      res.resume();
      res.destroy();
      if (!location || hop === options.maxRedirects) {
        return null;
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, validated);
      } catch {
        return null;
      }
      const nextValidated = options.validateUrl(nextUrl.toString());
      if (!nextValidated) return null;
      if (nextValidated.origin !== validated.origin) {
        currentHeaders = stripCrossOriginSensitiveHeaders(currentHeaders);
      }
      currentRaw = nextValidated.toString();
      continue;
    }

    const body = await readResponseBodyBounded(
      res,
      options.maxBytes,
      options.truncateAtMaxBytes,
      Boolean(options.rejectOnOversizeHeader)
    );
    if (body === null) return null;

    return {
      status,
      headers: res.headers,
      body,
      finalUrl: validated,
    };
  }

  return null;
}
