import { NextRequest, NextResponse } from "next/server";
import {
  extractMetadataAndReaderFromHtml,
  inferPlatformAndType,
  validatePublicWebUrl,
} from "@/lib/inbox-utils";

const MAX_HTML_BYTES = 1_500_000;

export async function POST(request: NextRequest) {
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

  const fallbackMeta = inferPlatformAndType(validated);

  try {
    const res = await fetch(validated.toString(), {
      headers: {
        "User-Agent": "LaterboxWeb/1.0 (+https://laterbox-website.vercel.app)",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
    });

    const contentType = res.headers.get("content-type") || "";
    if (!res.ok || !contentType.toLowerCase().includes("html")) {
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
            `Saved offline reference to ${validated.toString()}.`,
          ],
          readMinutes: 1,
        },
      });
    }

    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader) {
      while (total < MAX_HTML_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        total += value.byteLength;
      }
    }
    const html = Buffer.concat(chunks).toString("utf8");
    const extracted = extractMetadataAndReaderFromHtml(html, validated);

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
