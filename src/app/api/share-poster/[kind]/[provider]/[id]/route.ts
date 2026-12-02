import dns from "node:dns/promises";
import { NextRequest, NextResponse } from "next/server";
import {
  getOptimizedFallbackPoster,
  MAX_UPSTREAM_POSTER_BYTES,
  OG_ABSOLUTE_MAX_BYTES,
  optimizePosterToOgJpeg,
} from "@/lib/share-poster-optimizer";
import {
  isPrivateOrLocalIpLiteral,
  isPublicHttpsImageUrl,
  resolveSharedTitleMetadata,
  validateSharedTitleParams,
  type SharedMediaKind,
} from "@/lib/shared-title";

export const runtime = "nodejs";

const ALLOWED_IMAGE_MIME = /^image\/(jpe?g|png|webp|avif|gif)(?:;|$)/i;
const DEFAULT_SITE_URL =
  (process.env.NEXT_PUBLIC_SITE_URL || "https://laterbox-website.vercel.app").replace(/\/+$/, "");

function parseMediaKind(raw: string): SharedMediaKind | null {
  const clean = raw.trim().toLowerCase();
  if (clean === "movie" || clean === "series") return clean;
  return null;
}

async function fallbackImageResponse(): Promise<NextResponse> {
  const fallback = await getOptimizedFallbackPoster();
  return new NextResponse(new Uint8Array(fallback.buffer), {
    status: 200,
    headers: {
      "Content-Type": fallback.contentType,
      "Content-Length": String(fallback.buffer.byteLength),
      "Cache-Control": "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
      "X-Laterbox-Poster-Source": "fallback",
    },
  });
}

async function hostnameResolvesToPublicIp(hostname: string): Promise<boolean> {
  if (isPrivateOrLocalIpLiteral(hostname)) return false;
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isPrivateOrLocalIpLiteral(rec.address));
  } catch {
    return false;
  }
}

async function fetchSafeRemoteImage(initialUrl: string): Promise<Response | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= 2; hop += 1) {
    if (!isPublicHttpsImageUrl(currentUrl)) return null;
    const host = new URL(currentUrl).hostname;
    if (!(await hostnameResolvesToPublicIp(host))) return null;

    const res = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(6000),
      headers: {
        Accept: "image/jpeg,image/png,image/webp,image/avif,image/gif,*/*;q=0.5",
        Referer: "https://moviebox.ph/",
        "User-Agent": "Mozilla/5.0 (compatible; LaterboxPosterProxy/2.0)",
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return null;
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }
      continue;
    }

    return res;
  }

  return null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ kind: string; provider: string; id: string }> }
): Promise<NextResponse> {
  const { kind: rawKind, provider, id } = await context.params;
  const kind = parseMediaKind(rawKind);
  if (!kind) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = validateSharedTitleParams(kind, provider, id);
  if (!parsed) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (request.nextUrl.searchParams.get("fallback") === "1") {
    return fallbackImageResponse();
  }

  try {
    const meta = await resolveSharedTitleMetadata(parsed, DEFAULT_SITE_URL);
    if (!meta.posterUrl || !isPublicHttpsImageUrl(meta.posterUrl)) {
      return fallbackImageResponse();
    }

    const upstream = await fetchSafeRemoteImage(meta.posterUrl);
    if (!upstream || !upstream.ok) {
      return fallbackImageResponse();
    }

    const contentType = upstream.headers.get("content-type")?.trim() || "";
    if (!ALLOWED_IMAGE_MIME.test(contentType)) {
      return fallbackImageResponse();
    }

    const contentLengthHeader = upstream.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_UPSTREAM_POSTER_BYTES) {
        return fallbackImageResponse();
      }
    }

    const rawBytes = await upstream.arrayBuffer();
    if (rawBytes.byteLength === 0 || rawBytes.byteLength > MAX_UPSTREAM_POSTER_BYTES) {
      return fallbackImageResponse();
    }

    const optimized = await optimizePosterToOgJpeg(new Uint8Array(rawBytes));
    if (optimized.buffer.byteLength >= OG_ABSOLUTE_MAX_BYTES) {
      return fallbackImageResponse();
    }
    return new NextResponse(new Uint8Array(optimized.buffer), {
      status: 200,
      headers: {
        "Content-Type": optimized.contentType,
        "Content-Length": String(optimized.buffer.byteLength),
        "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
        "X-Laterbox-Poster-Source": "optimized",
      },
    });
  } catch {
    return fallbackImageResponse();
  }
}
