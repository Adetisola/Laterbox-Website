import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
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

function stripIpv6Brackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;
}

function defaultLookupAll(hostname: string): Promise<ResolvedAddress[]> {
  return dns.lookup(hostname, { all: true, verbatim: true });
}

function isIpLiteral(value: string): boolean {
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
      finishErr(err);
    });

    res.on("close", () => {
      if (!res.complete) {
        finishNull();
      }
    });
  });
}

function executePinnedHop(
  url: URL,
  pinned: ResolvedAddress,
  cleanHost: string,
  headers: Record<string, string>,
  timeoutMs: number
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
    timeout: timeoutMs,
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
    const req = lib.request(options, (res) => {
      resolve(res);
    });

    const timer = setTimeout(() => {
      req.destroy(new Error("Request timed out"));
    }, timeoutMs);

    const clearTimer = () => clearTimeout(timer);
    req.on("response", (res) => {
      res.on("end", clearTimer);
      res.on("close", clearTimer);
      res.on("error", clearTimer);
    });
    req.on("error", (err) => {
      clearTimer();
      reject(err);
    });
    req.on("timeout", () => {
      clearTimer();
      req.destroy(new Error("Request timed out"));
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

  for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) return null;

    const validated = options.validateUrl(currentRaw);
    if (!validated) return null;

    const cleanHost = stripIpv6Brackets(validated.hostname);
    if (isBlockedIp(cleanHost)) return null;

    let records: ResolvedAddress[];
    if (isIpLiteral(cleanHost)) {
      records = [{ address: cleanHost, family: cleanHost.includes(":") ? 6 : 4 }];
    } else {
      try {
        records = await lookupAll(cleanHost);
      } catch {
        return null;
      }
    }

    if (!records || records.length === 0) return null;
    if (records.some((rec) => !rec.address || isBlockedIp(rec.address))) {
      return null;
    }

    const pinned = records[0];
    const res = await executePinnedHop(
      validated,
      pinned,
      cleanHost,
      options.headers ?? {},
      Math.max(50, remainingMs)
    );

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
