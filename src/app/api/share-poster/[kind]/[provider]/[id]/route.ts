import { NextRequest, NextResponse } from "next/server";
import {
  isPublicHttpsImageUrl,
  resolveSharedTitleMetadata,
  validateSharedTitleParams,
  type SharedMediaKind,
} from "@/lib/shared-title";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = /^image\/(jpe?g|png|webp|avif|gif)(?:;|$)/i;
const DEFAULT_SITE_URL =
  (process.env.NEXT_PUBLIC_SITE_URL || "https://laterbox-website.vercel.app").replace(/\/+$/, "");

function parseMediaKind(raw: string): SharedMediaKind | null {
  const clean = raw.trim().toLowerCase();
  if (clean === "movie" || clean === "series") return clean;
  return null;
}

function fallbackRedirect(request: NextRequest): NextResponse {
  const target = new URL("/screenshots/Laterbox_inbox_link_cards.png", request.url);
  return NextResponse.redirect(target, {
    status: 307,
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}

async function fetchSafeRemoteImage(initialUrl: string): Promise<Response | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= 2; hop += 1) {
    if (!isPublicHttpsImageUrl(currentUrl)) return null;

    const res = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
      headers: {
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
        Referer: "https://moviebox.ph/",
        "User-Agent": "Mozilla/5.0 (compatible; LaterboxPosterProxy/1.0)",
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

  try {
    const meta = await resolveSharedTitleMetadata(parsed, DEFAULT_SITE_URL);
    if (!meta.posterUrl || !isPublicHttpsImageUrl(meta.posterUrl)) {
      return fallbackRedirect(request);
    }

    const upstream = await fetchSafeRemoteImage(meta.posterUrl);
    if (!upstream || !upstream.ok) {
      return fallbackRedirect(request);
    }

    const contentType = upstream.headers.get("content-type")?.trim() || "";
    if (!ALLOWED_IMAGE_MIME.test(contentType)) {
      return fallbackRedirect(request);
    }

    const contentLengthHeader = upstream.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
        return fallbackRedirect(request);
      }
    }

    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
      return fallbackRedirect(request);
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return fallbackRedirect(request);
  }
}
