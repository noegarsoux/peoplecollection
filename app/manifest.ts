import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "People Collection",
    short_name: "People",
    description: "Le jeu de cartes de tes potes.",
    start_url: "/",
    display: "standalone",
    background_color: "#140a0a",
    theme_color: "#ff3b2f",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
