import { NextRequest, NextResponse } from "next/server";
import {
  callUpstreamInboxResolver,
  routeInboxPlatformForUrl,
} from "@/lib/inbox-resolver-server";
import {
  extractMetadataAndReaderFromHtml,
  inferPlatformAndType,
  validatePublicWebUrl,
} from "@/lib/inbox-utils";
import { fetchPinnedPublicUrl } from "@/lib/pinned-public-fetch";
import {
  authenticateWebGuestRequest,
  GuestAuthError,
} from "@/lib/web-guest-auth";

export const runtime = "nodejs";

const MAX_HTML_BYTES = 1_500_000;
const MAX_REDIRECT_HOPS = 5;

export async function POST(request: NextRequest) {
  let guestSession = null;
  try {
    guestSession = await authenticateWebGuestRequest(request.headers, "inbox");
  } catch (err) {
    if (err instanceof GuestAuthError) {
      const headers: Record<string, string> = { "Cache-Control": "no-store" };
      if (err.retryAfterSeconds) {
        headers["Retry-After"] = String(err.retryAfterSeconds);
      }
      return NextResponse.json(
        { code: err.code, error: err.message },
        { status: err.status, headers }
      );
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
  const validated = validatePublicWebUrl(rawUrl);
  if (!validated) {
    return NextResponse.json(
      { error: "Please enter a valid public http/https URL." },
      { status: 400 }
    );
  }

  // Route X/Twitter, Instagram, and Spotify through verified guest /api/inbox/resolve/* when authenticated
  const resolverPlatform = routeInboxPlatformForUrl(validated.toString());
  if (resolverPlatform && guestSession) {
    try {
      const resolved = await callUpstreamInboxResolver(
        resolverPlatform,
        validated,
        guestSession
      );
      if (resolved.status === 200) {
        return NextResponse.json({ ok: true, extracted: resolved.preview });
      }
    } catch (err) {
      if (err instanceof GuestAuthError && (err.status === 401 || err.status === 429 || err.status === 426)) {
        const headers: Record<string, string> = { "Cache-Control": "no-store" };
        if (err.retryAfterSeconds) {
          headers["Retry-After"] = String(err.retryAfterSeconds);
        }
        return NextResponse.json(
          { code: err.code, error: err.message },
          { status: err.status, headers }
        );
      }
      // Fall back to standard HTML metadata extraction below on 404/502
    }
  }

  const fallbackMeta = inferPlatformAndType(validated);

  try {
    const fetched = await fetchPinnedPublicUrl(validated, {
      validateUrl: validatePublicWebUrl,
      headers: {
        "User-Agent": "LaterboxWeb/1.0 (+https://laterbox.xyz)",
        Accept: "text/html,application/xhtml+xml",
      },
      maxRedirects: MAX_REDIRECT_HOPS,
      timeoutMs: 5000,
      maxBytes: MAX_HTML_BYTES,
      truncateAtMaxBytes: true,
    });
    if (!fetched) {
      return NextResponse.json(
        { error: "Unable to safely fetch that URL." },
        { status: 400 }
      );
    }
    const { status, headers: responseHeaders, body: rawBody, finalUrl } = fetched;

    const rawContentType = responseHeaders["content-type"];
    const contentType = Array.isArray(rawContentType)
      ? rawContentType[0] || ""
      : rawContentType || "";
    if (status < 200 || status >= 300 || !contentType.toLowerCase().includes("html")) {
      return NextResponse.json({
        ok: true,
        extracted: {
          url: finalUrl.toString(),
          domain: fallbackMeta.domain,
          platform: fallbackMeta.platform,
          title: `Saved from ${fallbackMeta.domain}`,
          description: finalUrl.toString(),
          thumbnailUrl: null,
          contentType: fallbackMeta.contentType,
          mediaReady: fallbackMeta.mediaReady,
          articleParagraphs: [
            `Saved offline reference to ${finalUrl.toString()}.`,
          ],
          readMinutes: 1,
        },
      });
    }

    const html = Buffer.from(rawBody).toString("utf8");
    const extracted = extractMetadataAndReaderFromHtml(html, finalUrl);

    return NextResponse.json({ ok: true, extracted });
  } catch {
    return NextResponse.json({
      ok: true,
      extracted: {
        url: validated.toString(),
        domain: fallbackMeta.domain,
        platform: fallbackMeta.platform,
        title: `Saved from ${fallbackMeta.domain}`,
        description: validated.toString(),
        thumbnailUrl: null,
        contentType: fallbackMeta.contentType,
        mediaReady: fallbackMeta.mediaReady,
        articleParagraphs: [
          `Saved offline reference to ${validated.toString()}. Open original anytime or add your own notes.`,
        ],
        readMinutes: 1,
      },
    });
  }
}
