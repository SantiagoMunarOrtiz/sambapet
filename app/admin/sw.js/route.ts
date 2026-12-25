import { NextResponse } from "next/server";

/**
 * Entrega 4: Hardened Service Worker for `Samba Pet Admin` (`/admin/sw.js`, scope `/admin`)
 * - Controls ONLY `/admin` and `/admin/*` (never controls public storefront or customer APIs).
 * - ZERO private caching: never stores private pages, customer PII, admin snapshots, sessions, QR codes, or secrets.
 * - Offline fail-safe: informs operator when offline that the order cannot be verified (notifications never authorize dispatch).
 * - Handles `push` and `notificationclick` to reuse existing `/admin` window or deep-link to `/admin/orders/[id]`.
 */
const SW_SOURCE = `/* Samba Pet Admin Service Worker v1 — Zero Private Cache */
"use strict";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Purge any historical caches to guarantee zero private data at rest in CacheStorage
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Strictly limit handling to same-origin /admin navigations; never touch public storefront or API routes
  if (url.origin !== self.location.origin) return;
  const isAdminRoute = url.pathname === "/admin" || url.pathname.startsWith("/admin/");
  if (!isAdminRoute || req.mode !== "navigate") return;

  event.respondWith(
    fetch(req, { cache: "no-store" }).catch(() => {
      const offlineHtml = [
        "<!DOCTYPE html><html lang='es'><head><meta charset='utf-8'/>",
        "<meta name='viewport' content='width=device-width,initial-scale=1'/>",
        "<title>Samba Pet Admin · Sin conexión</title></head>",
        "<body style='margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#192B46;color:#FFF8F0;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center;'>",
        "<div style='max-width:420px;background:#111E33;border:1px solid rgba(255,255,255,0.16);border-radius:18px;padding:28px;'>",
        "<div style='font-size:11px;font-weight:700;color:#E2A856;letter-spacing:0.1em;text-transform:uppercase;'>SAMBA PET ADMIN · MODO SEGURO</div>",
        "<h1 style='font-size:19px;margin:12px 0 10px;color:#FFFFFF;'>Sin conexión para verificar el pedido</h1>",
        "<p style='font-size:13px;line-height:1.55;color:#CBD5E1;margin:0 0 18px;'>Tu teléfono no tiene conexión a Internet en este momento. Por seguridad, ninguna página privada ni dato de cliente se guarda en caché, y el contenido de una notificación nunca autoriza un despacho.</p>",
        "<button onclick='location.reload()' style='background:#B94417;color:#FFFFFF;border:0;border-radius:12px;padding:11px 20px;font-weight:700;font-size:13px;cursor:pointer;'>Reintentar conexión</button>",
        "</div></body></html>"
      ].join("");
      return new Response(offlineHtml, {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store, no-cache, must-revalidate"
        }
      });
    })
  );
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Samba Pet Admin · Nueva venta confirmada",
    body: "Abre el pedido para consultar los detalles.",
    tag: "spet-sale-alert",
    targetUrl: "/admin",
    icon: "/brand/icon-512.png",
    badge: "/brand/apple-icon.png"
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" ? parsed.title : payload.title,
          body: typeof parsed.body === "string" ? parsed.body : payload.body,
          tag: typeof parsed.tag === "string" ? parsed.tag : payload.tag,
          targetUrl:
            typeof parsed.targetUrl === "string" &&
            parsed.targetUrl.startsWith("/admin") &&
            !parsed.targetUrl.startsWith("//")
              ? parsed.targetUrl
              : "/admin",
          icon: typeof parsed.icon === "string" ? parsed.icon : payload.icon,
          badge: typeof parsed.badge === "string" ? parsed.badge : payload.badge
        };
      }
    } catch {
      // Keep safe default private payload
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      renotify: false,
      icon: payload.icon,
      badge: payload.badge,
      data: {
        targetUrl: payload.targetUrl
      }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawTarget =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.targetUrl === "string"
      ? event.notification.data.targetUrl
      : "/admin";

  const safePath =
    rawTarget.startsWith("/admin") && !rawTarget.startsWith("//")
      ? rawTarget
      : "/admin";
  const destinationUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true
      });
      for (const client of windowClients) {
        try {
          const clientUrl = new URL(client.url);
          if (
            clientUrl.origin === self.location.origin &&
            (clientUrl.pathname === "/admin" || clientUrl.pathname.startsWith("/admin/"))
          ) {
            if ("navigate" in client) {
              await client.navigate(destinationUrl);
            }
            if ("focus" in client) {
              return client.focus();
            }
          }
        } catch {
          // Ignore malformed client URL
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(destinationUrl);
      }
    })()
  );
});
`;

export async function GET() {
  return new NextResponse(SW_SOURCE, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Service-Worker-Allowed": "/admin",
      "Cache-Control": "private, no-store, no-cache, must-revalidate",
    },
  });
}
