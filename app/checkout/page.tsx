"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  calculateCheckoutPreviewAction,
  saveCheckoutCartSessionAction,
  submitCheckoutOrderAction,
} from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { formatMoney } from "@/lib/utils";
import type { CarrierQuoteResult } from "@/lib/commerce/carriers";

const COLOMBIAN_DEPARTMENTS: Record<string, string[]> = {
  Cundinamarca: ["Bogotá D.C.", "Chía", "Cajicá", "Zipaquirá", "Mosquera"],
  Antioquia: ["Medellín", "Envigado", "Sabaneta", "Rionegro", "Bello"],
  "Valle del Cauca": ["Cali", "Yumbo", "Palmira", "Jamundí"],
  Atlántico: ["Barranquilla", "Puerto Colombia", "Soledad"],
  Santander: ["Bucaramanga", "Floridablanca", "Girón"],
  Bolívar: ["Cartagena de Indias"],
  Risaralda: ["Pereira", "Dosquebradas"],
};

export default function CheckoutPage() {
  const { cart } = useCart();
  const [isPending, startTransition] = useTransition();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("+57 ");
  const [documentType, setDocumentType] = useState<"CC" | "NIT" | "CE" | "Pasaporte">("CC");
  const [documentNumber, setDocumentNumber] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [department, setDepartment] = useState("Cundinamarca");
  const [city, setCity] = useState("Bogotá D.C.");
  const [addressLine1, setAddressLine1] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [notes, setNotes] = useState("");

  const [discountInput, setDiscountInput] = useState("");
  const [appliedDiscountCode, setAppliedDiscountCode] = useState("");
  const [discountAmountCop, setDiscountAmountCop] = useState(0);
  const [discountTitle, setDiscountTitle] = useState<string | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);

  const [quotes, setQuotes] = useState<CarrierQuoteResult[]>([]);
  const [selectedCarrier, setSelectedCarrier] = useState<
    "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO"
  >("COORDINADORA");

  const [paymentProvider, setPaymentProvider] = useState<
    "CASH_ON_DELIVERY" | "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER"
  >("CASH_ON_DELIVERY");
  const [paymentMethodLabel, setPaymentMethodLabel] = useState(
    "Pago Contra Entrega · Paga al Recibir en Casa",
  );
  const [marketingConsent, setMarketingConsent] = useState(true);

  const [formError, setFormError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{
    orderNumber: string;
    totalCop: number;
    paymentStatus: string;
    paymentProvider?: string;
    trackingPath: string;
    gatewayUrl?: string | null;
  } | null>(null);

  const subtotalCop = Number(cart.cost.subtotalAmount.amount) || 0;

  useEffect(() => {
    let active = true;
    calculateCheckoutPreviewAction({
      destinationCity: city,
      destinationDepartment: department,
      discountCode: appliedDiscountCode || undefined,
      subtotalCop,
      totalQuantity: cart.totalQuantity,
      weightGrams: Math.max(500, cart.totalQuantity * 520),
      isWholesale: documentType === "NIT" || Boolean(companyName.trim()),
    })
      .then((res) => {
        if (!active) return;
        setQuotes(res.quotes);
        setDiscountAmountCop(res.discountAmountCop);
        setDiscountTitle(res.discountTitle);
        setDiscountError(res.discountError);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [city, department, appliedDiscountCode, subtotalCop, cart.totalQuantity, documentType, companyName]);

  // Persist checkout cart session for abandoned-cart recovery when email is valid
  useEffect(() => {
    const cleanEmail = email.trim();
    if (!cleanEmail.includes("@") || cart.lines.length === 0) return;
    const timer = window.setTimeout(() => {
      void saveCheckoutCartSessionAction({
        customerEmail: cleanEmail,
        customerName: `${firstName} ${lastName}`.trim() || undefined,
        customerPhone: phone.trim() || undefined,
        marketingConsent,
        items: cart.lines.map((l) => ({
          variantId: l.merchandise.id,
          quantity: l.quantity,
        })),
      }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [email, firstName, lastName, phone, marketingConsent, cart.lines]);

  const netMerchandise = Math.max(0, subtotalCop - discountAmountCop);
  const selectedQuote = quotes.find((q) => q.carrierCode === selectedCarrier) ?? quotes[0];
  const rawShippingCost = selectedQuote?.shippingCostCop ?? 12500;
  const finalShippingCost = netMerchandise >= 250000 ? 0 : rawShippingCost;
  const totalCop = netMerchandise + finalShippingCost;
  const includedIvaCop = Math.round(netMerchandise - netMerchandise / 1.19);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (
      !firstName.trim() ||
      !lastName.trim() ||
      !email.trim() ||
      !documentNumber.trim() ||
      !addressLine1.trim()
    ) {
      setFormError("Por favor completa todos los campos obligatorios de contacto, documento y dirección.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await submitCheckoutOrderAction({
          firstName,
          lastName,
          email,
          phone,
          documentType,
          documentNumber,
          companyName: companyName || undefined,
          addressLine1,
          neighborhood,
          city,
          department,
          notes,
          items: cart.lines.map((l) => ({
            variantId: l.merchandise.id,
            quantity: l.quantity,
          })),
          discountCode: appliedDiscountCode || undefined,
          carrierCode: selectedCarrier,
          shippingCostCop: finalShippingCost,
          paymentProvider,
          paymentMethodLabel,
          marketingConsent,
        });
        if (result.gatewayUrl) {
          window.location.assign(result.gatewayUrl);
          return;
        }
        setCompletedOrder(result);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {
        setFormError(
          err instanceof Error
            ? err.message
            : "Ocurrió un error al procesar tu pedido. Verifica el stock disponible.",
        );
      }
    });
  };

  if (completedOrder) {
    return (
      <div className="bg-bone pb-24 pt-[calc(var(--header-h)+3rem)] text-ink">
        <div className="container-x max-w-3xl">
          <div className="rounded-3xl border border-line bg-bone-2 p-8 shadow-lg sm:p-12">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-600/15 px-4 py-1.5 text-xs font-semibold text-emerald-800">
              <span>●</span>
              <span>
                {completedOrder.paymentStatus === "paid"
                  ? "Pago Confirmado & Stock Comprometido"
                  : completedOrder.paymentProvider === "CASH_ON_DELIVERY"
                    ? "📦 Pedido Contra Entrega Confirmado · Stock Comprometido para Despacho"
                    : "Pedido Reservado (30 min) · Pendiente de Pago"}
              </span>
            </div>

            <h1 className="display-m mt-4 text-ink">
              ¡Gracias por tu pedido, {firstName}!
            </h1>
            <p className="mt-2 text-sm text-mute sm:text-base">
              Hemos registrado tu orden con referencia única{" "}
              <strong className="font-mono text-ink">{completedOrder.orderNumber}</strong> por un total de{" "}
              <strong className="text-ink">
                ${completedOrder.totalCop.toLocaleString("es-CO")} COP
              </strong>
              .
            </p>

            <div className="mt-6 rounded-2xl border border-line bg-bone p-5 text-xs leading-relaxed text-mute sm:text-sm">
              <p className="font-semibold text-ink">
                {completedOrder.paymentProvider === "CASH_ON_DELIVERY"
                  ? "Instrucciones de tu Compra Contra Entrega:"
                  : "Estado de Reserva e Inventario en Tiempo Real:"}
              </p>
              <p className="mt-1">
                {completedOrder.paymentStatus === "paid"
                  ? "Tu pago ha sido verificado criptográficamente y las unidades físicas (incluyendo componentes de kits BOM) han pasado de estado Reservado a Comprometido en nuestra bodega asignada para despacho inmediato."
                  : completedOrder.paymentProvider === "CASH_ON_DELIVERY"
                    ? `Tu pedido Contra Entrega ya quedó comprometido en nuestra bodega de despacho y está pasando a alistamiento con ${selectedCarrier}. No tienes que pagar nada ahora: cancelarás $${completedOrder.totalCop.toLocaleString("es-CO")} COP directamente al mensajero cuando recibas el paquete en ${addressLine1} (${city}).`
                    : "Las unidades de tu pedido han quedado reservadas transaccionalmente en bodega durante 30 minutos mientras se confirma la transacción bancaria."}
              </p>
            </div>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={completedOrder.trackingPath} className="btn btn-primary">
                Rastrear mi Pedido ({completedOrder.orderNumber})
              </Link>
              <Link href="/products" className="btn btn-ghost">
                Seguir Explorando Purificadores
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <div className="bg-bone pb-24 pt-[calc(var(--header-h)+3rem)] text-ink">
        <div className="container-x max-w-2xl text-center">
          <div className="rounded-3xl border border-line bg-bone-2 p-10">
            <h1 className="display-m text-ink">Tu carrito está vacío</h1>
            <p className="mt-3 text-sm text-mute">
              Agrega un purificador de grifo Quavite o cartuchos de recambio Aragon antes de continuar al pago.
            </p>
            <div className="mt-7 flex justify-center gap-3">
              <Link href="/products" className="btn btn-primary">
                Explorar Catálogo
              </Link>
              <Link href="/rastrear" className="btn btn-ghost">
                Rastrear un Pedido Existente
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-bone pb-24 pt-[calc(var(--header-h)+2.5rem)] text-ink">
      <div className="container-x">
        <div className="mb-8 border-b border-line pb-6">
          <p className="eyebrow text-sage-deep">Checkout Seguro · Quavite Colombia (COP)</p>
          <h1 className="display-m mt-2 text-ink">Finalizar Compra y Asignación Logística</h1>
        </div>

        <form onSubmit={handleSubmit} className="grid items-start gap-10 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7">
            {/* 1. Datos del Cliente y Facturación Electrónica DIAN */}
            <section className="rounded-2xl border border-line bg-bone-2 p-6 sm:p-8">
              <h2 className="display-s text-ink">
                1. Datos del Comprador y Facturación Electrónica
              </h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink">Nombre *</label>
                  <input
                    required
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Ej. Alejandro"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Apellidos *</label>
                  <input
                    required
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Ej. Mena Restrepo"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">
                    Correo Electrónico (Para factura y link de rastreo) *
                  </label>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cliente@correo.com"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">
                    Teléfono Celular / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+57 310 000 0000"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Tipo de Documento *</label>
                  <select
                    value={documentType}
                    onChange={(e) =>
                      setDocumentType(e.target.value as "CC" | "NIT" | "CE" | "Pasaporte")
                    }
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                  >
                    <option value="CC">Cédula de Ciudadanía (CC)</option>
                    <option value="NIT">NIT Empresarial (B2B / HORECA)</option>
                    <option value="CE">Cédula de Extranjería (CE)</option>
                    <option value="Pasaporte">Pasaporte</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">
                    Número de Documento / NIT *
                  </label>
                  <input
                    required
                    inputMode="numeric"
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value)}
                    placeholder="Ej. 1020765432"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
                  />
                </div>
                {documentType === "NIT" && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-ink">
                      Razón Social de la Empresa
                    </label>
                    <input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Ej. Inversiones Gastronómicas S.A.S."
                      className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-sm text-ink focus:border-ink focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </section>

            {/* 2. Dirección de Entrega y Enrutamiento de Bodega */}
            <section className="rounded-2xl border border-line bg-bone-2 p-6 sm:p-8">
              <h2 className="display-s text-ink">
                2. Dirección de Envío en Colombia
              </h2>
              <p className="mt-1 text-xs text-mute">
                El sistema asignará automáticamente la bodega más cercana con stock disponible (Bogotá BOG-01, Medellín MED-01 o Cali CAL-01).
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink">Departamento *</label>
                  <select
                    value={department}
                    onChange={(e) => {
                      const dep = e.target.value;
                      setDepartment(dep);
                      const firstCity = COLOMBIAN_DEPARTMENTS[dep]?.[0] ?? "Bogotá D.C.";
                      setCity(firstCity);
                    }}
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-sm text-ink focus:border-ink focus:outline-none"
                  >
                    {Object.keys(COLOMBIAN_DEPARTMENTS).map((dep) => (
                      <option key={dep} value={dep}>
                        {dep}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Ciudad / Municipio *</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-sm text-ink focus:border-ink focus:outline-none"
                  >
                    {(COLOMBIAN_DEPARTMENTS[department] ?? ["Bogotá D.C."]).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-ink">
                    Dirección Exacta (Calle/Carrera, Número, Apto/Torre/Oficina) *
                  </label>
                  <input
                    required
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    placeholder="Ej. Carrera 11A # 93-52 Apto 602"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Barrio / Sector</label>
                  <input
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="Ej. Chicó Norte / El Poblado"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">
                    Instrucciones de Entrega
                  </label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Entregar en portería"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bone px-3.5 py-2.5 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-6 border-t border-line pt-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-mute">
                  Selecciona Transportadora Nacional
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {quotes.map((q) => {
                    const active = selectedCarrier === q.carrierCode;
                    const price = netMerchandise >= 250000 ? 0 : q.shippingCostCop;
                    return (
                      <label
                        key={q.carrierCode}
                        className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-xs transition-colors ${
                          active
                            ? "border-ink bg-bone shadow-sm"
                            : "border-line bg-bone/50 hover:border-ink/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink">
                            <input
                              type="radio"
                              name="carrier"
                              checked={active}
                              onChange={() => setSelectedCarrier(q.carrierCode)}
                              className="mr-2"
                            />
                            {q.carrierName}
                          </span>
                          <span className="font-mono font-semibold text-ink">
                            {price === 0 ? "GRATIS" : `$${price.toLocaleString("es-CO")}`}
                          </span>
                        </div>
                        <p className="mt-1.5 pl-5 text-[11px] text-mute">
                          {q.serviceName} · Est. {q.estimatedDaysMin}-{q.estimatedDaysMax} días hábiles
                        </p>
                      </label>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 3. Modalidad de Pago (Contra Entrega o Pago Online Wompi / Mercado Pago) */}
            <section className="rounded-2xl border border-line bg-bone-2 p-6 sm:p-8">
              <h2 className="display-s text-ink">
                3. Elige Cómo Deseas Pagar (Contra Entrega o Pago en Línea)
              </h2>
              <p className="mt-1 text-xs text-mute">
                Puedes pedir con <strong>Pago Contra Entrega</strong> (pagas al recibir en tu puerta) o pagar en línea con Wompi Bancolombia.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentProvider("CASH_ON_DELIVERY");
                    setPaymentMethodLabel("Pago Contra Entrega · Paga al Recibir en Casa");
                  }}
                  className={`rounded-xl border-2 p-4 text-left text-xs transition-colors ${
                    paymentProvider === "CASH_ON_DELIVERY"
                      ? "border-emerald-700 bg-emerald-600/10 font-semibold text-ink shadow-sm"
                      : "border-line bg-bone/50 text-mute hover:border-ink/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-ink">
                      📦 Pago Contra Entrega
                    </span>
                    <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-bold text-white">
                      MÁS ELEGIDO
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-ink/80">
                    Pide hoy sin tarjeta y paga en efectivo o al mensajero cuando recibas tu pedido en casa.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentProvider("WOMPI");
                    setPaymentMethodLabel("Wompi · PSE / Nequi / Tarjetas");
                  }}
                  className={`rounded-xl border p-4 text-left text-xs transition-colors ${
                    paymentProvider === "WOMPI"
                      ? "border-ink bg-bone font-semibold text-ink shadow-sm"
                      : "border-line bg-bone/50 text-mute hover:border-ink/40"
                  }`}
                >
                  <div className="text-sm font-semibold text-ink">Wompi Bancolombia (Online)</div>
                  <div className="mt-1 text-[11px]">PSE, Nequi, Botón Bancolombia, Tarjetas Crédito/Débito</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentProvider("MERCADO_PAGO");
                    setPaymentMethodLabel("Mercado Pago Colombia");
                  }}
                  className={`rounded-xl border p-3.5 text-left text-xs transition-colors ${
                    paymentProvider === "MERCADO_PAGO"
                      ? "border-ink bg-bone font-semibold text-ink shadow-sm"
                      : "border-line bg-bone/50 text-mute hover:border-ink/40"
                  }`}
                >
                  <div className="text-sm font-semibold text-ink">Mercado Pago</div>
                  <div className="mt-1 text-[11px]">Tarjetas hasta 12 cuotas, PSE, Efecty</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentProvider("MANUAL_TRANSFER");
                    setPaymentMethodLabel("Transferencia Empresarial / Reserva 30m");
                  }}
                  className={`rounded-xl border p-3.5 text-left text-xs transition-colors ${
                    paymentProvider === "MANUAL_TRANSFER"
                      ? "border-ink bg-bone font-semibold text-ink shadow-sm"
                      : "border-line bg-bone/50 text-mute hover:border-ink/40"
                  }`}
                >
                  <div className="text-sm font-semibold text-ink">Transferencia Corporativa B2B</div>
                  <div className="mt-1 text-[11px]">Reserva de stock por 30 minutos para pago por NIT</div>
                </button>
              </div>

              {paymentProvider === "CASH_ON_DELIVERY" && (
                <div className="mt-4 rounded-xl border border-emerald-600/35 bg-emerald-600/10 p-4 text-xs leading-relaxed text-emerald-950">
                  <p className="font-bold">
                    ✓ Compra Contra Entrega 100% Garantizada en {city} ({department}):
                  </p>
                  <p className="mt-1">
                    Al hacer clic en confirmar, tu pedido pasa directamente a <strong>alistamiento y despacho en bodega</strong> con {selectedCarrier}. Solo pagas <strong>${totalCop.toLocaleString("es-CO")} COP</strong> cuando el transportador te entregue el paquete en tus manos.
                  </p>
                </div>
              )}

              {paymentProvider === "MERCADO_PAGO" && (
                <div className="mt-4 rounded-xl border border-[#009EE3]/40 bg-[#009EE3]/10 p-4 text-xs leading-relaxed text-ink">
                  <p className="font-bold">
                    📱 Optimizado para Celular y App de Mercado Pago / Mercado Libre:
                  </p>
                  <p className="mt-1 text-ink/80">
                    En móvil (iOS y Android) puedes pagar directamente con la <strong>App de Mercado Pago</strong>, PSE, Nequi, Efecty o Tarjetas hasta en 12 cuotas, con confirmación automática de regreso a tu pedido.
                  </p>
                </div>
              )}

              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-line bg-bone p-3.5 text-xs">
                <input
                  id="marketing-consent"
                  type="checkbox"
                  checked={marketingConsent}
                  onChange={(e) => setMarketingConsent(e.target.checked)}
                  className="size-4"
                />
                <label htmlFor="marketing-consent" className="text-ink">
                  Autorizo el envío de notificaciones transaccionales y recordatorios de recuperación de mi carrito por correo electrónico.
                </label>
              </div>
            </section>
          </div>

          {/* Resumen de Orden y Descuentos */}
          <aside className="rounded-2xl border border-line bg-bone-2 p-6 sm:p-8 lg:sticky lg:top-28 lg:col-span-5">
            <h2 className="display-s text-ink">Resumen de tu Pedido</h2>

            <ul className="mt-5 divide-y divide-line border-y border-line">
              {cart.lines.map((line) => (
                <li key={line.id} className="flex items-center gap-3.5 py-3.5">
                  <div className="relative aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-bone">
                    {line.merchandise.image && (
                      <Image
                        src={line.merchandise.image.url}
                        alt={line.merchandise.product.title}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">
                      {line.merchandise.product.title}
                    </p>
                    <p className="text-[11px] text-mute">
                      {line.merchandise.title} · Cant: {line.quantity}
                    </p>
                  </div>
                  <p className="text-xs font-semibold tabular-nums text-ink">
                    {formatMoney(line.cost.totalAmount)}
                  </p>
                </li>
              ))}
            </ul>

            {/* Código de Descuento */}
            <div className="mt-5">
              <label className="block text-xs font-medium text-ink">
                Código Promocional (Ej: <code className="font-mono">AGUAPURA10</code> o{" "}
                <code className="font-mono">RECAMBIO25000</code>)
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="AGUAPURA10"
                  className="flex-1 rounded-xl border border-line bg-bone px-3.5 py-2 text-xs uppercase text-ink focus:border-ink focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setAppliedDiscountCode(discountInput.trim())}
                  className="btn btn-ghost min-h-9 px-4 text-xs"
                >
                  Aplicar
                </button>
              </div>
              {discountError && (
                <p className="mt-1.5 text-xs text-red-700">{discountError}</p>
              )}
              {discountTitle && !discountError && (
                <p className="mt-1.5 text-xs font-medium text-emerald-700">
                  ✓ {discountTitle} (-${discountAmountCop.toLocaleString("es-CO")} COP)
                </p>
              )}
            </div>

            <div className="mt-6 space-y-2.5 border-t border-line pt-4 text-xs sm:text-sm">
              <div className="flex justify-between text-mute">
                <span>Subtotal ({cart.totalQuantity} artículos)</span>
                <span className="tabular-nums text-ink">
                  ${subtotalCop.toLocaleString("es-CO")} COP
                </span>
              </div>
              {discountAmountCop > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Descuento ({appliedDiscountCode})</span>
                  <span className="tabular-nums">
                    -${discountAmountCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
              )}
              <div className="flex justify-between text-mute">
                <span>Envío ({selectedQuote?.carrierName ?? "Nacional"})</span>
                <span className="tabular-nums text-ink">
                  {finalShippingCost === 0
                    ? "GRATIS"
                    : `$${finalShippingCost.toLocaleString("es-CO")} COP`}
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-mute">
                <span>IVA incluido (19% Colombia)</span>
                <span className="tabular-nums">
                  ${includedIvaCop.toLocaleString("es-CO")} COP
                </span>
              </div>
              <div className="flex items-baseline justify-between border-t border-line pt-3 text-base font-semibold text-ink">
                <span>Total a Pagar</span>
                <span className="display-s tabular-nums">
                  ${totalCop.toLocaleString("es-CO")} COP
                </span>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800"
              >
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="btn btn-primary mt-6 w-full"
            >
              {isPending
                ? "Confirmando Pedido y Comprometiendo Stock..."
                : paymentProvider === "CASH_ON_DELIVERY"
                  ? `Confirmar Pedido Contra Entrega · $${totalCop.toLocaleString("es-CO")} COP`
                  : `Continuar al Pago Seguro · $${totalCop.toLocaleString("es-CO")} COP`}
            </button>

            <p className="mt-3 text-center text-[11px] text-mute">
              Protección atómica contra sobreventa y reserva garantizada en bodega.
            </p>
          </aside>

          {/* Barra Inferior Fija para Móvil (One-Thumb Mobile Checkout) */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bone/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl backdrop-blur-md lg:hidden">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-mute">
                  {paymentProvider === "CASH_ON_DELIVERY"
                    ? "Total Contra Entrega"
                    : paymentProvider === "MERCADO_PAGO"
                      ? "Total Mercado Pago"
                      : "Total a Pagar"}
                </span>
                <span className="font-mono text-base font-bold text-ink">
                  ${totalCop.toLocaleString("es-CO")} COP
                </span>
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="btn btn-primary min-h-11 px-5 text-xs font-bold"
              >
                {isPending
                  ? "Procesando..."
                  : paymentProvider === "CASH_ON_DELIVERY"
                    ? "Pedir Contra Entrega"
                    : paymentProvider === "MERCADO_PAGO"
                      ? "Pagar con Mercado Pago"
                      : "Continuar al Pago"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
