import { NextRequest, NextResponse } from "next/server";
import { fetchPinnedPublicUrl } from "@/lib/pinned-public-fetch";
import {
  getOptimizedFallbackPoster,
  MAX_UPSTREAM_POSTER_BYTES,
  OG_ABSOLUTE_MAX_BYTES,
  optimizePosterToOgJpeg,
} from "@/lib/share-poster-optimizer";
import {
  isHotlinkSensitivePosterHost,
  isPublicHttpsImageUrl,
} from "@/lib/shared-title";
import {
  fetchWatchPartyPreviewResult,
  validateWatchPartyToken,
} from "@/lib/watch-party";

export const runtime = "nodejs";

const ALLOWED_IMAGE_MIME = /^image\/(jpe?g|png|webp|avif|gif)(?:;|$)/i;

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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
): Promise<NextResponse> {
  const { token: rawToken } = await context.params;
  const validToken = validateWatchPartyToken(rawToken);
  if (!validToken) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (request.nextUrl.searchParams.get("fallback") === "1") {
    return fallbackImageResponse();
  }

  try {
    const result = await fetchWatchPartyPreviewResult(validToken);
    if (
      result.status !== "ok" ||
      !result.preview.poster_url ||
      !isPublicHttpsImageUrl(result.preview.poster_url)
    ) {
      return fallbackImageResponse();
    }

    const requestHeaders: Record<string, string> = {
      Accept: "image/jpeg,image/png,image/webp,image/avif,image/gif,*/*;q=0.5",
      "User-Agent": "Mozilla/5.0 (compatible; LaterboxPosterProxy/2.0)",
    };
    if (isHotlinkSensitivePosterHost(result.preview.poster_url)) {
      requestHeaders.Referer = "https://moviebox.ph/";
    }

    const upstream = await fetchPinnedPublicUrl(result.preview.poster_url, {
      validateUrl: (rawUrl) => (isPublicHttpsImageUrl(rawUrl) ? new URL(rawUrl) : null),
      headers: requestHeaders,
      maxRedirects: 2,
      timeoutMs: 6000,
      maxBytes: MAX_UPSTREAM_POSTER_BYTES,
      truncateAtMaxBytes: false,
      rejectOnOversizeHeader: true,
    });
    if (!upstream || upstream.status < 200 || upstream.status >= 300) {
      return fallbackImageResponse();
    }

    const rawContentType = upstream.headers["content-type"];
    const contentType =
      (Array.isArray(rawContentType) ? rawContentType[0] : rawContentType)?.trim() || "";
    if (!ALLOWED_IMAGE_MIME.test(contentType)) {
      return fallbackImageResponse();
    }

    const rawBytes = upstream.body;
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
