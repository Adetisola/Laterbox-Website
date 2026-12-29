import { NextRequest, NextResponse } from "next/server";
import { fetchMovieDetails } from "@/lib/movies-server";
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
      "catalogue"
    );
    const detail = await fetchMovieDetails(cleanId, guestSession);
    if (!detail) {
      return NextResponse.json({ error: "Title not found" }, { status: 404 });
    }
    return NextResponse.json(detail, {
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
    return NextResponse.json({ error: "Failed to load details" }, { status: 500 });
  }
}
