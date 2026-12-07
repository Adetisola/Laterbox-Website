import { NextRequest, NextResponse } from "next/server";
import { fetchMoviesHomeFeed } from "@/lib/movies-server";
import {
  authenticateWebGuestRequest,
  GuestAuthError,
} from "@/lib/web-guest-auth";

export async function GET(request: NextRequest) {
  try {
    const guestSession = await authenticateWebGuestRequest(
      request.headers,
      "catalogue"
    );
    const feed = await fetchMoviesHomeFeed(guestSession);
    return NextResponse.json(feed, {
      headers: { "Cache-Control": "private, max-age=120" },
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
    return NextResponse.json({ error: "Failed to load home feed" }, { status: 500 });
  }
}
