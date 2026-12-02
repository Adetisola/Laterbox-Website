import type { MetadataRoute } from "next";
import { fetchSitemapReleaseEntries, getSiteBaseUrl } from "@/lib/releases";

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
      url: `${baseUrl}/movies`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/inbox`,
      changeFrequency: "weekly",
      priority: 0.85,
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
    entries.push({
      url: `${baseUrl}/releases/${rel.tagName}`,
      lastModified: rel.publishedAt ? new Date(rel.publishedAt) : undefined,
      changeFrequency: "monthly",
      priority: 0.6,
    });
  }

  return entries;
}
