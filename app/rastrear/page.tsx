"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, useTransition } from "react";
import { searchPublicOrderTrackingAction } from "@/app/actions/commerce";
import type { ShipmentStatus } from "@/lib/commerce/types";

const TIMELINE_STEPS: Array<{ status: ShipmentStatus; label: string }> = [
  { status: "ORDER_CONFIRMED", label: "Pedido Confirmado" },
  { status: "PREPARING_ORDER", label: "Preparando Pedido" },
  { status: "PACKAGE_READY", label: "Paquete Listo" },
  { status: "SHIPPING_LABEL_CREATED", label: "Guía Generada" },
  { status: "PICKED_UP_BY_CARRIER", label: "Recogido por Transportadora" },
  { status: "IN_TRANSIT", label: "En Tránsito" },
  { status: "SORTING_FACILITY", label: "Centro de Clasificación" },
  { status: "OUT_FOR_DELIVERY", label: "En Reparto" },
  { status: "DELIVERED", label: "Entregado" },
];

const STATUS_BADGE_ES: Record<ShipmentStatus, { label: string; color: string }> = {
  ORDER_CONFIRMED: { label: "Pedido Confirmado", color: "bg-blue-500/15 text-blue-800" },
  PREPARING_ORDER: { label: "Preparando en Bodega", color: "bg-blue-500/15 text-blue-800" },
  PACKAGE_READY: { label: "Empacado y Listo", color: "bg-cyan-500/15 text-cyan-800" },
  SHIPPING_LABEL_CREATED: { label: "Guía Generada", color: "bg-cyan-500/15 text-cyan-800" },
  PICKED_UP_BY_CARRIER: { label: "Recogido por Transportadora", color: "bg-indigo-500/15 text-indigo-800" },
  IN_TRANSIT: { label: "En Tránsito Nacional", color: "bg-indigo-500/15 text-indigo-800" },
  SORTING_FACILITY: { label: "En Centro de Clasificación", color: "bg-purple-500/15 text-purple-800" },
  OUT_FOR_DELIVERY: { label: "En Reparto Hacia tu Dirección", color: "bg-amber-500/20 text-amber-900" },
  DELIVERED: { label: "Entregado Exitosamente", color: "bg-emerald-500/20 text-emerald-900" },
  DELAYED: { label: "Retraso Reportado en Ruta", color: "bg-orange-500/20 text-orange-900" },
  DELIVERY_EXCEPTION: { label: "Novedad de Entrega", color: "bg-red-500/15 text-red-800" },
  INCORRECT_ADDRESS: { label: "Novedad en Dirección", color: "bg-red-500/15 text-red-800" },
  FAILED_DELIVERY_ATTEMPT: { label: "Intento de Entrega Fallido", color: "bg-red-500/15 text-red-800" },
  RETURNED_TO_SENDER: { label: "Devuelto al Remitente", color: "bg-red-500/15 text-red-800" },
  LOST: { label: "Siniestro / Extraviado", color: "bg-red-500/15 text-red-800" },
  CANCELLED: { label: "Envío Cancelado", color: "bg-neutral-500/15 text-neutral-700" },
};

function TrackingPageContent() {
  const searchParams = useSearchParams();
  const initialOrder = searchParams.get("orden") ?? searchParams.get("guia") ?? "";
  const initialToken = searchParams.get("token") ?? "";
  const wompiTxId = searchParams.get("id") ?? "";
  const mpPaymentId =
    searchParams.get("payment_id") ?? searchParams.get("collection_id") ?? "";

  const [orderOrGuide, setOrderOrGuide] = useState(initialOrder);
  const [verification, setVerification] = useState("");
  const [token, setToken] = useState(initialToken);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<
    Extract<
      Awaited<ReturnType<typeof searchPublicOrderTrackingAction>>,
      { ok: true }
    >["tracking"] | null
  >(null);

  const performLookup = useCallback(
    (ord: string, verif: string, tok: string, txId?: string, mpId?: string) => {
      if (!ord.trim()) return;
      startTransition(async () => {
        const res = await searchPublicOrderTrackingAction({
          orderNumberOrGuide: ord,
          verification: verif,
          token: tok,
          wompiTransactionId: txId,
          mpPaymentId: mpId,
        });
        if (!res.ok) {
          setResult(null);
          setError(res.error);
        } else {
          setError(null);
          setResult(res.tracking);
        }
      });
    },
    [],
  );

  useEffect(() => {
    if (initialOrder && initialToken) {
      performLookup(
        initialOrder,
        "",
        initialToken,
        wompiTxId || undefined,
        mpPaymentId || undefined,
      );
    }
  }, [initialOrder, initialToken, wompiTxId, mpPaymentId, performLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(orderOrGuide, verification, token);
  };

  return (
    <div className="bg-bone pb-24 pt-[calc(var(--header-h)+2.5rem)] text-ink">
      <div className="container-x max-w-5xl">
        <div className="rounded-3xl border border-line bg-bone-2 p-6 sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="eyebrow text-[#047857]">
                Centro de Rastreo Logístico · VIDECOL Colombia
              </p>
              <h1 className="display-m mt-2 text-ink">Sigue tu Pedido en Tiempo Real</h1>
              <p className="mt-2 max-w-2xl text-xs text-mute sm:text-sm">
                Consulta el estado verificado de tu pedido VIDECOL (Filtros de agua y Productos ecológicos compostables) y sus eventos de transporte con Coordinadora, Envia, Servientrega o Inter Rapidísimo ingresando tu número de pedido y el correo o celular de tu compra.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-ink">
                Número de Pedido o Guía de Transportadora *
              </label>
              <input
                required
                value={orderOrGuide}
                onChange={(e) => setOrderOrGuide(e.target.value)}
                placeholder="Ej. ORD-2026-000001 o 739201849201"
                className="mt-1 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 font-mono text-sm text-ink focus:border-ink focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-ink">
                Verificación de Seguridad (Correo o Teléfono) *
              </label>
              <input
                value={verification}
                onChange={(e) => {
                  setVerification(e.target.value);
                  setToken("");
                }}
                placeholder="Tu correo o últimos dígitos de celular"
                className="mt-1 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-sm text-ink focus:border-ink focus:outline-none"
              />
            </div>
            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={isPending}
                className="btn btn-primary w-full min-h-[42px] text-xs sm:text-sm"
              >
                {isPending ? "Buscando..." : "Consultar"}
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-2xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 sm:text-sm"
            >
              {error}
            </div>
          )}
        </div>

        {result && (
          <div className="mt-8 space-y-8">
            {/* Resumen general del pedido */}
            <div className="rounded-3xl border border-line bg-bone-2 p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
                <div>
                  <span className="font-mono text-xs text-mute">PEDIDO VERIFICADO</span>
                  <h2 className="display-s mt-0.5 text-ink">
                    {result.orderNumber} · Hola, {result.customerFirstName}
                  </h2>
                  <p className="mt-1 text-xs text-mute">
                    Destino: {result.destinationCity} ({result.destinationDepartment}) · Dirección protegida:{" "}
                    {result.maskedAddress}
                  </p>
                </div>
                <div className="text-right">
                  <span className="rounded-full bg-emerald-600/15 px-3.5 py-1 text-xs font-semibold text-emerald-900">
                    {result.paymentStatus === "paid"
                      ? result.paymentProvider === "CASH_ON_DELIVERY"
                        ? "✓ Contra Entrega Recaudado"
                        : "✓ Pago 100% Confirmado · Envío Gratis"
                      : result.paymentProvider === "MANUAL_TRANSFER"
                        ? "Transferencia pendiente de verificación"
                        : result.paymentStatus === "partially_paid"
                          ? "✓ Envío Prepagado · Saldo Contra Entrega"
                          : result.paymentProvider === "CASH_ON_DELIVERY"
                            ? "📦 Pago Contra Entrega (Pagar al Recibir)"
                            : "Pago: En Verificación"}
                  </span>
                  <p className="mt-1.5 font-mono text-xs text-mute">
                    Envío:{" "}
                    {result.shippingCostCop === 0
                      ? "Envío gratis ($0 COP)"
                      : `$${result.shippingCostCop.toLocaleString("es-CO")} COP`}{" "}
                    · Total: ${result.totalCop.toLocaleString("es-CO")} COP
                  </p>
                  <p className="mt-0.5 font-mono text-xs font-bold text-ink">
                    Pagas hoy: ${result.amountDueNowCop.toLocaleString("es-CO")} COP · Pagas al recibir: $
                    {result.remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP
                  </p>
                </div>
              </div>

              {result.paymentProvider === "MANUAL_TRANSFER" &&
                result.paymentStatus !== "paid" &&
                result.transferReconciliation && (
                  <div className="mt-5 rounded-2xl border border-emerald-700/25 bg-emerald-50/70 p-4 text-xs text-emerald-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-[#047857]">
                        Canal elegido: {result.transferReconciliation.channelLabel} · Destinatario:{" "}
                        {result.transferReconciliation.recipientName}
                      </p>
                      {result.reservationExpiresAt && (
                        <span className="font-mono font-bold text-amber-800">
                          ⏱ Reserva activa hasta:{" "}
                          {new Date(result.reservationExpiresAt).toLocaleTimeString("es-CO", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          (30 min)
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5">{result.transferReconciliation.instructions}</p>
                    <p className="mt-2 font-semibold text-emerald-950">
                      Verificaremos el abono antes de despachar tu pedido
                    </p>
                    <div className="mt-2.5">
                      <a
                        href={`https://wa.me/${
                          (process.env.NEXT_PUBLIC_WHATSAPP_PHONE ?? "").replace(/\D/g, "") &&
                          (process.env.NEXT_PUBLIC_WHATSAPP_PHONE ?? "").replace(/\D/g, "") !==
                            "573000000000"
                            ? (process.env.NEXT_PUBLIC_WHATSAPP_PHONE ?? "").replace(/\D/g, "")
                            : "573155894782"
                        }?text=${encodeURIComponent(
                          `Hola VIDECOL, envío el comprobante de mi pedido ${result.orderNumber} por valor de $${result.amountDueNowCop.toLocaleString("es-CO")} COP realizado por el canal ${result.transferReconciliation.channelLabel}. Quedo atento a la verificación del abono para el despacho.`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1ebe5d]"
                      >
                        <span>Enviar comprobante por WhatsApp</span>
                      </a>
                      <p className="mt-1 text-[11px] font-semibold text-emerald-900">
                        WhatsApp Oficial VIDECOL: +57 315 589 4782
                      </p>
                    </div>
                  </div>
                )}

              {/* Artículos del pedido */}
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {result.items.map((item) => (
                  <div
                    key={item.sku}
                    className="flex items-center gap-3.5 rounded-2xl border border-line bg-bone p-3.5"
                  >
                    {item.imageUrl && (
                      <div className="relative aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-lg bg-bone-2">
                        <Image
                          src={item.imageUrl}
                          alt={item.title}
                          fill
                          sizes="56px"
                          className="object-cover"
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{item.title}</p>
                      <p className="text-[11px] text-mute">{item.variantTitle}</p>
                      <p className="mt-1 font-mono text-[11px] text-sage-deep">
                        SKU: {item.sku} · Cantidad: {item.quantity}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Despachos y Línea de Tiempo de Transportadora */}
            {result.shipments.length === 0 ? (
              <div className="rounded-3xl border border-line bg-bone-2 p-8 text-center">
                <h3 className="display-s text-ink">
                  Tu pedido está en Alistamiento en Bodega
                </h3>
                <p className="mx-auto mt-2 max-w-xl text-xs text-mute sm:text-sm">
                  Nuestro equipo de operaciones está preparando el empaque de tus productos y asignando la guía de transporte oficial. Recibirás actualización en tiempo real en esta misma página apenas se emita la guía.
                </p>
              </div>
            ) : (
              result.shipments.map((shp) => {
                const badge = STATUS_BADGE_ES[shp.status] ?? {
                  label: shp.status,
                  color: "bg-blue-500/15 text-blue-800",
                };
                const currentStepIdx = TIMELINE_STEPS.findIndex(
                  (s) => s.status === shp.status,
                );

                return (
                  <div
                    key={shp.shipmentReference}
                    className="rounded-3xl border border-line bg-bone-2 p-6 sm:p-8"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-xs font-semibold text-ink">
                            Envío {shp.shipmentReference}
                          </span>
                          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.color}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-medium text-ink">
                          Transportadora:{" "}
                          <strong>{shp.carrierName}</strong> ({shp.carrierService})
                        </p>
                        <p className="mt-1 font-mono text-xs text-mute">
                          Número de Guía Oficial:{" "}
                          <strong className="text-ink">
                            {shp.trackingNumber ?? "En proceso de asignación"}
                          </strong>
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        {shp.estimatedDeliveryAt && (
                          <div className="rounded-xl border border-line bg-bone px-3.5 py-2 text-right text-xs">
                            <span className="block text-[10px] uppercase tracking-wider text-mute">
                              Entrega Estimada
                            </span>
                            <strong className="text-ink">
                              {new Date(shp.estimatedDeliveryAt).toLocaleDateString("es-CO", {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                              })}
                            </strong>
                          </div>
                        )}
                        {shp.trackingUrl && shp.trackingNumber && (
                          <a
                            href={shp.trackingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-medium text-sage-deep underline hover:text-ink"
                          >
                            Verificar en portal oficial de {shp.carrierName} ↗
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Barra de progreso de 9 etapas */}
                    <div className="mt-6">
                      <p className="text-xs font-semibold uppercase tracking-wider text-mute">
                        Progreso Verificado del Envío
                      </p>
                      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-9">
                        {TIMELINE_STEPS.map((step, idx) => {
                          const completed = currentStepIdx >= idx;
                          const isCurrent = currentStepIdx === idx;
                          return (
                            <div
                              key={step.status}
                              className={`rounded-xl border p-2.5 text-center transition-colors ${
                                isCurrent
                                  ? "border-ink bg-ink text-bone shadow-sm"
                                  : completed
                                    ? "border-emerald-600/40 bg-emerald-600/10 text-ink"
                                    : "border-line bg-bone/50 text-mute"
                              }`}
                            >
                              <div className="font-mono text-[10px] opacity-75">
                                0{idx + 1}
                              </div>
                              <div className="mt-1 text-[11px] font-medium leading-tight">
                                {step.label}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Historial cronológico de eventos reales */}
                    <div className="mt-8 border-t border-line pt-6">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-ink">
                          Historial de Eventos de Transporte
                        </h3>
                        {shp.lastSyncedAt && (
                          <span className="font-mono text-[11px] text-mute">
                            Última actualización verificada:{" "}
                            {new Date(shp.lastSyncedAt).toLocaleString("es-CO")}
                          </span>
                        )}
                      </div>

                      <ol className="mt-4 space-y-4 border-l-2 border-line pl-5">
                        {[...shp.events].reverse().map((ev, i) => (
                          <li key={ev.id} className="relative">
                            <span
                              className={`absolute -left-[25px] top-1 size-3 rounded-full border-2 border-bone ${
                                i === 0 ? "bg-emerald-600" : "bg-mute"
                              }`}
                            />
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="text-xs font-semibold text-ink sm:text-sm">
                                {ev.title}
                              </p>
                              <time className="font-mono text-[11px] text-mute">
                                {new Date(ev.occurredAt).toLocaleString("es-CO")}
                              </time>
                            </div>
                            <p className="mt-0.5 text-xs text-mute">{ev.description}</p>
                            {ev.locationCity && (
                              <span className="mt-1 inline-block rounded bg-bone px-2 py-0.5 font-mono text-[10px] text-mute">
                                Ubicación reportada: {ev.locationCity}
                              </span>
                            )}
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                );
              })
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-bone-2 p-5 text-xs">
              <div>
                <strong className="text-ink">¿Necesitas ayuda con tu entrega o garantía?</strong>
                <p className="mt-0.5 text-mute">
                  Nuestro equipo de Ingeniería y Logística Quavite Colombia atiende tus solicitudes en tiempo real.
                </p>
              </div>
              <div className="flex gap-2.5">
                <Link href="/#contact" className="btn btn-ghost min-h-9 px-4 text-xs">
                  Soporte al Cliente
                </Link>
                <Link href="/products" className="btn btn-primary min-h-9 px-4 text-xs">
                  Explorar Catálogo
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function RastrearPage() {
  return (
    <Suspense
      fallback={
        <div className="container-x py-32 text-center text-sm text-mute">
          Cargando sistema de rastreo Quavite...
        </div>
      }
    >
      <TrackingPageContent />
    </Suspense>
  );
}
