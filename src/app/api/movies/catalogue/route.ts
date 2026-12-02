import { NextRequest, NextResponse } from "next/server";
import { fetchMoviesCatalogue } from "@/lib/movies-server";
import type { CatalogueSort, MediaKind } from "@/lib/movies-types";

const VALID_KINDS = new Set<string>(["all", "movie", "tv_series", "short_drama"]);
const VALID_SORTS = new Set<string>(["popular", "top_rated", "newest"]);

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const rawKind = (sp.get("kind") || "all").toLowerCase();
  const kind = (VALID_KINDS.has(rawKind) ? rawKind : "all") as MediaKind | "all";
  const rawSort = (sp.get("sort") || "popular").toLowerCase();
  const sort = (VALID_SORTS.has(rawSort) ? rawSort : "popular") as CatalogueSort;
  const genre = (sp.get("genre") || "").slice(0, 48);
  const q = (sp.get("q") || "").slice(0, 100);
  const pageRaw = Number(sp.get("page") || "1");
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.min(50, Math.floor(pageRaw)) : 1;

  const result = await fetchMoviesCatalogue({ kind, sort, genre, q, page });
  return NextResponse.json(
    {
      items: result.items,
      total: result.items.length,
      sourceBadge: result.sourceBadge,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
      },
    }
  );
}
