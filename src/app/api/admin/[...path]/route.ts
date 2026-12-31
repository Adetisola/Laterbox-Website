import { NextRequest, NextResponse } from "next/server";
import {
  buildClearSessionCookieHeader,
  extractSessionCookie,
  getBackendApiBaseUrl,
  isSameOriginMutationAllowed,
  isUpstreamTimeoutError,
  parseUpstreamAdminJsonResponse,
  readStreamBytesWithLimit,
  resolveAllowedAdminProxyPath,
  resolveUpstreamAdminPath,
} from "@/lib/control-centre/bff-helpers";

export const maxDuration = 60;

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const targetPath = resolveAllowedAdminProxyPath(path);
  if (!targetPath) {
    return NextResponse.json({ detail: "Unsupported admin API route." }, { status: 404 });
  }

  const method = req.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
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
  }

  const sessionCookie = extractSessionCookie(req.headers.get("cookie"));
  if (!sessionCookie) {
    return NextResponse.json(
      { detail: "Administrator session required." },
      { status: 401 }
    );
  }

  const search = req.nextUrl.search || "";
  const upstreamUrl = `${getBackendApiBaseUrl()}${resolveUpstreamAdminPath(targetPath)}${search}`;

  const headers: Record<string, string> = {
    "X-Firebase-Session": sessionCookie,
    Accept: "application/json",
  };

  let body: string | undefined;
  if (method === "POST" || method === "PUT" || method === "PATCH") {
    headers["Content-Type"] = "application/json";
    const MAX_PROXY_BODY_BYTES = 512 * 1024;
    const readResult = await readStreamBytesWithLimit(
      req.headers.get("content-length"),
      req.body,
      MAX_PROXY_BODY_BYTES
    );
    if (!readResult.ok) {
      if (readResult.reason === "too_large") {
        return NextResponse.json(
          { detail: "Request payload exceeds the 512 KB proxy limit." },
          { status: 413 }
        );
      }
      return NextResponse.json(
        { detail: "Request was interrupted while reading the payload. Please try again." },
        { status: 400 }
      );
    }
    body = Buffer.from(readResult.bytes).toString("utf8");
  }

  try {
    const upstream = await fetch(upstreamUrl, {
      method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(45_000),
    });

    if (upstream.status >= 300 && upstream.status < 400 && upstream.status !== 304) {
      return NextResponse.json(
        { detail: "Unexpected redirect from Laterbox Control Plane API." },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    const responseHeaders: Record<string, string> = {
      "Cache-Control": "no-store",
    };
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter) {
      responseHeaders["Retry-After"] = retryAfter;
    }

    if (upstream.status === 204 || upstream.status === 205 || upstream.status === 304) {
      return new NextResponse(null, {
        status: upstream.status,
        headers: responseHeaders,
      });
    }

    const text = await upstream.text();
    const parsed = parseUpstreamAdminJsonResponse(upstream.status, text);
    if (!parsed.ok) {
      return NextResponse.json(parsed.body, {
        status: parsed.status,
        headers: responseHeaders,
      });
    }

    const res = NextResponse.json(parsed.body, {
      status: upstream.status,
      headers: responseHeaders,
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
      const timeoutMsg =
        method === "GET" || method === "HEAD"
          ? "The Control Plane backend timed out while loading this data. Please try again in a moment."
          : "The Control Plane backend timed out before responding. If you were publishing or rolling back, reload the workspace to confirm whether the change succeeded before retrying.";
      return NextResponse.json(
        {
          detail: {
            code: "gateway_timeout",
            message: timeoutMsg,
          },
        },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { detail: "Unable to reach Laterbox Control Plane API." },
      { status: 502 }
    );
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(req, context);
}
