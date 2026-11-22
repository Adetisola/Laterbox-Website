import type { Metadata } from "next";
import {
  generateSharedTitlePageMetadata,
  renderSharedTitlePage,
} from "@/components/SharedTitleRouteView";
import { validateSharedTitleParams } from "@/lib/shared-title";

interface SeriesSharePageProps {
  params: Promise<{ provider: string; id: string }>;
}

export async function generateMetadata({
  params,
}: SeriesSharePageProps): Promise<Metadata> {
  const { provider, id } = await params;
  const validated = validateSharedTitleParams("series", provider, id);
  return generateSharedTitlePageMetadata(validated, "series");
}

export default async function SeriesShareFallbackPage({
  params,
}: SeriesSharePageProps) {
  const { provider, id } = await params;
  const validated = validateSharedTitleParams("series", provider, id);
  return renderSharedTitlePage(validated);
}
