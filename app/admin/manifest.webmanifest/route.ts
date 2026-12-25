import { NextResponse } from "next/server";

/**
 * Entrega 4: Installable Administrative Web App Manifest (`Samba Pet Admin`)
 * Scoped strictly to `/admin` so the public customer storefront (`app/manifest.ts`) remains separate.
 */
export async function GET() {
  const manifest = {
    id: "/admin?pwa=samba-pet-admin-v1",
    name: "Samba Pet Admin",
    short_name: "Samba Admin",
    description:
      "Centro de operaciones, inventario canino, pedidos y alertas de ventas confirmadas de SAMBA PET S.A.S.",
    start_url: "/admin",
    scope: "/admin",
    display: "standalone",
    orientation: "portrait",
    background_color: "#192B46",
    theme_color: "#192B46",
    lang: "es-CO",
    categories: ["business", "productivity"],
    icons: [
      {
        src: "/brand/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };

  return NextResponse.json(manifest, {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "private, no-cache, must-revalidate",
    },
  });
}
