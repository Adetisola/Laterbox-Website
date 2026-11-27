import type { Metadata } from "next";
import {
  generateSharedTitlePageMetadata,
  renderSharedTitlePage,
  resolveSharedTitleSegments,
} from "@/components/SharedTitleRouteView";

interface MovieShareRouteProps {
  params: Promise<{ segments: string[] }>;
}

export async function generateMetadata({
  params,
}: MovieShareRouteProps): Promise<Metadata> {
  const { segments } = await params;
  const validated = resolveSharedTitleSegments("movie", segments);
  return generateSharedTitlePageMetadata(validated, "movie");
}

export default async function MovieSharePage({ params }: MovieShareRouteProps) {
  const { segments } = await params;
  const validated = resolveSharedTitleSegments("movie", segments);
  return renderSharedTitlePage(validated);
}
