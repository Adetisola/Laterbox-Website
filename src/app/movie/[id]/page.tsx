import type { Metadata } from "next";
import {
  generateSharedTitlePageMetadata,
  renderSharedTitlePage,
} from "@/components/SharedTitleRouteView";
import { validateNeutralSharedTitleParams } from "@/lib/shared-title";

interface NeutralMovieSharePageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: NeutralMovieSharePageProps): Promise<Metadata> {
  const { id } = await params;
  const validated = validateNeutralSharedTitleParams("movie", id);
  return generateSharedTitlePageMetadata(validated, "movie");
}

export default async function NeutralMovieSharePage({
  params,
}: NeutralMovieSharePageProps) {
  const { id } = await params;
  const validated = validateNeutralSharedTitleParams("movie", id);
  return renderSharedTitlePage(validated);
}
