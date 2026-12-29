import { NextRequest, NextResponse } from "next/server";
import { resolveMoviePlayback } from "@/lib/movies-server";
import type { MediaKind } from "@/lib/movies-types";
import {
  authenticateWebGuestRequest,
  GuestAuthError,
} from "@/lib/web-guest-auth";

const SAFE_ID_RE = /^[A-Za-z0-9._:-]{1,120}$/;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let cleanId = "";
  try {
    cleanId = decodeURIComponent(id).trim();
  } catch {
    return NextResponse.json({ error: "Invalid title id" }, { status: 400 });
  }
  if (!cleanId || cleanId === "." || cleanId.includes("..") || !SAFE_ID_RE.test(cleanId)) {
    return NextResponse.json({ error: "Invalid title id" }, { status: 400 });
  }

  try {
    const guestSession = await authenticateWebGuestRequest(
      request.headers,
      "stream"
    );
    const sp = request.nextUrl.searchParams;
    const rawKind = sp.get("kind");
    const kind: MediaKind | undefined =
      rawKind === "movie" || rawKind === "tv_series" || rawKind === "short_drama"
        ? rawKind
        : undefined;
    const parsedSeason = Math.floor(Number(sp.get("season") || "1"));
    const season = Number.isFinite(parsedSeason)
      ? Math.max(1, Math.min(200, parsedSeason))
      : 1;
    const parsedEpisode = Math.floor(Number(sp.get("episode") || "1"));
    const episode = Number.isFinite(parsedEpisode)
      ? Math.max(1, Math.min(2000, parsedEpisode))
      : 1;
    const detailPath = sp.get("detailPath");

    const resolved = await resolveMoviePlayback(
      { id: cleanId, kind, season, episode, detailPath },
      guestSession
    );

    if (!resolved) {
      return NextResponse.json(
        { available: false, error: "Playback sources unavailable" },
        { status: 404 }
      );
    }

    return NextResponse.json(resolved, {
      headers: { "Cache-Control": "private, no-store" },
    });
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
    return NextResponse.json(
      { available: false, error: "Failed to resolve playback" },
      { status: 500 }
    );
  }
}
