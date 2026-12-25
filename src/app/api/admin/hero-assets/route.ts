import { NextRequest, NextResponse } from "next/server";
import {
  buildClearSessionCookieHeader,
  extractSessionCookie,
  getBackendApiBaseUrl,
  isSameOriginMutationAllowed,
} from "@/lib/control-centre/bff-helpers";

const ASSET_ID_RE = /^hero_[a-f0-9]{16,32}$/;
const MAX_UPLOAD_BYTES = 650 * 1024;

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (
    !isSameOriginMutationAllowed({
      origin: req.headers.get("origin"),
      host: req.headers.get("host"),
      referer: req.headers.get("referer"),
    })
  ) {
    return NextResponse.json(
      { detail: "Cross-origin mutating request rejected." },
      { status: 403 }
    );
  }

  const sessionCookie = extractSessionCookie(req.headers.get("cookie"));
  if (!sessionCookie) {
    return NextResponse.json(
      { detail: "Administrator session required." },
      { status: 401 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { detail: "Invalid multipart upload payload." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { detail: "Please select a PNG, JPEG, or WebP image file." },
      { status: 400 }
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      { detail: "Selected image file is empty." },
      { status: 422 }
    );
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { detail: "Image file size must be 650 KB or smaller." },
      { status: 413 }
    );
  }

  const upstreamUrl = `${getBackendApiBaseUrl()}/config/v1/admin/hero-assets`;
  const bytes = await file.arrayBuffer();

  try {
    const upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "X-Firebase-Session": sessionCookie,
        "Content-Type": file.type || "application/octet-stream",
        "X-Asset-Filename": encodeURIComponent(file.name || "hero-slide.png"),
        Accept: "application/json",
      },
      body: bytes,
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });

    const text = await upstream.text();
    let jsonBody: unknown = null;
    try {
      jsonBody = text ? JSON.parse(text) : {};
    } catch {
      jsonBody = {
        detail:
          upstream.status >= 500
            ? "The Control Plane backend returned an unexpected error."
            : "Unexpected backend response.",
      };
    }

    const res = NextResponse.json(jsonBody, {
      status: upstream.status,
      headers: { "Cache-Control": "no-store" },
    });

    if (upstream.status === 401) {
      const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol;
      res.headers.set(
        "Set-Cookie",
        buildClearSessionCookieHeader(proto.includes("https"))
      );
    }
    return res;
  } catch {
    return NextResponse.json(
      { detail: "Unable to upload hero image to Laterbox Control Plane API." },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest) {
  const sessionCookie = extractSessionCookie(req.headers.get("cookie"));
  if (!sessionCookie) {
    return NextResponse.json(
      { detail: "Administrator session required." },
      { status: 401 }
    );
  }

  const assetId = (req.nextUrl.searchParams.get("assetId") || "").trim();
  if (!ASSET_ID_RE.test(assetId)) {
    return NextResponse.json({ detail: "Invalid asset ID." }, { status: 404 });
  }

  const upstreamUrl = `${getBackendApiBaseUrl()}/config/v1/assets/${assetId}`;
  try {
    const upstream = await fetch(upstreamUrl, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    if (!upstream.ok) {
      const res = NextResponse.json(
        { detail: "Hero graphic could not be loaded." },
        { status: upstream.status }
      );
      if (upstream.status === 401) {
        const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol;
        res.headers.set(
          "Set-Cookie",
          buildClearSessionCookieHeader(proto.includes("https"))
        );
      }
      return res;
    }
    const rawContentType = (upstream.headers.get("content-type") || "image/png")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const allowedImageTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
    const contentType = allowedImageTypes.has(rawContentType) ? rawContentType : "application/octet-stream";
    const buffer = await upstream.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { detail: "Unable to load hero graphic." },
      { status: 502 }
    );
  }
}
