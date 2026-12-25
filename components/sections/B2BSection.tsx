"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  submitB2BInquiryAction,
  type B2BActionResult,
  type B2BFormPayload,
} from "@/app/actions/contact";
import { ArrowRight, CheckIcon, MinusIcon, PlusIcon } from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";

type WholesaleCatalogRef = {
  variantId: string;
  sku: string;
  productTitle: string;
  variantTitle: string;
  unitsPerPack: number;
  unitLabel: string;
  listPriceCop: number;
  imageUrl: string;
  defaultQty: number;
};

const WHOLESALE_REFERENCES: WholesaleCatalogRef[] = [
  {
    variantId: "var-snk-001-caja12",
    sku: "SNK-001-CAJA12",
    productTitle: "Galletas de Hígado Horneadas para Perros",
    variantTitle: "Caja Mayorista x 12 Bolsas (2,4 kg · Contiene 12 Unidades de 200 g)",
    unitsPerPack: 12,
    unitLabel: "Caja x 12 bolsas",
    listPriceCop: 249000,
    imageUrl: "/images/products/liver-biscuits-1.webp",
    defaultQty: 2,
  },
  {
    variantId: "var-ali-001-caja10",
    sku: "ALI-001-CAJA10",
    productTitle: "Alimento Seco Balanceado Horneado para Perros",
    variantTitle: "Caja Mayorista x 10 Bolsas (10 kg · Contiene 10 Unidades de 1 kg)",
    unitsPerPack: 10,
    unitLabel: "Caja x 10 bolsas",
    listPriceCop: 379000,
    imageUrl: "/images/products/dry-food-1.webp",
    defaultQty: 1,
  },
  {
    variantId: "var-eco-001-c500",
    sku: "ALI-002-CAJA10",
    productTitle: "Alimento Seco Horneado Cachorros y Razas Pequeñas",
    variantTitle: "Caja Mayorista x 10 Bolsas de 500 g (5 kg · Contiene 10 Unidades)",
    unitsPerPack: 10,
    unitLabel: "Caja x 10 bolsas (5 kg)",
    listPriceCop: 209000,
    imageUrl: "/images/products/dry-food-2.webp",
    defaultQty: 0,
  },
  {
    variantId: "var-fil-001-ind",
    sku: "SNK-001-UND",
    productTitle: "Galletas de Hígado Horneadas para Perros (Unidades Sueltas)",
    variantTitle: "Bolsa Doypack Resellable x 200 g (1 Unidad)",
    unitsPerPack: 1,
    unitLabel: "Unidad x 200 g",
    listPriceCop: 24900,
    imageUrl: "/images/products/liver-biscuits-2.webp",
    defaultQty: 0,
  },
  {
    variantId: "var-car-001-uni",
    sku: "ALI-001-UND",
    productTitle: "Alimento Seco Balanceado Horneado (Unidades Sueltas)",
    variantTitle: "Bolsa Doypack x 1 kg (1 Unidad)",
    unitsPerPack: 1,
    unitLabel: "Unidad x 1 kg",
    listPriceCop: 42900,
    imageUrl: "/images/products/dry-food-2.webp",
    defaultQty: 0,
  },
];

const DISTRIBUTOR_LINES = [
  "Portafolio Completo de Alimentos para Perros Samba Pet (Alimento Seco + Snacks Horneados)",
  "Snacks y Galletas de Hígado Horneadas por Caja Mayorista (x12 bolsas · 2,4 kg)",
  "Alimento Seco Balanceado Horneado Adultos por Caja Mayorista (x10 bolsas · 10 kg)",
  "Alimento Seco Cachorros y Razas Pequeñas por Caja Mayorista (x10 bolsas · 5 kg)",
  "Dotación para Clínicas Veterinarias, Pet Shops, Guarderías y Criaderos",
];

const WHOLESALE_TIERS = [
  {
    badge: "Escala 01 · Pet Shop & Guardería Canina",
    title: "Aliado Pet Shop (-5% adicional)",
    highlight: "Desde 1 caja (12+ uds base)",
    description:
      "Para tiendas de mascotas, peluquerías caninas y emprendedores que inician con cajas cerradas de alta rotación.",
    perks: [
      "Mínimo mayorista desde 1 caja (10 a 20 unidades base)",
      "5% de descuento adicional sobre el precio de caja mayorista",
      "Despacho en 24–48h desde nuestra planta en Bogotá",
    ],
  },
  {
    badge: "Escala 02 · Clínicas Veterinarias & Agroveterinarias",
    title: "Distribuidor Veterinario (-10% adicional)",
    highlight: "Desde 3 cajas (36+ uds base)",
    description:
      "Para clínicas veterinarias, cadenas de pet shops y comercios con reposición mensual programada.",
    perks: [
      "10% de descuento adicional sobre precios de caja mayorista",
      "Lotes recién horneados con fecha de vencimiento extendida",
      "Fichas nutricionales y material de exhibición Samba Pet",
    ],
  },
  {
    badge: "Escala 03 · Comercializadoras Regionales",
    title: "Mayorista Regional (-15% adicional)",
    highlight: "Desde 10 cajas (120+ uds base)",
    description:
      "Para distribuidores departamentales que abastecen múltiples veterinarias y puntos de venta en Colombia.",
    perks: [
      "15% de descuento adicional institucional y facturación DIAN",
      "Reserva prioritaria de lotes en Planta y CEDI Principal Bogotá",
      "Acompañamiento comercial dedicado y conversión directa a pedido",
    ],
  },
];

export function B2BSection({ standalonePage = false }: { standalonePage?: boolean }) {
  const formInputRef = useRef<HTMLInputElement>(null);

  // Estado de cantidades por referencia en el constructor "Cotizar por volumen"
  const [quantitiesByVariant, setQuantitiesByVariant] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const ref of WHOLESALE_REFERENCES) {
      init[ref.variantId] = ref.defaultQty;
    }
    return init;
  });

  const [values, setValues] = useState<Omit<B2BFormPayload, "quoteSelections">>({
    name: "",
    company: "",
    email: "",
    phone: "",
    country: "",
    productType: DISTRIBUTOR_LINES[0]!,
    volume: "Cajas Mayoristas Seleccionadas en Cotizador",
    message: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<B2BActionResult | null>(null);
  const submitInFlightRef = useRef(false);
  const [draftIdempotencyKey, setDraftIdempotencyKey] = useState<string>(
    () => `b2b-ui-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
  );

  const selectedRefsSummary = useMemo(() => {
    const selected = WHOLESALE_REFERENCES.map((ref) => {
      const qty = Math.max(0, quantitiesByVariant[ref.variantId] ?? 0);
      const totalBaseUnits = qty * ref.unitsPerPack;
      return {
        ...ref,
        quantity: qty,
        totalBaseUnits,
      };
    }).filter((r) => r.quantity > 0);

    const totalBaseUnits = selected.reduce((sum, r) => sum + r.totalBaseUnits, 0);
    const totalBoxesOrPacks = selected.reduce((sum, r) => sum + r.quantity, 0);

    let tierMultiplier = 1;
    let tierLabel = "Tarifa Comercial Base (Agrega 12+ uds base / 1+ caja para escala mayorista)";
    if (totalBaseUnits >= 120) {
      tierMultiplier = 0.85;
      tierLabel = "Escala Mayorista Regional (-15% adicional · 120+ uds base)";
    } else if (totalBaseUnits >= 36) {
      tierMultiplier = 0.9;
      tierLabel = "Escala Distribuidor Veterinario (-10% adicional · 36+ uds base)";
    } else if (totalBaseUnits >= 12) {
      tierMultiplier = 0.95;
      tierLabel = "Escala Aliado Pet Shop (-5% adicional · 12+ uds base)";
    }

    const lines = selected.map((r) => {
      const wholesaleUnitPriceCop = Math.round(r.listPriceCop * tierMultiplier);
      const lineTotalCop = wholesaleUnitPriceCop * r.quantity;
      return {
        ...r,
        wholesaleUnitPriceCop,
        lineTotalCop,
      };
    });

    const listSubtotalCop = lines.reduce((sum, l) => sum + l.listPriceCop * l.quantity, 0);
    const estimatedSubtotalCop = lines.reduce((sum, l) => sum + l.lineTotalCop, 0);
    const wholesaleSavingsCop = Math.max(0, listSubtotalCop - estimatedSubtotalCop);

    return {
      lines,
      totalBaseUnits,
      totalBoxesOrPacks,
      tierLabel,
      listSubtotalCop,
      estimatedSubtotalCop,
      wholesaleSavingsCop,
    };
  }, [quantitiesByVariant]);

  const setRefQuantity = (variantId: string, nextQty: number) => {
    setQuantitiesByVariant((prev) => ({
      ...prev,
      [variantId]: Math.max(0, Math.min(500, Math.round(nextQty))),
    }));
  };

  const updateField = <K extends keyof typeof values>(key: K, val: (typeof values)[K]) => {
    setValues((prev) => ({ ...prev, [key]: val }));
    if (result?.fieldErrors?.[key]) {
      setResult((prev) =>
        prev
          ? {
              ...prev,
              fieldErrors: { ...prev.fieldErrors, [key]: undefined },
            }
          : null,
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting || submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setSubmitting(true);
    setResult(null);

    try {
      const quoteSelections = selectedRefsSummary.lines.map((l) => ({
        variantId: l.variantId,
        sku: l.sku,
        quantity: l.quantity,
      }));

      const autoVolumeLabel =
        selectedRefsSummary.lines.length > 0
          ? `${selectedRefsSummary.totalBoxesOrPacks} presentaciones (${selectedRefsSummary.totalBaseUnits} uds base · $${selectedRefsSummary.estimatedSubtotalCop.toLocaleString("es-CO")} COP)`
          : values.volume;

      const autoMessage =
        values.message.trim() ||
        `Solicitud de cotización por volumen (${selectedRefsSummary.tierLabel}): ${selectedRefsSummary.lines
          .map((l) => `${l.quantity}x [${l.sku}] ${l.variantTitle}`)
          .join(", ")}.`;

      const res = await submitB2BInquiryAction({
        ...values,
        volume: autoVolumeLabel,
        message: autoMessage,
        quoteSelections,
        idempotencyKey: draftIdempotencyKey,
      });

      setResult(res);
      if (res.ok) {
        setDraftIdempotencyKey(
          `b2b-ui-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        );
      }
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section
      id="cotizar-por-volumen"
      aria-labelledby="distribuidores-heading"
      className={`relative overflow-hidden bg-[#192B46] text-[#FFF8F0] ${
        standalonePage ? "py-12 sm:py-16" : "py-16 sm:py-24 md:py-28"
      }`}
    >
      <div className="container-x relative z-10">
        {/* Cabecera de Cotizar por Volumen */}
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#E2A856]/40 bg-white/10 px-4 py-1.5 text-xs font-semibold text-[#E2A856] backdrop-blur-md">
            <span className="relative flex size-6 items-center justify-center overflow-hidden rounded-full bg-white p-0.5">
              <Image
                src={site.logo}
                alt="Samba Pet"
                width={22}
                height={22}
                className="h-full w-full object-contain"
              />
            </span>
            <span>Canal Mayorista y Distribuidores · {site.legalName}</span>
          </div>

          <h1
            id="distribuidores-heading"
            className="display-l mt-4 text-balance text-white"
          >
            Cotizar por Volumen · Samba Pet
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-[#FFF8F0]/85">
            Selecciona varias referencias y cantidades por caja o unidad para tu <strong className="text-[#E2A856]">pet shop, clínica veterinaria o distribuidora</strong>. Envía una sola solicitud y recíbela en nuestro CRM con la escala mayorista aplicada.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid="section-distributor-btn"
              onClick={() => {
                const formEl = document.getElementById("formulario-distribuidor");
                formEl?.scrollIntoView({ behavior: "smooth", block: "start" });
                window.setTimeout(() => formInputRef.current?.focus({ preventScroll: true }), 350);
              }}
              className="btn btn-primary"
            >
              <span>Quiero ser distribuidor</span>
              <ArrowRight size={16} />
            </button>
            <Link
              href="/products"
              className="btn border border-white/25 bg-white/10 text-white hover:bg-white hover:text-[#192B46]"
            >
              Ver productos
            </Link>
          </div>
        </div>

        {/* Escalas Mayoristas Definidas */}
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {WHOLESALE_TIERS.map((tier) => (
            <div
              key={tier.title}
              className="flex flex-col justify-between rounded-2xl border border-white/15 bg-white/[0.06] p-6 backdrop-blur-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#E2A856]">
                    {tier.badge}
                  </span>
                  <span className="rounded-full bg-[#B94417] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    {tier.highlight}
                  </span>
                </div>
                <h2 className="display-s mt-3 text-white">{tier.title}</h2>
                <p className="mt-2 text-xs leading-relaxed text-[#FFF8F0]/80">
                  {tier.description}
                </p>
                <ul className="mt-4 space-y-2 border-t border-white/10 pt-4 text-xs text-[#FFF8F0]/90">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2">
                      <span className="mt-0.5 text-[#E2A856]">
                        <CheckIcon size={14} />
                      </span>
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>

        {/* Constructor Multi-Referencia + Formulario Único al CRM */}
        <div className="mt-12 grid items-start gap-8 lg:grid-cols-12">
          {/* Paso 1: Selección de múltiples referencias y cantidades */}
          <div className="rounded-3xl border border-white/15 bg-white text-[#192B46] p-6 shadow-xl sm:p-8 lg:col-span-7">
            <span className="rounded-full bg-[#FFF8F0] px-3 py-1 font-mono text-xs font-bold text-[#B94417]">
              PASO 1 · SELECCIONA REFERENCIAS Y CANTIDADES
            </span>
            <h2 className="display-m mt-2.5 text-[#192B46]">
              Referencias disponibles por caja y unidad
            </h2>
            <p className="mt-1 text-xs text-[#273447] sm:text-sm">
              Ajusta las cantidades de cada SKU. Las cajas mayoristas indican cuántas unidades individuales contienen y aplican escala automática por volumen:
            </p>

            <div className="mt-5 divide-y divide-line border-y border-line">
              {WHOLESALE_REFERENCES.map((ref) => {
                const qty = quantitiesByVariant[ref.variantId] ?? 0;
                const totalUnits = qty * ref.unitsPerPack;
                return (
                  <div
                    key={ref.variantId}
                    className={`flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center ${
                      qty > 0 ? "bg-[#FFF8F0]/70 -mx-3 px-3 rounded-xl" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-line bg-[#FFF8F0]">
                        <Image
                          src={ref.imageUrl}
                          alt={ref.productTitle}
                          fill
                          sizes="64px"
                          className="object-cover"
                        />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[#192B46] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                            {ref.sku}
                          </span>
                          <span className="rounded-full bg-[#F5EBDD] px-2.5 py-0.5 text-[11px] font-bold text-[#B94417]">
                            {ref.unitsPerPack > 1
                              ? `Contiene ${ref.unitsPerPack} unidades`
                              : "1 unidad individual"}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-[#192B46]">
                          {ref.productTitle}
                        </p>
                        <p className="text-xs text-[#273447]">{ref.variantTitle}</p>
                        <p className="mt-1 font-mono text-xs font-bold text-[#192B46]">
                          Precio lista: ${ref.listPriceCop.toLocaleString("es-CO")} COP / {ref.unitLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                      <div className="inline-flex items-center rounded-full border border-[#192B46]/25 bg-white">
                        <button
                          type="button"
                          onClick={() => setRefQuantity(ref.variantId, qty - 1)}
                          className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#FFF8F0]"
                          aria-label={`Disminuir cantidad de ${ref.sku}`}
                        >
                          <MinusIcon />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={500}
                          value={qty}
                          onChange={(e) => setRefQuantity(ref.variantId, Number(e.target.value) || 0)}
                          aria-label={`Cantidad de ${ref.sku}`}
                          className="w-12 text-center font-mono text-sm font-bold text-[#192B46] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setRefQuantity(ref.variantId, qty + 1)}
                          className="grid size-9 place-items-center rounded-full text-[#192B46] hover:bg-[#FFF8F0]"
                          aria-label={`Aumentar cantidad de ${ref.sku}`}
                        >
                          <PlusIcon />
                        </button>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[#273447]">
                        {qty > 0
                          ? `${totalUnits} uds base · $${(qty * ref.listPriceCop).toLocaleString("es-CO")} COP`
                          : "Sin seleccionar"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Resumen Dinámico de Escala Mayorista */}
            <div className="mt-5 rounded-2xl border border-[#192B46]/15 bg-[#FFF8F0] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                  Escala Aplicada:
                </span>
                <span className="rounded-full bg-[#192B46] px-3 py-1 text-xs font-bold text-white">
                  {selectedRefsSummary.tierLabel}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3 text-center">
                <div>
                  <span className="block text-[11px] text-[#273447]">Referencias</span>
                  <strong className="font-mono text-base text-[#192B46]">
                    {selectedRefsSummary.lines.length} SKUs
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px] text-[#273447]">Unidades Físicas Totales</span>
                  <strong className="font-mono text-base text-[#192B46]">
                    {selectedRefsSummary.totalBaseUnits} uds
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px] text-[#273447]">Subtotal Mayorista Est.</span>
                  <strong className="font-mono text-base text-[#B94417]">
                    ${selectedRefsSummary.estimatedSubtotalCop.toLocaleString("es-CO")} COP
                  </strong>
                </div>
              </div>
              {selectedRefsSummary.wholesaleSavingsCop > 0 && (
                <p className="mt-2.5 text-right text-xs font-bold text-[#B94417]">
                  Ahorro por escala de volumen: -${selectedRefsSummary.wholesaleSavingsCop.toLocaleString("es-CO")} COP
                </p>
              )}
            </div>
          </div>

          {/* Paso 2: Datos del Comercio y Envío de Solicitud Única al CRM */}
          <div
            id="formulario-distribuidor"
            className="scroll-mt-28 rounded-3xl border border-white/15 bg-white text-[#192B46] p-6 shadow-xl sm:p-8 lg:col-span-5"
          >
            <span className="rounded-full bg-[#FFF8F0] px-3 py-1 font-mono text-xs font-bold text-[#B94417]">
              PASO 2 · FORMULARIO PARA DISTRIBUIDORES SAMBA PET
            </span>
            <h2 className="display-s mt-2.5 text-[#192B46]">
              Quiero ser distribuidor · Solicitud al CRM
            </h2>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              <div>
                <label htmlFor="b2b-name" className="block text-xs font-bold text-[#192B46]">
                  Nombre completo de contacto *
                </label>
                <input
                  ref={formInputRef}
                  id="b2b-name"
                  type="text"
                  required
                  value={values.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  placeholder="Ej. Dra. Juliana Mejía"
                  className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
                />
                {result?.fieldErrors?.name && (
                  <p className="mt-1 text-xs text-red-700">{result.fieldErrors.name}</p>
                )}
              </div>

              <div>
                <label htmlFor="b2b-company" className="block text-xs font-bold text-[#192B46]">
                  Pet Shop, Clínica Veterinaria o Empresa (NIT) *
                </label>
                <input
                  id="b2b-company"
                  type="text"
                  required
                  value={values.company}
                  onChange={(e) => updateField("company", e.target.value)}
                  placeholder="Ej. Clínica Veterinaria & Pet Shop Sabuesos SAS"
                  className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
                />
                {result?.fieldErrors?.company && (
                  <p className="mt-1 text-xs text-red-700">{result.fieldErrors.company}</p>
                )}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="b2b-email" className="block text-xs font-bold text-[#192B46]">
                    Correo corporativo *
                  </label>
                  <input
                    id="b2b-email"
                    type="email"
                    required
                    value={values.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    placeholder="compras@petshop.co"
                    className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
                  />
                  {result?.fieldErrors?.email && (
                    <p className="mt-1 text-xs text-red-700">{result.fieldErrors.email}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="b2b-phone" className="block text-xs font-bold text-[#192B46]">
                    Celular / WhatsApp *
                  </label>
                  <input
                    id="b2b-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    value={values.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    placeholder="315 589 4782"
                    className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
                  />
                  {result?.fieldErrors?.phone && (
                    <p className="mt-1 text-xs text-red-700">{result.fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="b2b-city" className="block text-xs font-bold text-[#192B46]">
                  Ciudad y Departamento en Colombia *
                </label>
                <input
                  id="b2b-city"
                  type="text"
                  required
                  value={values.country}
                  onChange={(e) => updateField("country", e.target.value)}
                  placeholder="Ej. Medellín, Antioquia"
                  className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
                />
                {result?.fieldErrors?.country && (
                  <p className="mt-1 text-xs text-red-700">{result.fieldErrors.country}</p>
                )}
              </div>

              <div>
                <label htmlFor="b2b-notes" className="block text-xs font-bold text-[#192B46]">
                  Notas adicionales o frecuencia de entrega
                </label>
                <textarea
                  id="b2b-notes"
                  rows={3}
                  value={values.message}
                  onChange={(e) => updateField("message", e.target.value)}
                  placeholder="Indica tu NIT, dirección de entrega o si requieres facturación electrónica mensual..."
                  className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-sm text-[#192B46] focus:border-[#B94417] focus:outline-none"
                />
                {result?.fieldErrors?.message && (
                  <p className="mt-1 text-xs text-red-700">{result.fieldErrors.message}</p>
                )}
              </div>

              {result && (
                <div
                  role="status"
                  className={`rounded-2xl border p-4 text-xs leading-relaxed ${
                    result.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-red-300 bg-red-50 text-red-900"
                  }`}
                >
                  <p className="font-bold">{result.message}</p>
                  {result.ok && result.quoteItems && result.quoteItems.length > 0 && (
                    <ul className="mt-2 space-y-1 font-mono text-[11px]">
                      {result.quoteItems.map((item) => (
                        <li key={item.sku}>
                          • {item.quantity}× [{item.sku}] ({item.totalBaseUnits} uds) = $
                          {item.lineTotalCop.toLocaleString("es-CO")} COP
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary w-full"
              >
                {submitting
                  ? "Enviando cotización por volumen..."
                  : `Enviar cotización por volumen (${selectedRefsSummary.lines.length} referencias)`}
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
