import { NextRequest, NextResponse } from "next/server";
import { fetchMoviesCatalogue } from "@/lib/movies-server";
import type { CatalogueSort, MediaKind } from "@/lib/movies-types";
import {
  authenticateWebGuestRequest,
  GuestAuthError,
} from "@/lib/web-guest-auth";

const VALID_KINDS = new Set<string>(["all", "movie", "tv_series", "short_drama"]);
const VALID_SORTS = new Set<string>(["popular", "top_rated", "newest"]);

export async function GET(request: NextRequest) {
  try {
    const guestSession = await authenticateWebGuestRequest(
      request.headers,
      "catalogue"
    );
    const sp = request.nextUrl.searchParams;
    const rawKind = (sp.get("kind") || "all").toLowerCase();
    const kind = (VALID_KINDS.has(rawKind) ? rawKind : "all") as MediaKind | "all";
    const rawSort = (sp.get("sort") || "popular").toLowerCase();
    const sort = (VALID_SORTS.has(rawSort) ? rawSort : "popular") as CatalogueSort;
    const genre = (sp.get("genre") || "").slice(0, 48);
    const q = (sp.get("q") || "").slice(0, 100);
    const pageRaw = Number(sp.get("page") || "1");
    const page =
      Number.isFinite(pageRaw) && pageRaw > 0
        ? Math.min(50, Math.floor(pageRaw))
        : 1;

    const result = await fetchMoviesCatalogue(
      { kind, sort, genre, q, page },
      guestSession
    );
    return NextResponse.json(
      {
        items: result.items,
        total: result.items.length,
        sourceBadge: result.sourceBadge,
      },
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
    return NextResponse.json({ error: "Failed to load catalogue" }, { status: 500 });
  }
}
