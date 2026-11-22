import type { Metadata } from "next";
import {
  generateSharedTitlePageMetadata,
  renderSharedTitlePage,
} from "@/components/SharedTitleRouteView";
import { validateNeutralSharedTitleParams } from "@/lib/shared-title";

interface NeutralSeriesSharePageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: NeutralSeriesSharePageProps): Promise<Metadata> {
  const { id } = await params;
  const validated = validateNeutralSharedTitleParams("series", id);
  return generateSharedTitlePageMetadata(validated, "series");
}

export default async function NeutralSeriesSharePage({
  params,
}: NeutralSeriesSharePageProps) {
  const { id } = await params;
  const validated = validateNeutralSharedTitleParams("series", id);
  return renderSharedTitlePage(validated);
}
