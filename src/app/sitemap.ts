import type { MetadataRoute } from "next";
import {
  buildReleaseDetailPath,
  fetchSitemapReleaseEntries,
  getSiteBaseUrl,
  isValidReleaseTag,
} from "../lib/releases.ts";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteBaseUrl();
  const entries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/installing`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/changelog`,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/privacy`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/terms`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  const entriesList = await fetchSitemapReleaseEntries(50);
  for (const rel of entriesList) {
    if (!isValidReleaseTag(rel.tagName)) continue;
    const parsedDate = rel.publishedAt ? new Date(rel.publishedAt) : null;
    entries.push({
      url: `${baseUrl}${buildReleaseDetailPath(rel.tagName)}`,
      lastModified:
        parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined,
      changeFrequency: "monthly",
      priority: 0.6,
    });
  }

  return entries;
}
