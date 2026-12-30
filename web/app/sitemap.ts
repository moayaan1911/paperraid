import type { MetadataRoute } from "next";

const SITE = "https://paperraid.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${SITE}/`,
      lastModified: new Date("2026-12-30"),
      changeFrequency: "monthly",
      priority: 1,
    },
  ];
}
