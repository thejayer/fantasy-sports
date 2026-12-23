import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Strictly Jayers",
    short_name: "Jayers",
    description: "Fantasy leagues and member hub for Strictly Jayers.",
    start_url: "/",
    display: "standalone",
    background_color: "#07080b",
    theme_color: "#ec3013",
    lang: "en",
  };
}
