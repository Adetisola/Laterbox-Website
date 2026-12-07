import { NextRequest, NextResponse } from "next/server";
import { fetchMovieSuggestions } from "@/lib/movies-server";
import {
  authenticateWebGuestRequest,
  GuestAuthError,
} from "@/lib/web-guest-auth";

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
  if (!q) {
    return NextResponse.json({ suggestions: [] });
  }
  try {
    const guestSession = await authenticateWebGuestRequest(
      request.headers,
      "catalogue"
    );
    const suggestions = await fetchMovieSuggestions(q, guestSession);
    return NextResponse.json(
      { suggestions },
      { headers: { "Cache-Control": "private, max-age=60" } }
    );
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
    return NextResponse.json({ suggestions: [] });
  }
}
