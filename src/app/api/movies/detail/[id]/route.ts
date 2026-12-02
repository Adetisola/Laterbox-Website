import { NextRequest, NextResponse } from "next/server";
import { fetchMovieDetails } from "@/lib/movies-server";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cleanId = decodeURIComponent(id).trim();
  if (!cleanId || cleanId.length > 120) {
    return NextResponse.json({ error: "Invalid title id" }, { status: 400 });
  }

  const detail = await fetchMovieDetails(cleanId);
  if (!detail) {
    return NextResponse.json({ error: "Title not found" }, { status: 404 });
  }
  return NextResponse.json(detail, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
