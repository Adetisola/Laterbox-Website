import { NextRequest } from "next/server";
import { isSafePublicMediaUrl, verifyProxyToken } from "@/lib/movies-server";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const token = sp.get("token") || "";
  const asDownload = sp.get("download") === "1";

  const verified = verifyProxyToken(token);
  if (!verified || !isSafePublicMediaUrl(verified.url)) {
    return new Response("Invalid or expired stream token", { status: 403 });
  }

  const upstreamHeaders: Record<string, string> = {
    "User-Agent": "LaterboxWeb/1.0",
  };
  if (verified.headers) {
    for (const [k, v] of Object.entries(verified.headers)) {
      const lower = k.toLowerCase();
      if (lower === "referer" || lower === "origin" || lower === "cookie") {
        upstreamHeaders[k] = v;
      }
    }
  }
  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    upstreamHeaders["Range"] = rangeHeader;
  }

  try {
    const upstreamRes = await fetch(verified.url, {
      headers: upstreamHeaders,
      redirect: "follow",
      signal: AbortSignal.timeout(25000),
    });

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return new Response("Upstream media unavailable", {
        status: upstreamRes.status === 404 ? 404 : 502,
      });
    }

    const outHeaders = new Headers();
    const passthroughHeaders = [
      "content-type",
      "content-length",
      "content-range",
      "accept-ranges",
      "etag",
      "last-modified",
    ];
    for (const key of passthroughHeaders) {
      const val = upstreamRes.headers.get(key);
      if (val) outHeaders.set(key, val);
    }
    if (!outHeaders.has("accept-ranges")) {
      outHeaders.set("accept-ranges", "bytes");
    }
    if (asDownload) {
      const safeName = (verified.filename || "laterbox-media.mp4").replace(
        /[^A-Za-z0-9._-]/g,
        "_"
      );
      outHeaders.set(
        "Content-Disposition",
        `attachment; filename="${safeName}"`
      );
    }
    outHeaders.set("Cache-Control", "private, max-age=1800");

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: outHeaders,
    });
  } catch {
    return new Response("Failed to reach upstream media", { status: 502 });
  }
}
