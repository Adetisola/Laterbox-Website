import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_AUTH_FENCE_HEADER,
  ADMIN_SESSION_COOKIE_NAME,
  allocateFallbackAuthVersion,
  buildClearNamedCookieHeader,
  buildClearSessionCookieHeader,
  buildSignOutTombstoneCookieHeader,
  buildVersionedSessionCookieHeader,
  getBackendApiBaseUrl,
  isSameOriginMutationAllowed,
  parseAuthFenceHeader,
  parseSessionCookieState,
} from "@/lib/control-centre/bff-helpers";

function isSecureRequest(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol;
  return proto.includes("https");
}

function resolveRequestAuthFence(req: NextRequest) {
  const rawFence = req.headers.get(ADMIN_AUTH_FENCE_HEADER);
  const clientFence = rawFence !== null ? parseAuthFenceHeader(rawFence) : null;
  if (rawFence !== null && clientFence === null) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { detail: "Invalid authentication fence header." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  const cookieState = parseSessionCookieState(req.headers.get("cookie"));
  if (clientFence !== null && clientFence <= cookieState.highestObservedVersion) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          detail: "A newer authentication change has already taken effect.",
          code: "stale_auth_fence",
          currentVersion: cookieState.highestObservedVersion,
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  const authVersion =
    clientFence ?? allocateFallbackAuthVersion(cookieState.highestObservedVersion);

  return {
    ok: true as const,
    cookieState,
    authVersion,
  };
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
      { detail: "Cross-origin session creation rejected." },
      { status: 403 }
    );
  }

  const fence = resolveRequestAuthFence(req);
  if (!fence.ok) {
    return fence.response;
  }
  const { cookieState, authVersion } = fence;

  let body: { idToken?: string; expiresHours?: number };
  try {
    const rawBody = await req.json();
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
    }
    body = rawBody as { idToken?: string; expiresHours?: number };
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";
  if (idToken.length < 20) {
    return NextResponse.json({ detail: "Missing Firebase ID token." }, { status: 400 });
  }

  const expiresHours =
    typeof body.expiresHours === "number" && body.expiresHours >= 1 && body.expiresHours <= 24
      ? Math.floor(body.expiresHours)
      : 8;

  const backendUrl = `${getBackendApiBaseUrl()}/config/v1/admin/session`;
  try {
    const upstream = await fetch(backendUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ idToken, expiresHours }),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json(
        { detail: "Unexpected redirect from Control Plane API during session creation." },
        { status: 502 }
      );
    }

    const rawPayload = await upstream.json().catch(() => ({}));
    const payload =
      rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
        ? (rawPayload as Record<string, unknown>)
        : {};
    if (!upstream.ok) {
      return NextResponse.json(
        { detail: payload.detail || "Administrator authentication failed." },
        { status: upstream.status }
      );
    }

    const sessionCookie = typeof payload.sessionCookie === "string" ? payload.sessionCookie : "";
    const expiresInSeconds =
      typeof payload.expiresInSeconds === "number" &&
      Number.isFinite(payload.expiresInSeconds) &&
      payload.expiresInSeconds > 0
        ? Math.floor(payload.expiresInSeconds)
        : expiresHours * 3600;
    if (!sessionCookie) {
      return NextResponse.json(
        { detail: "Backend did not return a session cookie." },
        { status: 502 }
      );
    }

    const response = NextResponse.json(
      {
        status: "ok",
        admin: payload.admin,
        expiresInSeconds,
        sessionVersion: authVersion,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
    const secure = isSecureRequest(req);
    response.headers.append(
      "Set-Cookie",
      buildVersionedSessionCookieHeader(authVersion, sessionCookie, expiresInSeconds, secure)
    );
    if (cookieState.hasLegacySession) {
      response.headers.append(
        "Set-Cookie",
        buildClearNamedCookieHeader(ADMIN_SESSION_COOKIE_NAME, secure)
      );
    }
    const clearedNames = new Set<string>();
    for (const entry of cookieState.allVersionedCookieNames) {
      if (entry.version < authVersion && !clearedNames.has(entry.name)) {
        clearedNames.add(entry.name);
        response.headers.append(
          "Set-Cookie",
          buildClearNamedCookieHeader(entry.name, secure)
        );
      }
    }
    return response;
  } catch {
    return NextResponse.json(
      { detail: "Control Plane API unreachable during session creation." },
      { status: 502 }
    );
  }
}

export async function DELETE(req: NextRequest) {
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
      { detail: "Cross-origin sign-out rejected." },
      { status: 403 }
    );
  }

  const fence = resolveRequestAuthFence(req);
  if (!fence.ok) {
    return fence.response;
  }
  const { cookieState, authVersion } = fence;
  const sessionCookie = cookieState.sessionCookie;
  const revokeBackend = req.nextUrl.searchParams.get("revoke") === "1";
  let revoked = !revokeBackend;
  let warning: string | undefined;
  if (sessionCookie && revokeBackend) {
    try {
      const upstream = await fetch(`${getBackendApiBaseUrl()}/config/v1/admin/session/revoke`, {
        method: "POST",
        headers: {
          "X-Firebase-Session": sessionCookie,
          Accept: "application/json",
        },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      if (upstream.ok) {
        revoked = true;
      } else {
        revoked = false;
        warning = "Signed out of this browser, but global session revocation failed on the backend.";
      }
    } catch {
      revoked = false;
      warning = "Signed out of this browser, but the backend could not be reached to revoke other sessions.";
    }
  }

  const response = NextResponse.json(
    warning
      ? { status: "signed_out", revoked, warning, sessionVersion: authVersion }
      : { status: "signed_out", revoked, sessionVersion: authVersion },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
  const secure = isSecureRequest(req);
  response.headers.append(
    "Set-Cookie",
    buildSignOutTombstoneCookieHeader(authVersion, secure)
  );
  response.headers.append(
    "Set-Cookie",
    buildClearSessionCookieHeader(secure)
  );
  const clearedNames = new Set<string>();
  for (const entry of cookieState.allVersionedCookieNames) {
    if (entry.version < authVersion && !clearedNames.has(entry.name)) {
      clearedNames.add(entry.name);
      response.headers.append(
        "Set-Cookie",
        buildClearNamedCookieHeader(entry.name, secure)
      );
    }
  }
  return response;
}
