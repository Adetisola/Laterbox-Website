import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  // Control Centre is private and disallowed in robots.txt; return an empty sitemap on this branch.
  return [];
}
