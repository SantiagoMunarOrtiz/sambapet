"use client";

import { useEffect } from "react";

/**
 * Registers the dedicated `/admin/sw.js` Service Worker scoped strictly to `/admin`
 * without ever requesting notification permission automatically (permission is only
 * requested on an explicit user tap inside Configuración -> Notificaciones).
 */
export function AdminPwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const isSecure =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecure) return;

    navigator.serviceWorker
      .register("/admin/sw.js", {
        scope: "/admin",
        updateViaCache: "none",
      })
      .catch(() => {
        // Non-fatal in unsupported browsers
      });
  }, []);

  return null;
}
