import { NextRequest, NextResponse } from "next/server";
import {
  buildClearSessionCookieHeader,
  extractSessionCookie,
  getBackendApiBaseUrl,
  isSameOriginMutationAllowed,
  isUpstreamTimeoutError,
} from "@/lib/control-centre/bff-helpers";

const ASSET_ID_RE = /^hero_[a-f0-9]{16,32}$/;
const MAX_UPLOAD_BYTES = 650 * 1024;
const MAX_MULTIPART_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;
const MAX_HERO_DOWNLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export const maxDuration = 60;

async function readResponseBytesWithLimit(
  response: Response,
  maxBytes: number
): Promise<Uint8Array | null> {
  const rawContentLen = response.headers.get("content-length");
  if (rawContentLen) {
    const contentLen = Number(rawContentLen);
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      return null;
    }
  }
  if (!response.body) {
    return new Uint8Array(0);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes);
}

async function readRequestBytesWithLimit(
  req: NextRequest,
  maxBytes: number
): Promise<Uint8Array | null> {
  const rawContentLen = req.headers.get("content-length");
  if (rawContentLen) {
    const contentLen = Number(rawContentLen);
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      return null;
    }
  }
  if (!req.body) {
    return new Uint8Array(0);
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes);
}

export async function POST(req: NextRequest) {
  if (
    !isSameOriginMutationAllowed({
      origin: req.headers.get("origin"),
      host: req.headers.get("host"),
      referer: req.headers.get("referer"),
      forwardedProto: req.headers.get("x-forwarded-proto"),
      protocol: req.nextUrl.protocol,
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

  const boundedBody = await readRequestBytesWithLimit(req, MAX_MULTIPART_REQUEST_BYTES);
  if (boundedBody === null) {
    return NextResponse.json(
      { detail: "Image file size must be 650 KB or smaller." },
      { status: 413 }
    );
  }

  let formData: FormData;
  try {
    const contentType = req.headers.get("content-type") || "";
    formData = await new Response(boundedBody as unknown as BodyInit, {
      headers: contentType ? { "content-type": contentType } : {},
    }).formData();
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

  const normalizedType = (file.type || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(normalizedType)) {
    return NextResponse.json(
      { detail: "Only PNG, JPEG, and WebP images are supported." },
      { status: 415 }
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
    const uploadHeaders: Record<string, string> = {
      "X-Firebase-Session": sessionCookie,
      Accept: "application/json",
      "Content-Type": normalizedType,
    };
    if (file.name && file.name.trim().length > 0) {
      uploadHeaders["X-Asset-Filename"] = encodeURIComponent(file.name);
    }
    const upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers: uploadHeaders,
      body: bytes,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(45_000),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json(
        { detail: "Unexpected redirect from Laterbox Control Plane API." },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (upstream.status === 204 || upstream.status === 205) {
      return new NextResponse(null, {
        status: upstream.status,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const text = await upstream.text();
    let jsonBody: unknown = null;
    let invalidJson = false;
    try {
      jsonBody = text ? JSON.parse(text) : {};
    } catch {
      invalidJson = true;
      jsonBody = {
        detail:
          upstream.status >= 500
            ? "The Control Plane backend returned an unexpected error."
            : "Unexpected backend response.",
      };
    }

    const res = NextResponse.json(jsonBody, {
      status: invalidJson && upstream.status >= 200 && upstream.status < 300 ? 502 : upstream.status,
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
  } catch (err) {
    if (isUpstreamTimeoutError(err)) {
      return NextResponse.json(
        {
          detail: {
            code: "gateway_timeout",
            message: "Timed out uploading hero image to Laterbox Control Plane API.",
          },
        },
        { status: 504 }
      );
    }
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
      redirect: "manual",
      signal: AbortSignal.timeout(45_000),
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json(
        { detail: "Unexpected redirect while loading hero graphic." },
        { status: 502 }
      );
    }
    if (!upstream.ok) {
      return NextResponse.json(
        { detail: "Hero graphic could not be loaded." },
        { status: upstream.status }
      );
    }
    const rawContentType = (upstream.headers.get("content-type") || "image/png")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const contentType = ALLOWED_IMAGE_TYPES.has(rawContentType)
      ? rawContentType
      : "application/octet-stream";
    const buffer = await readResponseBytesWithLimit(upstream, MAX_HERO_DOWNLOAD_BYTES);
    if (!buffer) {
      return NextResponse.json(
        { detail: "Hero graphic exceeds maximum supported size." },
        { status: 502 }
      );
    }
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (isUpstreamTimeoutError(err)) {
      return NextResponse.json(
        {
          detail: {
            code: "gateway_timeout",
            message: "Timed out loading hero graphic.",
          },
        },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { detail: "Unable to load hero graphic." },
      { status: 502 }
    );
  }
}
