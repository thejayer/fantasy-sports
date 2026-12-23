import type { MetadataRoute } from "next";

/** Member pages stay out of the sitemap; the apex is allowlisted. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [];
}
