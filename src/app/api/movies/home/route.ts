import { NextResponse } from "next/server";
import { fetchMoviesHomeFeed } from "@/lib/movies-server";

export async function GET() {
  const feed = await fetchMoviesHomeFeed();
  return NextResponse.json(feed, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
