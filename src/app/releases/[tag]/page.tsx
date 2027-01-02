import { permanentRedirect } from "next/navigation";

export default async function ControlCentreReleaseRedirect({
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const { tag } = await params;
  const trimmed = tag.trim();
  if (!trimmed || trimmed.length > 128 || /[\\/\s]|\.\./.test(trimmed)) {
    permanentRedirect("https://laterbox.xyz/changelog");
  }
  permanentRedirect(`https://laterbox.xyz/releases/${encodeURIComponent(trimmed)}`);
}
