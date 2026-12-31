import { NextRequest, NextResponse } from "next/server";
import {
  buildSessionCookieHeader,
  getBackendApiBaseUrl,
  isSameOriginMutationAllowed,
  mapFirebaseSignInRestError,
} from "@/lib/control-centre/bff-helpers";

function isSecureRequest(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol;
  return proto.includes("https");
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
      { detail: "Cross-origin login request rejected." },
      { status: 403 }
    );
  }

  let body: { email?: string; password?: string; expiresHours?: number };
  try {
    const rawBody = await req.json();
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
    }
    body = rawBody as { email?: string; password?: string; expiresHours?: number };
  } catch {
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) {
    return NextResponse.json(
      { detail: "Email and password are required." },
      { status: 400 }
    );
  }

  const expiresHours =
    typeof body.expiresHours === "number" && body.expiresHours >= 1 && body.expiresHours <= 24
      ? Math.floor(body.expiresHours)
      : 8;

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ?? "";
  if (!apiKey) {
    return NextResponse.json(
      { detail: "Firebase Web API key is not configured on the server." },
      { status: 503 }
    );
  }

  let idToken = "";
  try {
    const firebaseRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email,
          password,
          returnSecureToken: true,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    );

    const firebasePayload = await firebaseRes.json().catch(() => ({}));
    if (!firebaseRes.ok) {
      const rawError =
        firebasePayload && typeof firebasePayload === "object" && "error" in firebasePayload
          ? String((firebasePayload.error as { message?: unknown })?.message || "")
          : "";
      const mapped = mapFirebaseSignInRestError(rawError);
      return NextResponse.json({ detail: mapped.message }, { status: mapped.status });
    }

    idToken =
      firebasePayload && typeof firebasePayload === "object" && "idToken" in firebasePayload
        ? String(firebasePayload.idToken || "").trim()
        : "";
    if (!idToken) {
      return NextResponse.json(
        { detail: "Authentication provider did not return a session token." },
        { status: 502 }
      );
    }
  } catch {
    return NextResponse.json(
      { detail: "Unable to reach Firebase Authentication from Control Centre server." },
      { status: 502 }
    );
  }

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
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
    response.headers.set(
      "Set-Cookie",
      buildSessionCookieHeader(sessionCookie, expiresInSeconds, isSecureRequest(req))
    );
    return response;
  } catch {
    return NextResponse.json(
      { detail: "Control Plane API unreachable during session creation." },
      { status: 502 }
    );
  }
}
