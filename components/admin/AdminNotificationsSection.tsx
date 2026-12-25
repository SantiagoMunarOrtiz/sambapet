"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  adminGetPushConfigurationAction,
  adminRevokePushSubscriptionAction,
  adminSendBatchTestPushNotificationsAction,
  adminSendTestPushNotificationAction,
  adminUpdatePushPreferencesAction,
  adminUpsertPushSubscriptionAction,
} from "@/app/actions/commerce";
import type {
  AdminPushAlertPreferences,
  AdminPushBatchTestReport,
  AdminPushDelivery,
  AdminPushSubscription,
} from "@/lib/commerce/types";

type SafePushSubscription = Omit<
  AdminPushSubscription,
  "endpoint" | "p256dh" | "auth"
> & {
  eligibleForSaleAlerts?: boolean;
};
type SafePushDelivery = Omit<AdminPushDelivery, "payloadSnapshot">;

const LOCAL_INSTALLATION_STORAGE_KEY = "sambapet_admin_push_installation_id_v1";

function getOrCreateLocalInstallationId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(LOCAL_INSTALLATION_STORAGE_KEY)?.trim();
    if (existing && existing.length >= 10) return existing;
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `inst-${crypto.randomUUID()}`
        : `inst-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(LOCAL_INSTALLATION_STORAGE_KEY, created);
    return created;
  } catch {
    return "";
  }
}

async function computeBrowserEndpointDigest(rawEndpoint: string): Promise<string> {
  try {
    if (typeof window === "undefined" || !window.crypto?.subtle) return "";
    const bytes = new TextEncoder().encode(rawEndpoint.trim());
    const buf = await window.crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return hex.slice(0, 14);
  } catch {
    return "";
  }
}

function createClientTestRequestId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return "";
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function detectDeviceDefaultLabel(): string {
  if (typeof navigator === "undefined") return "Dispositivo Samba Pet Admin";
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone · Samba Pet Admin";
  if (/iPad/i.test(ua)) return "iPad · Samba Pet Admin";
  if (/Android/i.test(ua)) return "Android · Samba Pet Admin";
  if (/Macintosh/i.test(ua)) return "Mac · Samba Pet Admin";
  return "Escritorio · Samba Pet Admin";
}

export function AdminNotificationsSection({
  currentUserId,
  initialSubscriptions,
  initialDeliveries,
  onShowToast,
  onRefreshParent,
}: {
  currentUserId: string;
  initialSubscriptions: SafePushSubscription[];
  initialDeliveries: SafePushDelivery[];
  onShowToast: (type: "ok" | "err", text: string) => void;
  onRefreshParent: () => Promise<unknown>;
}) {
  const [isPending, startTransition] = useTransition();
  const [vapidPublicKey, setVapidPublicKey] = useState<string>("");
  const [subscriptions, setSubscriptions] =
    useState<SafePushSubscription[]>(initialSubscriptions);
  const [deliveries, setDeliveries] =
    useState<SafePushDelivery[]>(initialDeliveries);
  const [testTargetMeta, setTestTargetMeta] = useState<{
    scope: "ALL_AUTHORIZED" | "OWN_DEVICES";
    buttonLabel: string;
    eligibleCount: number;
    omittedCount: number;
    omittedSummary: string[];
  }>(() => {
    const activeCount = initialSubscriptions.filter((s) => s.active).length;
    return {
      scope: "ALL_AUTHORIZED",
      buttonLabel: `Probar en todos (${activeCount})`,
      eligibleCount: activeCount,
      omittedCount: 0,
      omittedSummary: [],
    };
  });

  const [lastBatchReport, setLastBatchReport] =
    useState<AdminPushBatchTestReport | null>(null);
  const [rowTestResults, setRowTestResults] = useState<
    Record<
      string,
      {
        batchId: string;
        ok: boolean;
        outcomeLabel: string;
        httpStatus: number | null;
        error?: string;
      }
    >
  >({});

  const [localInstallationId] = useState<string>(() => getOrCreateLocalInstallationId());
  const [deviceLabel, setDeviceLabel] = useState<string>(() => detectDeviceDefaultLabel());
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission>(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "default",
  );
  const [pushSupported] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window
      : true,
  );
  const [isIosBrowserNotInstalled] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    return isIos && !isStandalone;
  });

  const [localActiveSubId, setLocalActiveSubId] = useState<string | null>(null);
  const [prefsDraft, setPrefsDraft] = useState<AdminPushAlertPreferences>({
    confirmedSales: true,
    codShippingAdvances: true,
    paymentIncidents: true,
    hideAmounts: false,
  });

  const batchClickInFlightRef = useRef(false);

  const detectLocalActiveSubscription = useCallback(
    async (subs: SafePushSubscription[]): Promise<SafePushSubscription | null> => {
      if (typeof window === "undefined") return null;
      let browserDigest = "";
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration("/admin");
          const pushSub = await reg?.pushManager.getSubscription();
          if (pushSub?.endpoint) {
            browserDigest = await computeBrowserEndpointDigest(pushSub.endpoint);
          }
        }
      } catch {
        // Ignore SW lookup error
      }

      // Match ONLY this exact browser/PWA installation — NEVER fall back to another device of the same account!
      const matched = subs.find(
        (s) =>
          s.staffId === currentUserId &&
          s.active &&
          ((browserDigest && s.endpointDigest === browserDigest) ||
            (localInstallationId && s.installationId === localInstallationId)),
      );
      return matched ?? null;
    },
    [currentUserId, localInstallationId],
  );

  const reloadPushConfig = useCallback(async () => {
    try {
      const cfg = await adminGetPushConfigurationAction();
      setVapidPublicKey(cfg.vapidPublicKey);
      setSubscriptions(cfg.subscriptions);
      setDeliveries(cfg.deliveries);
      setTestTargetMeta(cfg.testTargets);

      const myLocalSub = await detectLocalActiveSubscription(cfg.subscriptions);
      if (myLocalSub) {
        setLocalActiveSubId(myLocalSub.id);
        setDeviceLabel(myLocalSub.deviceLabel);
        setPrefsDraft(myLocalSub.preferences);
      } else {
        setLocalActiveSubId(null);
      }
      return cfg;
    } catch {
      return null;
    }
  }, [detectLocalActiveSubscription]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void reloadPushConfig();
    }, 0);
    return () => window.clearTimeout(t);
  }, [reloadPushConfig]);

  const subscribeOrRenewThisDeviceInternal = async (
    forceRenew = false,
  ): Promise<SafePushSubscription | null> => {
    if (typeof window === "undefined") return null;
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      if (isIosBrowserNotInstalled) {
        onShowToast(
          "err",
          "En iPhone debes instalar primero Samba Pet Admin en Inicio (Compartir → Agregar a Inicio) y abrir el ícono.",
        );
      } else {
        onShowToast("err", "Este navegador o equipo no soporta notificaciones Web Push.");
      }
      return null;
    }

    if (Notification.permission === "denied") {
      setBrowserPermission("denied");
      onShowToast(
        "err",
        "El permiso de notificaciones fue denegado previamente en este equipo. Revísalo en Ajustes del sistema / navegador.",
      );
      return null;
    }

    let perm: NotificationPermission = Notification.permission;
    if (perm === "default") {
      perm = await Notification.requestPermission();
      setBrowserPermission(perm);
    }
    if (perm !== "granted") {
      onShowToast(
        "err",
        "Permiso de notificaciones no concedido en este equipo.",
      );
      return null;
    }

    const cfg = vapidPublicKey ? { vapidPublicKey } : await reloadPushConfig();
    const pubKey = cfg?.vapidPublicKey || vapidPublicKey;
    if (!pubKey) {
      onShowToast("err", "No se pudo obtener la clave pública VAPID del servidor.");
      return null;
    }

    const reg = await navigator.serviceWorker.register("/admin/sw.js", {
      scope: "/admin",
      updateViaCache: "none",
    });
    await navigator.serviceWorker.ready;

    let pushSub = await reg.pushManager.getSubscription();
    if (forceRenew && pushSub) {
      await pushSub.unsubscribe().catch(() => undefined);
      pushSub = null;
    }
    if (!pushSub) {
      pushSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(pubKey),
      });
    }

    const p256dh = arrayBufferToBase64Url(pushSub.getKey("p256dh"));
    const auth = arrayBufferToBase64Url(pushSub.getKey("auth"));

    const saved = await adminUpsertPushSubscriptionAction({
      installationId: localInstallationId || getOrCreateLocalInstallationId(),
      deviceLabel: deviceLabel.trim() || detectDeviceDefaultLabel(),
      endpoint: pushSub.endpoint,
      p256dh,
      auth,
      preferences: prefsDraft,
    });
    setLocalActiveSubId(saved.id);
    await reloadPushConfig();
    await onRefreshParent();
    return saved;
  };

  const handleActivateLocalClick = () => {
    startTransition(async () => {
      try {
        const sub = await subscribeOrRenewThisDeviceInternal(false);
        if (sub) {
          onShowToast(
            "ok",
            `Instalación '${sub.deviceLabel}' activada sin afectar tus demás equipos conectados.`,
          );
        }
      } catch (e) {
        onShowToast(
          "err",
          e instanceof Error ? e.message : "Error activando notificaciones en este equipo.",
        );
      }
    });
  };

  const handleRenewLocalClick = () => {
    startTransition(async () => {
      try {
        const sub = await subscribeOrRenewThisDeviceInternal(true);
        if (sub) {
          onShowToast(
            "ok",
            `Suscripción renovada en '${sub.deviceLabel}' conservando intactos los demás equipos.`,
          );
        }
      } catch (e) {
        onShowToast(
          "err",
          e instanceof Error ? e.message : "Error renovando suscripción local.",
        );
      }
    });
  };

  const handleDeactivateLocalClick = () => {
    startTransition(async () => {
      try {
        if (typeof window !== "undefined" && "serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration("/admin");
          const pushSub = await reg?.pushManager.getSubscription();
          await pushSub?.unsubscribe().catch(() => undefined);
        }
        if (localActiveSubId) {
          await adminRevokePushSubscriptionAction(localActiveSubId);
        }
        setLocalActiveSubId(null);
        await reloadPushConfig();
        await onRefreshParent();
        onShowToast("ok", "Notificaciones desactivadas únicamente en este equipo.");
      } catch (e) {
        onShowToast("err", e instanceof Error ? e.message : "Error desactivando este equipo.");
      }
    });
  };

  // Broadcast test to ALL eligible connected installations ("Probar en todos (N)" / "Probar en mis equipos (N)")
  // Works from a desktop without local permission without forcing local registration!
  const handleSendBatchTestToAllClick = () => {
    if (batchClickInFlightRef.current) return;
    batchClickInFlightRef.current = true;

    startTransition(async () => {
      try {
        const deliberateRequestId = createClientTestRequestId("treq");
        const report = await adminSendBatchTestPushNotificationsAction({
          testRequestId: deliberateRequestId,
        });
        setLastBatchReport(report);
        await reloadPushConfig();
        await onRefreshParent();

        if (report.selectedCount === 0) {
          onShowToast(
            "err",
            report.emptyGuidance ??
              "No hay equipos elegibles activos. Activa primero al menos un celular o navegador.",
          );
        } else {
          onShowToast(
            report.acceptedCount > 0 ? "ok" : "err",
            `Lote ${report.batchId}: ${report.acceptedCount}/${report.selectedCount} aceptado(s) por proveedor push${
              report.pendingRetryCount > 0
                ? ` · ${report.pendingRetryCount} pendiente(s) de reintento`
                : ""
            }.`,
          );
        }
      } catch (e) {
        onShowToast(
          "err",
          e instanceof Error ? e.message : "Error ejecutando prueba en los equipos autorizados.",
        );
      } finally {
        batchClickInFlightRef.current = false;
      }
    });
  };

  // Per-row single-device test ("Probar solo en este equipo")
  const handleTestSingleRowClick = (subId: string, label: string) => {
    startTransition(async () => {
      try {
        const rowRequestId = createClientTestRequestId(`single-${subId}`);
        const res = await adminSendTestPushNotificationAction(subId, rowRequestId);
        setRowTestResults((prev) => ({
          ...prev,
          [subId]: {
            batchId: res.batchId,
            ok: res.ok,
            outcomeLabel: res.outcomeLabel,
            httpStatus: res.httpStatus,
            error: res.error,
          },
        }));
        await reloadPushConfig();
        await onRefreshParent();

        if (res.ok) {
          onShowToast(
            "ok",
            `Prueba individual (${res.batchId}) aceptada por el proveedor para '${label}'.`,
          );
        } else {
          onShowToast(
            "err",
            res.error ?? `Resultado en '${label}': ${res.outcomeLabel}.`,
          );
        }
      } catch (e) {
        onShowToast(
          "err",
          e instanceof Error ? e.message : `Error probando '${label}'.`,
        );
      }
    });
  };

  const handleTogglePreference = (
    key: keyof AdminPushAlertPreferences,
    nextVal: boolean,
  ) => {
    const nextPrefs = { ...prefsDraft, [key]: nextVal };
    setPrefsDraft(nextPrefs);
    if (!localActiveSubId) return;
    startTransition(async () => {
      try {
        await adminUpdatePushPreferencesAction({
          subscriptionId: localActiveSubId,
          preferences: { [key]: nextVal },
        });
        await reloadPushConfig();
        onShowToast("ok", "Preferencias actualizadas para este equipo.");
      } catch (e) {
        onShowToast("err", e instanceof Error ? e.message : "Error guardando preferencias.");
      }
    });
  };

  const deviceStats = useMemo(() => {
    const registered = subscriptions.length;
    const active = subscriptions.filter((s) => s.active).length;
    const eligible = testTargetMeta.eligibleCount;
    return { registered, active, eligible };
  }, [subscriptions, testTargetMeta.eligibleCount]);

  return (
    <div className="space-y-6">
      {/* 1. Control Principal: Activar Local vs. Probar en Todos los Equipos Conectados */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#192B46] px-3 py-0.5 font-mono text-xs font-bold text-white">
                🔔 SAMBA PET ADMIN · WEB PUSH MULTI-EQUIPO (RFC 8291 / VAPID ES256)
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                  localActiveSubId
                    ? "bg-emerald-100 text-emerald-900"
                    : browserPermission === "denied"
                      ? "bg-red-100 text-red-800"
                      : "bg-amber-100 text-amber-900"
                }`}
              >
                {localActiveSubId
                  ? "✓ ACTIVO EN ESTE DISPOSITIVO"
                  : browserPermission === "denied"
                    ? "✕ PERMISO DENEGADO EN ESTE NAVEGADOR"
                    : "ESTE EQUIPO SIN SUSCRIPCIÓN LOCAL"}
              </span>
            </div>
            <h3 className="mt-2 text-base font-bold text-slate-900">
              Avisos de Ventas Confirmadas en Todos los Celulares y Equipos Conectados
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Cada venta confirmada por Wompi o Mercado Pago envía una alerta independiente a{" "}
              <strong>todas las instalaciones elegibles</strong> (incluso dos iPhones de la misma cuenta y los celulares del equipo comercial), aunque nadie tenga el panel abierto.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                Registrados: <strong>{deviceStats.registered}</strong>
              </span>
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-900">
                Activos: <strong>{deviceStats.active}</strong>
              </span>
              <span className="rounded-lg bg-[#FFF8F0] px-2.5 py-1 text-[#B94417]">
                Elegibles para envío: <strong>{deviceStats.eligible}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!localActiveSubId ? (
              <button
                type="button"
                data-testid="admin-push-activate-local-btn"
                disabled={isPending}
                onClick={handleActivateLocalClick}
                className="rounded-xl bg-[#B94417] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#963510] disabled:opacity-60"
              >
                🔔 Activar en este dispositivo
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="admin-push-renew-local-btn"
                  disabled={isPending}
                  onClick={handleRenewLocalClick}
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                >
                  🔄 Renovar este equipo
                </button>
                <button
                  type="button"
                  data-testid="admin-push-deactivate-local-btn"
                  disabled={isPending}
                  onClick={handleDeactivateLocalClick}
                  className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800 hover:bg-red-100 disabled:opacity-60"
                >
                  ⏸ Desactivar
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="admin-push-test-all-btn"
              disabled={isPending}
              onClick={handleSendBatchTestToAllClick}
              className="rounded-xl bg-[#192B46] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#111E33] disabled:opacity-60"
            >
              📲 {testTargetMeta.buttonLabel}
            </button>
          </div>
        </div>

        {/* Resumen del último lote colectivo ("Probar en todos (N)") */}
        {lastBatchReport && (
          <div
            data-testid="admin-push-batch-report"
            className="mt-4 rounded-xl border border-[#192B46]/20 bg-[#FFF8F0] p-4 text-xs text-[#192B46]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#192B46]/12 pb-2">
              <strong>
                Prueba de Samba Pet Admin · {lastBatchReport.selectedCount}{" "}
                {lastBatchReport.selectedCount === 1
                  ? "equipo seleccionado"
                  : "equipos seleccionados"}
              </strong>
              <span className="font-mono text-[11px] text-slate-600">
                Lote: {lastBatchReport.batchId} · Bogotá: {lastBatchReport.testedAtBogota}
              </span>
            </div>

            {lastBatchReport.emptyGuidance ? (
              <p className="mt-2 text-amber-900">{lastBatchReport.emptyGuidance}</p>
            ) : (
              <ul className="mt-2.5 space-y-1.5">
                {lastBatchReport.results.map((item) => (
                  <li
                    key={`${lastBatchReport.batchId}-${item.subscriptionId}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 shadow-2xs"
                  >
                    <span className="font-semibold text-slate-900">
                      {item.deviceLabel}{" "}
                      <span className="font-mono text-[11px] font-normal text-slate-500">
                        ({item.staffEmail})
                      </span>
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                        item.outcome === "ACCEPTED_BY_PROVIDER"
                          ? "bg-emerald-100 text-emerald-900"
                          : item.outcome === "PENDING_RETRY" ||
                              item.outcome === "UNCERTAIN_TIMEOUT" ||
                              item.outcome === "QUEUED"
                            ? "bg-amber-100 text-amber-900"
                            : item.outcome === "OMITTED"
                              ? "bg-slate-100 text-slate-700"
                              : "bg-red-100 text-red-800"
                      }`}
                    >
                      {item.outcomeLabel}
                      {item.httpStatus ? ` (HTTP ${item.httpStatus})` : ""}
                      {item.reason ? ` — ${item.reason}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {lastBatchReport.omittedSummary.length > 0 && (
              <p className="mt-2 text-[11px] text-slate-600">
                Exclusiones permitidas: {lastBatchReport.omittedSummary.join(" · ")}.
              </p>
            )}
            <p className="mt-1.5 text-[11px] text-slate-500">
              Nota: «Aceptado por el proveedor» confirma que Apple APNs o Google FCM recibió el mensaje cifrado; no equivale a lectura visual hasta abrir el aviso en el dispositivo. Sin efectos en pedidos, inventario ni reportes.
            </p>
          </div>
        )}

        {testTargetMeta.omittedSummary.length > 0 && !lastBatchReport && (
          <p className="mt-3 text-[11px] text-slate-600">
            Exclusiones actuales del lote general: {testTargetMeta.omittedSummary.join(" · ")}.
          </p>
        )}

        {isIosBrowserNotInstalled && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <strong>📱 Activación en iPhone (iOS 16.4+):</strong> Abre el dominio verificado en{" "}
            <strong>Safari</strong> → entra a <code className="font-mono">/admin</code> → toca{" "}
            <strong>Compartir → Agregar a Inicio</strong> → abre el ícono{" "}
            <strong>Samba Admin</strong>, asigna un alias identificable (ej.{" "}
            <em>iPhone Ventas Jennifer</em>) y pulsa <strong>Activar en este dispositivo</strong>. Desde aquí aún puedes pulsar{" "}
            <strong>{testTargetMeta.buttonLabel}</strong> para probar los demás celulares ya activos.
          </div>
        )}

        {browserPermission === "denied" && (
          <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
            <strong>Permiso denegado previamente en este navegador:</strong> No insistiremos con solicitudes repetidas. Para revisarlo cuando desees: en iPhone ve a{" "}
            <strong>Ajustes → Notificaciones → Samba Admin</strong>; en Android o escritorio abre el icono de ajustes de sitio junto a la barra de direcciones y habilita{" "}
            <strong>Notificaciones</strong>. Puedes seguir usando{" "}
            <strong>{testTargetMeta.buttonLabel}</strong> para enviar pruebas a tus otros equipos activos.
          </div>
        )}

        {!pushSupported && !isIosBrowserNotInstalled && (
          <div className="mt-4 rounded-xl border border-slate-300 bg-slate-50 p-4 text-xs text-slate-700">
            <strong>Navegador local sin Push API:</strong> Usa Safari instalado en Inicio en iPhone (iOS 16.4+) o Chrome/Edge en Android/Escritorio para activar avisos locales. La prueba remota{" "}
            <strong>{testTargetMeta.buttonLabel}</strong> sigue disponible para los equipos ya registrados.
          </div>
        )}

        {/* Alias identificable y preferencias de este dispositivo */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label
              htmlFor="push-device-label"
              className="block text-xs font-bold text-slate-800"
            >
              Alias identificable de este celular / equipo
            </label>
            <input
              id="push-device-label"
              type="text"
              maxLength={60}
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="Ej. iPhone de ventas · Liz"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
            <p className="mt-2 text-[11px] text-slate-500">
              Cada instalación conserva su propio registro independiente. Activar un segundo iPhone o computador con la misma cuenta no sobrescribe el anterior.
            </p>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <p className="font-bold text-slate-800">
              Tipos de alerta y privacidad en pantalla bloqueada (este equipo)
            </p>
            <label className="flex items-center justify-between gap-2">
              <span className="text-slate-700">Ventas confirmadas (Wompi y Mercado Pago)</span>
              <input
                type="checkbox"
                checked={prefsDraft.confirmedSales}
                onChange={(e) => handleTogglePreference("confirmedSales", e.target.checked)}
                className="size-4 accent-[#192B46]"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="text-slate-700">Anticipos de envío Contra Entrega recibidos</span>
              <input
                type="checkbox"
                checked={prefsDraft.codShippingAdvances}
                onChange={(e) => handleTogglePreference("codShippingAdvances", e.target.checked)}
                className="size-4 accent-[#192B46]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
              <span className="font-semibold text-[#192B46]">
                🔒 Ocultar importes en pantalla bloqueada (Modo privado)
              </span>
              <input
                type="checkbox"
                checked={prefsDraft.hideAmounts}
                onChange={(e) => handleTogglePreference("hideAmounts", e.target.checked)}
                className="size-4 accent-[#B94417]"
              />
            </label>
          </div>
        </div>
      </div>

      {/* 2. Lista por Instalación: "Probar solo en este equipo" y Revocación Remota */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h4 className="text-sm font-bold text-slate-900">
          Equipos Registrados ({deviceStats.active} activos · {deviceStats.eligible} elegibles)
        </h4>
        <p className="mt-0.5 text-xs text-slate-500">
          Prueba una instalación individual sin mezclarla con el navegador actual o revoca remotamente teléfonos antiguos.
        </p>

        {subscriptions.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Cero destinos registrados. En cada celular autorizado, abre{" "}
            <strong>Configuración → 🔔 Notificaciones</strong>, escribe un alias identificable y pulsa{" "}
            <strong>Activar en este dispositivo</strong>.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {subscriptions.map((sub) => {
              const isThisBrowser = sub.id === localActiveSubId;
              const rowRes = rowTestResults[sub.id];
              return (
                <div
                  key={sub.id}
                  data-testid={`push-device-row-${sub.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{sub.deviceLabel}</span>
                      {isThisBrowser && (
                        <span className="rounded bg-[#192B46] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          ESTE EQUIPO
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-slate-500">
                        ({sub.staffEmail} · {sub.staffRole})
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          sub.active && sub.eligibleForSaleAlerts !== false
                            ? "bg-emerald-50 text-emerald-800"
                            : sub.active
                              ? "bg-amber-50 text-amber-900"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {sub.active && sub.eligibleForSaleAlerts !== false
                          ? "ACTIVO · ELEGIBLE"
                          : sub.active
                            ? "ACTIVO · EXCLUIDO"
                            : "REVOCADO"}
                      </span>
                      {sub.preferences.hideAmounts && (
                        <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                          🔒 MODO PRIVADO
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Actualizado: {new Date(sub.updatedAt).toLocaleString("es-CO")}
                      {sub.lastTestedAt
                        ? ` · Última prueba: ${new Date(sub.lastTestedAt).toLocaleString("es-CO")}`
                        : ""}
                      {sub.revokedReason ? ` · ${sub.revokedReason}` : ""}
                    </p>
                    {rowRes && (
                      <p
                        className={`font-mono text-[11px] font-semibold ${
                          rowRes.ok ? "text-emerald-800" : "text-red-700"
                        }`}
                      >
                        Lote {rowRes.batchId}: {rowRes.outcomeLabel}
                        {rowRes.httpStatus ? ` (HTTP ${rowRes.httpStatus})` : ""}
                        {rowRes.error ? ` — ${rowRes.error}` : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid={`push-test-single-${sub.id}`}
                      disabled={isPending}
                      onClick={() => handleTestSingleRowClick(sub.id, sub.deviceLabel)}
                      className="rounded-lg border border-[#192B46]/25 bg-[#FFF8F0] px-3 py-1.5 text-[11px] font-bold text-[#192B46] hover:bg-[#192B46] hover:text-white disabled:opacity-60"
                    >
                      Probar solo en este equipo
                    </button>

                    {sub.active && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            try {
                              await adminRevokePushSubscriptionAction(sub.id);
                              if (sub.id === localActiveSubId) setLocalActiveSubId(null);
                              await reloadPushConfig();
                              await onRefreshParent();
                              onShowToast("ok", `Equipo '${sub.deviceLabel}' revocado.`);
                            } catch (e) {
                              onShowToast("err", e instanceof Error ? e.message : "Error");
                            }
                          })
                        }
                        className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-800 hover:bg-red-100"
                      >
                        Revocar remoto
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Guía Breve de Validación con el Equipo de Ventas */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs text-xs text-slate-700">
        <h4 className="text-sm font-bold text-slate-900">
          Guía Rápida de Validación Multi-Equipo para Ventas y Operaciones
        </h4>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <strong className="text-[#192B46]">1. iPhone (iOS 16.4+)</strong>
            <p className="mt-1 leading-relaxed">
              Abre el dominio oficial en <strong>Safari</strong>, entra a{" "}
              <code className="font-mono">/admin</code>, pulsa{" "}
              <strong>Compartir → Agregar a Inicio</strong> y abre el ícono{" "}
              <strong>Samba Admin</strong>. Inicia sesión con Microsoft Authenticator, escribe tu alias (ej. <em>iPhone de ventas</em>) y activa los avisos.
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <strong className="text-[#192B46]">2. Android y Escritorio</strong>
            <p className="mt-1 leading-relaxed">
              En Chrome o Edge compatible, instala <strong>Samba Pet Admin</strong> desde el menú del navegador, inicia sesión, entra a{" "}
              <strong>Configuración → Notificaciones</strong>, asigna un alias claro (ej. <em>Android de bodega</em> o <em>Escritorio comercial</em>) y pulsa activar.
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <strong className="text-[#192B46]">3. Comparación de Reparto</strong>
            <p className="mt-1 leading-relaxed">
              Desde un solo equipo autorizado, compara{" "}
              <strong>{testTargetMeta.buttonLabel}</strong> frente a{" "}
              <strong>Probar solo en este equipo</strong> con las apps cerradas y pantallas bloqueadas, verificando el ID de lote, la hora de Bogotá y el estado de cada alias en la bitácora inferior.
            </p>
          </div>
        </div>
      </div>

      {/* 4. Bitácora Enmascarada de Entregas Push */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h4 className="text-sm font-bold text-slate-900">
          Bitácora de Entregas al Proveedor Push (Apple APNs / Google FCM)
        </h4>
        <p className="mt-0.5 text-xs text-slate-500">
          Separa en cola, aceptado por el proveedor, pendiente de reintento, omitido con motivo, fallido y abierto (solo con evidencia real de apertura).
        </p>

        {deliveries.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            Sin envíos registrados todavía.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2">Fecha</th>
                  <th className="pb-2">Lote / Evento</th>
                  <th className="pb-2">Equipo</th>
                  <th className="pb-2">Proveedor Push</th>
                  <th className="pb-2">Estado</th>
                  <th className="pb-2">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">
                      {new Date(d.createdAt).toLocaleString("es-CO")}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-slate-800">{d.eventType}</span>
                      {d.orderNumber && (
                        <span className="ml-1.5 font-mono text-[11px] text-[#B94417]">
                          ({d.orderNumber})
                        </span>
                      )}
                      {d.batchId && (
                        <span className="block font-mono text-[10px] text-slate-500">
                          {d.batchId}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-semibold text-slate-900">
                      {d.deviceLabel}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">
                      {d.maskedEndpointHost}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                          d.status === "ACCEPTED_BY_PUSH_SERVICE" || d.status === "OPENED"
                            ? "bg-emerald-50 text-emerald-800"
                            : d.status === "PENDING" || d.status === "PENDING_RETRY"
                              ? "bg-amber-50 text-amber-900"
                              : d.status === "REVOKED_SKIPPED"
                                ? "bg-slate-100 text-slate-700"
                                : "bg-red-50 text-red-800"
                        }`}
                      >
                        {d.status === "ACCEPTED_BY_PUSH_SERVICE"
                          ? `ACEPTADO POR PROVEEDOR (HTTP ${d.httpStatus ?? 201})`
                          : d.status === "PENDING_RETRY"
                            ? "PENDIENTE DE REINTENTO"
                            : d.status === "PENDING"
                              ? "EN COLA"
                              : d.status === "REVOKED_SKIPPED"
                                ? "OMITIDO"
                                : d.status === "OPENED"
                                  ? "ABIERTO"
                                  : "FALLIDO"}
                      </span>
                    </td>
                    <td className="py-2 text-[11px] text-slate-500">
                      {d.lastErrorMasked ??
                        (d.hideAmountsApplied ? "Modo privado activo" : "OK")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
