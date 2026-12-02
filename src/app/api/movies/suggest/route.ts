import { NextRequest, NextResponse } from "next/server";
import { fetchMovieSuggestions } from "@/lib/movies-server";

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
  if (!q) {
    return NextResponse.json({ suggestions: [] });
  }
  const suggestions = await fetchMovieSuggestions(q);
  return NextResponse.json(
    { suggestions },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=180",
      },
    }
  );
}
