import type { MetadataRoute } from "next";
import { site } from "@/lib/utils/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Samba Pet — Snacks 100 % Naturales y Nutrición para Perros",
    short_name: site.shortName,
    description: site.description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#FFF8F0",
    theme_color: "#192B46",
    lang: "es-CO",
    categories: ["shopping", "pets", "food"],
    icons: [
      {
        src: "/brand/logo.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/brand/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
