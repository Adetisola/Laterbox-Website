import type { Metadata } from "next";
import {
  generateSharedTitlePageMetadata,
  renderSharedTitlePage,
} from "@/components/SharedTitleRouteView";
import { validateSharedTitleParams } from "@/lib/shared-title";

interface MovieSharePageProps {
  params: Promise<{ provider: string; id: string }>;
}

export async function generateMetadata({
  params,
}: MovieSharePageProps): Promise<Metadata> {
  const { provider, id } = await params;
  const validated = validateSharedTitleParams("movie", provider, id);
  return generateSharedTitlePageMetadata(validated, "movie");
}

export default async function MovieShareFallbackPage({
  params,
}: MovieSharePageProps) {
  const { provider, id } = await params;
  const validated = validateSharedTitleParams("movie", provider, id);
  return renderSharedTitlePage(validated);
}
