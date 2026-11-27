import type { Metadata } from "next";
import {
  generateSharedTitlePageMetadata,
  renderSharedTitlePage,
  resolveSharedTitleSegments,
} from "@/components/SharedTitleRouteView";

interface SeriesShareRouteProps {
  params: Promise<{ segments: string[] }>;
}

export async function generateMetadata({
  params,
}: SeriesShareRouteProps): Promise<Metadata> {
  const { segments } = await params;
  const validated = resolveSharedTitleSegments("series", segments);
  return generateSharedTitlePageMetadata(validated, "series");
}

export default async function SeriesSharePage({ params }: SeriesShareRouteProps) {
  const { segments } = await params;
  const validated = resolveSharedTitleSegments("series", segments);
  return renderSharedTitlePage(validated);
}
