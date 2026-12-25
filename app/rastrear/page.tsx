"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, useTransition } from "react";
import { searchPublicOrderTrackingAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import type { ShipmentStatus } from "@/lib/commerce/types";
import { site } from "@/lib/utils/site";

const TIMELINE_STEPS: Array<{ status: ShipmentStatus; label: string }> = [
  { status: "ORDER_CONFIRMED", label: "Pedido Confirmado" },
  { status: "PREPARING_ORDER", label: "Preparando en Planta" },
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
  PREPARING_ORDER: { label: "Preparando en Planta Samba Pet", color: "bg-blue-500/15 text-blue-800" },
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
  const { addItem } = useCart();
  const [reorderingSku, setReorderingSku] = useState<string | null>(null);
  const [reorderBanner, setReorderBanner] = useState<string | null>(null);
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
  const [publicPaymentNotice, setPublicPaymentNotice] = useState<{
    message: string;
    confirmed: boolean;
    failed: boolean;
    uncertain: boolean;
  } | null>(null);
  const [result, setResult] = useState<
    NonNullable<
      Extract<
        Awaited<ReturnType<typeof searchPublicOrderTrackingAction>>,
        { ok: true }
      >["tracking"]
    > | null
  >(null);

  const performLookup = useCallback(
    (ord: string, verif: string, tok: string, txId?: string, mpId?: string) => {
      if (!ord.trim() && !txId?.trim() && !mpId?.trim()) return;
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
          setPublicPaymentNotice(null);
          setError(res.error);
        } else if ("publicPaymentStatusOnly" in res && res.publicPaymentStatusOnly) {
          setError(null);
          setResult(null);
          setPublicPaymentNotice({
            message: res.message,
            confirmed: res.paymentConfirmed,
            failed: res.paymentFailed,
            uncertain: res.uncertain,
          });
        } else {
          setError(null);
          setPublicPaymentNotice(null);
          setResult(res.tracking);
        }
      });
    },
    [],
  );

  useEffect(() => {
    if ((initialOrder && initialToken) || wompiTxId || mpPaymentId) {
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
    <div className="bg-[#FFF8F0] pb-24 pt-[calc(var(--header-h)+2.5rem)] text-[#192B46]">
      <div className="container-x max-w-5xl">
        <div className="rounded-3xl border border-line bg-white p-6 shadow-xs sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="mt-1 grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-[#FFF8F0] p-1">
                <Image
                  src={site.logo}
                  alt="Logo Samba Pet"
                  width={42}
                  height={42}
                  className="h-full w-full object-contain"
                />
              </span>
              <div>
                <p className="eyebrow text-[#B94417]">
                  Centro de Rastreo Logístico · Samba Pet Colombia
                </p>
                <h1 className="display-m mt-1 text-[#192B46]">Sigue el Pedido de tu Perro en Tiempo Real</h1>
                <p className="mt-2 max-w-2xl text-xs text-[#273447] sm:text-sm">
                  Consulta el estado verificado de tu pedido en {site.legalName} (galletas de hígado, alimento seco y accesorios para perros) y sus eventos de transporte con Coordinadora, Envia, Servientrega o Inter Rapidísimo.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="block text-xs font-bold text-[#192B46]">
                Número de Pedido o Guía de Transportadora *
              </label>
              <input
                required
                value={orderOrGuide}
                onChange={(e) => setOrderOrGuide(e.target.value)}
                placeholder="Ej. ORD-2026-000001 o 739201849201"
                className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 font-mono text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <label className="block text-xs font-bold text-[#192B46]">
                Verificación de Seguridad (Correo o Teléfono) *
              </label>
              <input
                value={verification}
                onChange={(e) => {
                  setVerification(e.target.value);
                  setToken("");
                }}
                placeholder="Tu correo o últimos dígitos de celular"
                className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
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

          {publicPaymentNotice && (
            <div
              role="status"
              data-testid="public-payment-verification-banner"
              className={`mt-5 rounded-2xl border p-4 text-xs font-semibold sm:text-sm ${
                publicPaymentNotice.confirmed
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                  : publicPaymentNotice.failed
                    ? "border-red-300 bg-red-50 text-red-900"
                    : "border-amber-300 bg-amber-50 text-amber-950"
              }`}
            >
              {publicPaymentNotice.message}
            </div>
          )}
        </div>

        {result && (
          <div className="mt-8 space-y-8">
            {result.paymentStatus === "pending" &&
              (result.paymentProvider === "WOMPI" ||
                result.paymentProvider === "MERCADO_PAGO") && (
                <div
                  role="status"
                  data-testid="pending-payment-warning-banner"
                  className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-950 sm:text-sm"
                >
                  Estamos verificando tu pago. Evita pagar de nuevo mientras lo confirmamos.
                </div>
              )}
            <div className="rounded-3xl border border-line bg-white p-6 shadow-xs sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
                <div>
                  <span className="font-mono text-xs font-bold text-[#B94417]">
                    PEDIDO VERIFICADO · SAMBA PET S.A.S.
                  </span>
                  <h2 className="display-s mt-0.5 text-[#192B46]">
                    {result.orderNumber} · Hola, {result.customerFirstName}
                  </h2>
                  <p className="mt-1 text-xs text-[#273447]">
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
                          ? "✓ Flete Prepagado · Saldo Contra Entrega"
                          : result.paymentProvider === "CASH_ON_DELIVERY"
                            ? "📦 Pago Contra Entrega (Pagar al Recibir)"
                            : "Pago: En Verificación"}
                  </span>
                  <p className="mt-1.5 font-mono text-xs text-[#273447]">
                    Flete:{" "}
                    {result.shippingCostCop === 0
                      ? "Envío gratis ($0 COP)"
                      : `$${result.shippingCostCop.toLocaleString("es-CO")} COP`}{" "}
                    · Total: ${result.totalCop.toLocaleString("es-CO")} COP
                  </p>
                  <p className="mt-0.5 font-mono text-xs font-bold text-[#192B46]">
                    Pagas hoy: ${result.amountDueNowCop.toLocaleString("es-CO")} COP · Pagas al recibir: $
                    {result.remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP
                  </p>
                </div>
              </div>

              {reorderBanner && (
                <div
                  role="status"
                  data-testid="tracking-reorder-confirmation"
                  className="mt-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs font-bold text-emerald-950"
                >
                  {reorderBanner}
                </div>
              )}

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {result.items.map((item) => (
                  <div
                    key={item.sku}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-[#FFF8F0] p-3.5"
                  >
                    <div className="flex items-center gap-3.5">
                      {item.imageUrl && (
                        <div className="relative aspect-square w-14 shrink-0 overflow-hidden rounded-lg bg-white">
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
                        <p className="truncate text-xs font-bold text-[#192B46]">{item.title}</p>
                        <p className="text-[11px] text-[#273447]">{item.variantTitle}</p>
                        <p className="mt-1 font-mono text-[11px] font-bold text-[#B94417]">
                          SKU: {item.sku} · Cantidad: {item.quantity}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] font-extrabold text-emerald-900">
                          Precio vigente: ${(item.currentUnitPriceCop ?? 24900).toLocaleString("es-CO")} COP c/u
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`tracking-reorder-btn-${item.sku}`}
                      disabled={Boolean(reorderingSku)}
                      onClick={async () => {
                        setReorderingSku(item.sku);
                        setReorderBanner(null);
                        const ok = await addItem(
                          item.variantId || "var-fil-001-ind",
                          item.quantity,
                        );
                        setReorderingSku(null);
                        if (ok) {
                          setReorderBanner(
                            `✓ ${item.quantity}× ${item.title} (${item.variantTitle}) añadido al carrito · Precio vigente confirmado: $${(item.currentUnitPriceCop ?? 24900).toLocaleString("es-CO")} COP c/u.`,
                          );
                        }
                      }}
                      className="btn btn-primary min-h-9 w-full py-1.5 text-xs"
                    >
                      {reorderingSku === item.sku
                        ? "Añadiendo al carrito…"
                        : "Volver a comprar"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {result.shipments.length === 0 ? (
              <div className="rounded-3xl border border-line bg-white p-8 text-center shadow-xs">
                <h3 className="display-s text-[#192B46]">
                  Tu pedido está en Alistamiento en la Planta Samba Pet
                </h3>
                <p className="mx-auto mt-2 max-w-xl text-xs text-[#273447] sm:text-sm">
                  Nuestro equipo logístico de Samba Pet está empacando tus productos con sello hermético y asignando la guía de transporte oficial.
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
                    className="rounded-3xl border border-line bg-white p-6 shadow-xs sm:p-8"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-xs font-bold text-[#192B46]">
                            Envío {shp.shipmentReference}
                          </span>
                          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.color}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-medium text-[#192B46]">
                          Transportadora:{" "}
                          <strong>{shp.carrierName}</strong> ({shp.carrierService})
                        </p>
                        <p className="mt-1 font-mono text-xs text-[#273447]">
                          Número de Guía Oficial:{" "}
                          <strong className="text-[#192B46]">
                            {shp.trackingNumber ?? "En proceso de asignación"}
                          </strong>
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        {shp.estimatedDeliveryAt && (
                          <div className="rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2 text-right text-xs">
                            <span className="block text-[10px] uppercase tracking-wider text-[#273447]">
                              Entrega Estimada
                            </span>
                            <strong className="text-[#192B46]">
                              {new Date(shp.estimatedDeliveryAt).toLocaleDateString("es-CO", {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                                timeZone: "UTC",
                              })}
                            </strong>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-6">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#273447]">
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
                                  ? "border-[#192B46] bg-[#192B46] text-white shadow-sm"
                                  : completed
                                    ? "border-emerald-600/40 bg-emerald-600/10 text-[#192B46]"
                                    : "border-line bg-[#FFF8F0] text-[#273447]"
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

                    <div className="mt-8 border-t border-line pt-6">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-[#192B46]">
                          Historial de Eventos de Transporte
                        </h3>
                        {shp.lastSyncedAt && (
                          <span className="font-mono text-[11px] text-[#273447]">
                            Última actualización:{" "}
                            {new Date(shp.lastSyncedAt).toLocaleString("es-CO", {
                              timeZone: "UTC",
                            })}
                          </span>
                        )}
                      </div>

                      <ol className="mt-4 space-y-4 border-l-2 border-line pl-5">
                        {[...shp.events].reverse().map((ev, i) => (
                          <li key={ev.id} className="relative">
                            <span
                              className={`absolute -left-[25px] top-1 size-3 rounded-full border-2 border-white ${
                                i === 0 ? "bg-[#B94417]" : "bg-[#273447]"
                              }`}
                            />
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="text-xs font-bold text-[#192B46] sm:text-sm">
                                {ev.title}
                              </p>
                              <time className="font-mono text-[11px] text-[#273447]">
                                {new Date(ev.occurredAt).toLocaleString("es-CO", {
                                  timeZone: "UTC",
                                })}
                              </time>
                            </div>
                            <p className="mt-0.5 text-xs text-[#273447]">{ev.description}</p>
                            {ev.locationCity && (
                              <span className="mt-1 inline-block rounded bg-[#FFF8F0] px-2 py-0.5 font-mono text-[10px] text-[#273447]">
                                Ubicación: {ev.locationCity}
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

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-5 text-xs shadow-2xs">
              <div>
                <strong className="text-[#192B46]">¿Necesitas ayuda con tu entrega o garantía?</strong>
                <p className="mt-0.5 text-[#273447]">
                  El equipo de Atención Posventa de {site.legalName} atiende tus solicitudes por WhatsApp.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <a
                  href={site.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary min-h-9 px-4 text-xs"
                >
                  Soporte Posventa Samba Pet
                </a>
                <Link href="/products" className="btn btn-primary min-h-9 px-4 text-xs">
                  Ver productos para perros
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
        <div className="container-x py-32 text-center text-sm text-[#273447]">
          Cargando sistema de rastreo Samba Pet...
        </div>
      }
    >
      <TrackingPageContent />
    </Suspense>
  );
}
