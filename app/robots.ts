import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/utils/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/cart", "/account"],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
