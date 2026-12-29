import { NextRequest, NextResponse } from "next/server";
import {
  callUpstreamInboxResolver,
  validateUrlMatchesPlatform,
  type InboxResolverPlatform,
} from "@/lib/inbox-resolver-server";
import {
  authenticateWebGuestRequest,
  GuestAuthError,
} from "@/lib/web-guest-auth";

const ALLOWED_PLATFORMS = new Set<string>(["twitter", "instagram", "spotify"]);

function errorJson(err: GuestAuthError) {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (err.retryAfterSeconds) {
    headers["Retry-After"] = String(err.retryAfterSeconds);
  }
  return NextResponse.json(
    { code: err.code, error: err.message },
    { status: err.status, headers }
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ platform: string }> }
) {
  const { platform: rawPlatform } = await context.params;
  const platform = rawPlatform.trim().toLowerCase();
  if (!ALLOWED_PLATFORMS.has(platform)) {
    return NextResponse.json(
      { code: "unsupported_platform", error: "Unsupported Inbox resolver platform." },
      { status: 400 }
    );
  }

  let guestSession;
  try {
    guestSession = await authenticateWebGuestRequest(request.headers, "inbox", {
      requireTokenWhenConfigured: true,
    });
  } catch (err) {
    if (err instanceof GuestAuthError) return errorJson(err);
    return NextResponse.json({ error: "Authentication failed" }, { status: 401 });
  }

  if (!guestSession) {
    return NextResponse.json(
      {
        code: "firebase_not_configured",
        error:
          "Firebase Web SDK guest authentication is not configured (NEXT_PUBLIC_FIREBASE_API_KEY).",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawUrl =
    body && typeof body === "object" && "url" in body
      ? String((body as { url: unknown }).url ?? "")
      : "";
  const validated = validateUrlMatchesPlatform(
    rawUrl,
    platform as InboxResolverPlatform
  );
  if (!validated) {
    return NextResponse.json(
      {
        code: "invalid_platform_url",
        error: `URL does not match allowed ${platform} hosts.`,
      },
      { status: 400 }
    );
  }

  try {
    const outcome = await callUpstreamInboxResolver(
      platform as InboxResolverPlatform,
      validated,
      guestSession
    );
    if (outcome.status === 404) {
      if (outcome.unsupportedPayload) {
        return NextResponse.json(
          {
            ok: false,
            detail: outcome.detail,
            resolved: outcome.unsupportedPayload,
          },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }
      return NextResponse.json(
        { detail: outcome.detail },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      {
        ok: true,
        resolved: outcome.payload,
        extracted: outcome.preview,
      },
      {
        headers: {
          "Cache-Control": outcome.cacheable
            ? "private, max-age=120"
            : "no-store",
        },
      }
    );
  } catch (err) {
    if (err instanceof GuestAuthError) return errorJson(err);
    return NextResponse.json(
      { error: "Upstream resolution failed" },
      { status: 502 }
    );
  }
}
