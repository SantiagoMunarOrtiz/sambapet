"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { getCustomerPreviousOrdersForReorderAction } from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
import { ArrowRight, CheckIcon, SearchIcon } from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";

type PreviousOrder = Awaited<
  ReturnType<typeof getCustomerPreviousOrdersForReorderAction>
>["orders"][number];

export default function AccountPage() {
  const { addItem } = useCart();
  const { openFoodFinder, openDistributorForm } = useSambaPetExperience();
  const [isPending, startTransition] = useTransition();
  const [searchQuery, setSearchQuery] = useState("");
  const [orders, setOrders] = useState<PreviousOrder[]>([]);
  const [reorderingKey, setReorderingKey] = useState<string | null>(null);
  const [confirmedReorderMsg, setConfirmedReorderMsg] = useState<string | null>(
    null,
  );

  const loadOrders = useCallback((q?: string) => {
    startTransition(async () => {
      try {
        const res = await getCustomerPreviousOrdersForReorderAction({
          query: q,
        });
        if (res.ok) {
          setOrders(res.orders);
        }
      } catch {
        // Ignore transient network errors
      }
    });
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleReorderSingleItem = async (
    orderNumber: string,
    item: PreviousOrder["items"][number],
  ) => {
    const key = `${orderNumber}-${item.variantId}`;
    if (reorderingKey) return;
    setReorderingKey(key);
    setConfirmedReorderMsg(null);
    const ok = await addItem(item.variantId, item.quantity);
    setReorderingKey(null);
    if (ok) {
      setConfirmedReorderMsg(
        `✓ Reposición añadida al carrito: ${item.quantity}× ${item.title} (${item.variantTitle}) · Precio vigente confirmado: $${item.currentUnitPriceCop.toLocaleString("es-CO")} COP c/u.`,
      );
    }
  };

  const handleReorderWholeOrder = async (order: PreviousOrder) => {
    if (reorderingKey) return;
    setReorderingKey(order.orderId);
    setConfirmedReorderMsg(null);
    let totalCurrentCop = 0;
    for (const item of order.items) {
      await addItem(item.variantId, item.quantity);
      totalCurrentCop += item.currentUnitPriceCop * item.quantity;
    }
    setReorderingKey(null);
    setConfirmedReorderMsg(
      `✓ Pedido ${order.orderNumber} añadido nuevamente al carrito con sus mismas presentaciones · Total a precio vigente confirmado: $${totalCurrentCop.toLocaleString("es-CO")} COP.`,
    );
  };

  return (
    <div className="bg-[#FFF8F0] pb-24 pt-[calc(var(--header-h)+2.5rem)] text-[#192B46] sm:pb-28 sm:pt-[calc(var(--header-h)+3.5rem)]">
      <div className="container-x max-w-5xl space-y-8">
        {/* Cabecera de Cuenta y Reposición Rápida */}
        <div className="rounded-3xl border border-[#192B46]/15 bg-white p-6 shadow-xs sm:p-10">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div>
              <p className="eyebrow text-[#B94417]">
                Portal de Tutores · Reposición de Alimento · {site.name}
              </p>
              <h1 className="display-m mt-2 text-[#192B46]">
                Mis Pedidos Anteriores y «Volver a comprar»
              </h1>
              <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[#273447] sm:text-sm">
                ¿Necesitas reponer la comida o los premios de tu perro? Pulsa{" "}
                <strong className="text-[#192B46]">«Volver a comprar»</strong>{" "}
                dentro de cualquiera de tus pedidos anteriores para añadir la misma presentación al carrito y confirmar el precio vigente en tiempo real.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={openFoodFinder}
                className="btn btn-primary min-h-10 px-4 text-xs"
              >
                🐾 Encuentra su alimento
              </button>
              <Link
                href="/rastrear"
                className="btn btn-secondary min-h-10 px-4 text-xs"
              >
                Rastrear envío activo
              </Link>
              <button
                type="button"
                onClick={openDistributorForm}
                className="btn btn-ghost min-h-10 px-4 text-xs"
              >
                Quiero ser distribuidor
              </button>
            </div>
          </div>

          {/* Buscador de pedidos anteriores por correo, celular o número de orden */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadOrders(searchQuery);
            }}
            className="mt-6 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row"
          >
            <div className="relative flex-1">
              <label htmlFor="previous-orders-search" className="sr-only">
                Buscar pedido anterior por número de orden, correo o teléfono
              </label>
              <input
                id="previous-orders-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar por número de pedido (ej. ORD-2026-000101), correo o nombre…"
                className="h-11 w-full rounded-xl border border-[#192B46]/20 bg-[#FFF8F0] pl-4 pr-10 text-xs text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none sm:text-sm"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[#273447]">
                <SearchIcon size={16} />
              </span>
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="btn btn-secondary min-h-11 px-5 text-xs font-bold"
            >
              {isPending ? "Buscando…" : "Buscar mis pedidos"}
            </button>
          </form>

          {confirmedReorderMsg && (
            <div
              role="status"
              data-testid="reorder-price-confirmation"
              className="mt-5 flex items-center gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs font-bold text-emerald-950 sm:text-sm"
            >
              <CheckIcon size={16} />
              <span>{confirmedReorderMsg}</span>
            </div>
          )}
        </div>

        {/* Listado de Pedidos Anteriores con Botón «Volver a comprar» */}
        <div className="space-y-6">
          {orders.map((order) => {
            const totalCurrentOrderCop = order.items.reduce(
              (acc, item) => acc + item.currentUnitPriceCop * item.quantity,
              0,
            );
            const isReorderingOrder = reorderingKey === order.orderId;

            return (
              <article
                key={order.orderId}
                data-testid={`previous-order-card-${order.orderNumber}`}
                className="rounded-3xl border border-[#192B46]/15 bg-white p-6 shadow-xs sm:p-8"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#B94417]">
                        PEDIDO ANTERIOR · {order.orderNumber}
                      </span>
                      <span className="rounded-full bg-emerald-600/15 px-3 py-0.5 text-[11px] font-bold text-emerald-900">
                        ✓ {order.statusLabel}
                      </span>
                    </div>
                    <h2 className="mt-1 font-[family-name:var(--font-display)] text-base font-bold text-[#192B46] sm:text-lg">
                      {order.customerName} · {order.destinationCity}
                    </h2>
                    <p className="mt-0.5 font-mono text-xs text-[#273447]">
                      Total a precio vigente hoy:{" "}
                      <strong className="text-[#192B46]">
                        ${totalCurrentOrderCop.toLocaleString("es-CO")} COP
                      </strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid={`reorder-whole-order-${order.orderNumber}`}
                    disabled={Boolean(reorderingKey)}
                    onClick={() => void handleReorderWholeOrder(order)}
                    className="btn btn-primary min-h-10 px-4 text-xs"
                  >
                    {isReorderingOrder
                      ? "Añadiendo al carrito…"
                      : `Volver a comprar pedido ($${totalCurrentOrderCop.toLocaleString("es-CO")} COP)`}
                  </button>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {order.items.map((item) => {
                    const itemKey = `${order.orderNumber}-${item.variantId}`;
                    const isItemReordering = reorderingKey === itemKey;

                    return (
                      <div
                        key={itemKey}
                        data-testid={`previous-order-item-${item.sku}`}
                        className="flex flex-col justify-between gap-4 rounded-2xl border border-[#192B46]/12 bg-[#FFF8F0] p-4"
                      >
                        <div className="flex items-start gap-3.5">
                          <div className="relative aspect-square w-16 shrink-0 overflow-hidden rounded-xl border border-[#192B46]/10 bg-white">
                            <Image
                              src={item.imageUrl}
                              alt={item.title}
                              fill
                              sizes="64px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/products/${item.productHandle}`}
                              className="line-clamp-2 text-xs font-bold text-[#192B46] hover:text-[#B94417] sm:text-sm"
                            >
                              {item.title}
                            </Link>
                            <p className="mt-0.5 text-xs font-semibold text-[#273447]">
                              Presentación: {item.variantTitle}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                              <span className="rounded bg-white px-2 py-0.5 font-bold text-[#192B46]">
                                SKU: {item.sku} · Cant: {item.quantity}
                              </span>
                              <span
                                data-testid={`current-valid-price-${item.sku}`}
                                className="rounded bg-emerald-100/80 px-2 py-0.5 font-extrabold text-emerald-950"
                              >
                                Precio vigente: $
                                {item.currentUnitPriceCop.toLocaleString("es-CO")}{" "}
                                COP c/u
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-[#192B46]/10 pt-3">
                          <span className="font-mono text-xs font-bold text-[#192B46]">
                            Subtotal vigente: $
                            {(
                              item.currentUnitPriceCop * item.quantity
                            ).toLocaleString("es-CO")}{" "}
                            COP
                          </span>
                          <button
                            type="button"
                            data-testid={`reorder-item-btn-${item.sku}`}
                            disabled={Boolean(reorderingKey)}
                            onClick={() =>
                              void handleReorderSingleItem(order.orderNumber, item)
                            }
                            className="btn btn-primary min-h-9 px-3.5 py-1.5 text-xs"
                          >
                            {isItemReordering ? (
                              "Añadiendo…"
                            ) : (
                              <>
                                <span>Volver a comprar</span>
                                <ArrowRight size={14} />
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
