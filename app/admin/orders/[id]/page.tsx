import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  adminGetOrderTraceabilityAction,
  getAdminPortalStateAction,
} from "@/app/actions/commerce";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { hasPermission } from "@/lib/commerce/auth";
import { BUSINESS_LINE_LABELS } from "@/lib/commerce/types";
import { site } from "@/lib/utils/site";

export const metadata: Metadata = {
  title: "Trazabilidad 360° de Pedido · Samba Pet Operaciones",
  robots: { index: false, follow: false },
};

function cop(amount: number): string {
  return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
}

async function OrderTraceabilityContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, portalState] = await Promise.all([
    params,
    getAdminPortalStateAction(),
  ]);

  if (
    !portalState.hostAllowed ||
    !portalState.authenticated ||
    !portalState.snapshot ||
    !portalState.snapshot.session.totpConfirmed
  ) {
    return (
      <AdminLoginGate
        hostAllowed={portalState.hostAllowed}
        hostBlockedReason={portalState.hostBlockedReason}
        returnToPath={`/admin/orders/${encodeURIComponent(decodeURIComponent(id))}`}
      />
    );
  }

  const activeSession = portalState.snapshot.session;
  const effectiveAccess = portalState.snapshot.effectiveAccess;
  const canReadOrderTrace =
    effectiveAccess.isExecutive ||
    Boolean(effectiveAccess.modulePermissions.orders?.includes("view")) ||
    (!activeSession.customRoleId && hasPermission(activeSession.role, "orders:read"));

  if (!canReadOrderTrace) {
    return (
      <div className="min-h-dvh bg-[#FFF8F0] pt-[calc(var(--header-h)+2.5rem)] pb-20 text-[#192B46]">
        <div className="container-x max-w-2xl">
          <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs">
            <span className="inline-block rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800">
              ACCESO DENEGADO · RBAC SAMBA PET
            </span>
            <h1 className="mt-3 text-xl font-bold text-[#192B46]">
              No tienes permiso para consultar expedientes de pedidos
            </h1>
            <p className="mt-2 text-xs text-[#273447]">
              El rol activo (<strong>{activeSession.role}</strong>) no cuenta con el permiso{" "}
              <code>orders:read</code> requerido para ver datos personales de clientes y trazabilidad financiera.
            </p>
            <Link
              href="/admin"
              className="mt-6 inline-block rounded-lg bg-[#B94417] px-4 py-2 text-xs font-semibold text-white hover:bg-[#963510]"
            >
              ← Volver al Panel Administrativo Samba Pet
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const trace = await adminGetOrderTraceabilityAction(decodeURIComponent(id));

  if (!trace) notFound();

  const { order, timeline, payments, reservations, movements, shipments, returns } =
    trace;

  return (
    <div className="min-h-dvh bg-[#FFF8F0] pt-[calc(var(--header-h)+1.5rem)] pb-20 text-[#192B46]">
      <div className="container-x space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-6 shadow-xs">
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-[#FFF8F0] p-1">
              <Image
                src={site.logo}
                alt="Logo Samba Pet"
                width={38}
                height={38}
                className="h-full w-full object-contain"
              />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#192B46] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                  TRAZABILIDAD 360° · SAMBA PET S.A.S.
                </span>
                <span className="font-mono text-xs font-bold text-[#B94417]">
                  {order.orderNumber}
                </span>
                <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-xs font-semibold text-[#192B46]">
                  Estado Pago: {(order.paymentLifecycleStatus ?? order.paymentStatus).toUpperCase()}
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                  Logística: {(order.fulfillmentLifecycleStatus ?? order.fulfillmentStatus).toUpperCase()}
                </span>
              </div>
              <h1 className="mt-2 text-xl font-bold text-[#192B46] sm:text-2xl">
                Expediente Cronológico del Pedido {order.orderNumber}
              </h1>
              <p className="mt-1 text-xs text-[#273447]">
                Cliente: <strong>{order.customerName}</strong> ({order.customerEmail} ·{" "}
                {order.customerPhone} · {order.customerDocument}) · Destino:{" "}
                {order.shippingAddress.addressLine1}, {order.shippingAddress.city} (
                {order.shippingAddress.department})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin"
              className="rounded-lg border border-line bg-white px-3.5 py-2 text-xs font-semibold text-[#192B46] hover:bg-[#FFF8F0]"
            >
              ← Volver al Panel Samba Pet
            </Link>
            <Link
              href={`/rastrear?orden=${encodeURIComponent(order.orderNumber)}&token=${encodeURIComponent(order.trackingToken)}`}
              className="rounded-lg bg-[#B94417] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#963510]"
            >
              Portal Público de Rastreo ↗
            </Link>
          </div>
        </div>

        {/* Resumen Financiero y Snapshots Inmutables */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-line bg-white p-6 shadow-xs lg:col-span-8">
            <h2 className="text-sm font-bold text-[#192B46]">
              Artículos del Pedido (Snapshots Inmutables · Equivalencia Unidad / Caja)
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-[#273447]">
                    <th className="pb-2">Producto / Presentación</th>
                    <th className="pb-2">Línea & Categoría Canina</th>
                    <th className="pb-2 text-right">Cant.</th>
                    <th className="pb-2 text-right">Precio Unit.</th>
                    <th className="pb-2 text-right">Costo Unit.</th>
                    <th className="pb-2 text-right">Desc. Prorrateado</th>
                    <th className="pb-2 text-right">Total Línea</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {order.items.map((item) => {
                    const bLine = item.businessLineSnapshot ?? "WATER_FILTERS";
                    return (
                      <tr key={item.id}>
                        <td className="py-3">
                          <span className="font-mono font-bold text-[#B94417]">
                            [{item.sku}]
                          </span>{" "}
                          <strong className="text-[#192B46]">{item.productTitle}</strong>
                          <span className="block text-[11px] text-[#273447]">
                            Presentación: {item.presentationSnapshot ?? item.variantTitle}
                            {(item.unitsPerPackSnapshot ?? 1) > 1
                              ? ` · (${item.unitsPerPackSnapshot} uds/presentación)`
                              : ""}
                          </span>
                        </td>
                        <td className="py-3">
                          <span className="inline-block rounded-full bg-[#FFF8F0] px-2 py-0.5 text-[10px] font-bold text-[#192B46]">
                            {BUSINESS_LINE_LABELS[bLine]}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-[#273447]">
                            {item.categorySnapshot ?? "Productos para Perros"}
                          </span>
                        </td>
                        <td className="py-3 text-right font-mono font-bold">
                          {item.quantity}
                          {item.returnedQuantity > 0 && (
                            <span className="block text-[10px] text-red-600">
                              (-{item.returnedQuantity} dev.)
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-right font-mono">
                          {cop(item.unitPriceSnapshot)}
                        </td>
                        <td className="py-3 text-right font-mono text-[#273447]">
                          {item.costIncompleteSnapshot ? (
                            <span className="text-amber-700">Incompleto</span>
                          ) : (
                            cop(item.unitCostSnapshot)
                          )}
                        </td>
                        <td className="py-3 text-right font-mono text-amber-700">
                          {item.discountSnapshot > 0 ? `-${cop(item.discountSnapshot)}` : "$0"}
                        </td>
                        <td className="py-3 text-right font-mono font-bold text-[#192B46]">
                          {cop(item.lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-6 shadow-xs lg:col-span-4">
            <h2 className="text-sm font-bold text-[#192B46]">
              Totales y Beneficiario ({site.legalName})
            </h2>
            <dl className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-[#273447]">Pasarela / Método:</dt>
                <dd className="font-semibold text-[#192B46]">
                  {order.paymentMethodLabel} ({order.paymentProvider})
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#273447]">Referencia Transacción:</dt>
                <dd className="font-mono font-semibold">{order.paymentTransactionRef}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#273447]">Subtotal Productos:</dt>
                <dd className="font-mono">{cop(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#273447]">
                  Descuento ({order.discountCode ?? "N/A"}):
                </dt>
                <dd className="font-mono text-amber-700">-{cop(order.discountTotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#273447]">Flete Nacional:</dt>
                <dd className="font-mono">
                  {order.shippingCost === 0 ? "GRATIS ($0 COP)" : cop(order.shippingCost)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#273447]">Impuestos Incluidos:</dt>
                <dd className="font-mono text-[#273447]">{cop(order.taxTotal)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-2.5 text-sm font-bold">
                <dt>Total Pedido:</dt>
                <dd className="font-mono text-[#B94417]">{cop(order.total)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Línea de Tiempo Cronológica Completa */}
        <div className="rounded-2xl border border-line bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#192B46]">
                Línea de Tiempo Cronológica Unificada ({timeline.length} eventos registrados)
              </h2>
              <p className="text-xs text-[#273447]">
                Vincula creación del pedido, confirmación de pago, reservas y movimientos de stock (unidad/caja), alistamiento, guía de transportadora, entrega y devoluciones RMA.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="rounded bg-[#FFF8F0] px-2 py-1 font-mono">
                Pagos: {payments.length}
              </span>
              <span className="rounded bg-[#FFF8F0] px-2 py-1 font-mono">
                Reservas: {reservations.length}
              </span>
              <span className="rounded bg-[#FFF8F0] px-2 py-1 font-mono">
                Movimientos Kardex: {movements.length}
              </span>
              <span className="rounded bg-[#FFF8F0] px-2 py-1 font-mono">
                Despachos: {shipments.length}
              </span>
              <span className="rounded bg-[#FFF8F0] px-2 py-1 font-mono">
                Devoluciones RMA: {returns.length}
              </span>
            </div>
          </div>

          <ol className="mt-6 space-y-4 border-l-2 border-[#B94417]/40 pl-5">
            {timeline.map((entry) => (
              <li
                key={entry.id}
                className="relative rounded-xl border border-line bg-[#FFF8F0]/50 p-4"
              >
                <span className="absolute -left-[27px] top-5 size-3 rounded-full border-2 border-white bg-[#B94417]" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#192B46] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {entry.stage}
                    </span>
                    {entry.reference && (
                      <span className="rounded bg-[#F5EBDD] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#192B46]">
                        Ref: {entry.reference}
                      </span>
                    )}
                    {entry.businessLine && (
                      <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-[#B94417]">
                        {BUSINESS_LINE_LABELS[entry.businessLine]}
                      </span>
                    )}
                    <h3 className="text-xs font-bold text-[#192B46] sm:text-sm">
                      {entry.title}
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-[#273447]">
                    {new Date(entry.timestamp).toLocaleString("es-CO", {
                      timeZone: "UTC",
                    })}{" "}
                    · Actor:{" "}
                    <strong className="text-[#192B46]">{entry.actor}</strong>
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#273447]">{entry.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

export default function AdminOrderTraceabilityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[70dvh] place-items-center bg-[#192B46] text-xs text-[#FFF8F0]">
          Cargando expediente de trazabilidad 360° de Samba Pet…
        </div>
      }
    >
      <OrderTraceabilityContent params={params} />
    </Suspense>
  );
}
