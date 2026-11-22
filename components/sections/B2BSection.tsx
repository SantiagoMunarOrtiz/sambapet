"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  submitB2BInquiryAction,
  type B2BActionResult,
  type B2BFormPayload,
} from "@/app/actions/contact";
import { ArrowRight, CheckIcon, VerifiedBadgeIcon } from "@/components/ui/Icons";
import { site } from "@/lib/utils/site";

const SUPPLIER_WEB3FORMS_KEY = process.env.NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY ?? "";
const SUPPLIER_FORMSPREE_URL = process.env.NEXT_PUBLIC_FORMSPREE_ENDPOINT ?? "";
const SUPPLIER_CUSTOM_ENDPOINT =
  process.env.NEXT_PUBLIC_SUPPLIER_FORM_ENDPOINT ??
  "https://formsubmit.co/ajax/munarsantiago1@gmail.com";

const INITIAL_FORM: B2BFormPayload = {
  name: "",
  company: "",
  email: "",
  phone: "",
  country: "",
  productType: "Distribución de Productos Ecológicos y Bolsas Compostables VIDECOL",
  volume: "100 – 500 Unidades o Paquetes / Mes",
  message: "",
};

const DISTRIBUTOR_LINES = [
  "Distribución de Productos Ecológicos y Bolsas Compostables VIDECOL",
  "Distribución de Filtros de Agua y Cartuchos Geyser Aragon",
  "Portafolio Completo VIDECOL (Filtros de Agua + Productos Ecológicos)",
  "Alianza para Restaurantes, Cafés, Hoteles y Supermercados (HORECA)",
  "Comercializadora Regional / Punto de Venta Autorizado",
];

const VOLUME_OPTIONS = [
  "Kit Inicial de Distribuidor (25 – 100 Unidades / Paquetes)",
  "100 – 500 Unidades o Paquetes / Mes",
  "500 – 2.000 Unidades o Cajas Mayoristas / Mes",
  "2.000+ Unidades / Distribución Regional Exclusiva",
];

const DISTRIBUTOR_TIERS = [
  {
    badge: "Nivel 01 · Punto de Venta & Eco-Market",
    title: "Aliado Comercial",
    highlight: "Pedido mínimo flexible",
    description:
      "Ideal para tiendas ecológicas, mercados saludables, ferreterías especializadas y emprendedores en cualquier ciudad de Colombia.",
    perks: [
      "Precios mayoristas por caja y pack desde la primera orden",
      "Catálogo digital y fichas técnicas certificadas",
      "Despacho en 24–72h desde Bogotá y Medellín",
    ],
  },
  {
    badge: "Nivel 02 · HORECA & Supermercados",
    title: "Distribuidor Autorizado",
    highlight: "Escala mayorista preferencial",
    description:
      "Diseñado para comercializadoras de empaques, cadenas gastronómicas, hoteles y distribuidores de soluciones de agua purificada.",
    perks: [
      "Lista de precios escalonada con margen preferencial",
      "Certificados ASTM D6400, EN 13432, BPI y Geyser Aragon",
      "Asesor comercial dedicado y reposición programada",
    ],
  },
  {
    badge: "Nivel 03 · Cobertura Departamental",
    title: "Mayorista Regional",
    highlight: "Volumen institucional",
    description:
      "Para operadores logísticos y distribuidores regionales que abastecen comercios, clínicas, colegios e industria.",
    perks: [
      "Condiciones comerciales corporativas y facturación DIAN",
      "Prioridad de stock en bodegas principales VIDECOL",
      "Acompañamiento técnico y material promocional de marca",
    ],
  },
];

export function B2BSection({ standalonePage = false }: { standalonePage?: boolean }) {
  const formInputRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<B2BFormPayload>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<B2BActionResult | null>(null);

  const updateField = <K extends keyof B2BFormPayload>(
    key: K,
    val: B2BFormPayload[K],
  ) => {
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
    if (submitting) return;
    setSubmitting(true);
    setResult(null);
    try {
      const res = await submitB2BInquiryAction(values);
      setResult(res);
      if (res.ok) {
        const targetUrl = SUPPLIER_WEB3FORMS_KEY
          ? "https://api.web3forms.com/submit"
          : SUPPLIER_FORMSPREE_URL || SUPPLIER_CUSTOM_ENDPOINT;

        if (targetUrl) {
          window
            .fetch(targetUrl, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify(
                SUPPLIER_WEB3FORMS_KEY
                  ? {
                      access_key: SUPPLIER_WEB3FORMS_KEY,
                      subject: `[VIDECOL · Ser Distribuidor] ${values.company} — ${values.name}`,
                      from_name: "VIDECOL Distribuidores",
                      replyto: values.email,
                      Referencia: res.inquiryId ?? "DIST",
                      ...values,
                    }
                  : {
                      _subject: `[VIDECOL · Ser Distribuidor] ${values.company} — ${values.name}`,
                      _replyto: values.email,
                      _template: "table",
                      Referencia: res.inquiryId ?? "DIST",
                      Nombre: values.name,
                      Empresa: values.company,
                      Telefono_WhatsApp: values.phone ?? "",
                      Correo: values.email,
                      Ciudad_Departamento: values.country,
                      Linea_Distribucion: values.productType,
                      Volumen_Mensual: values.volume,
                      Mensaje: values.message,
                    },
              ),
            })
            .catch(() => undefined);
        }
        setValues(INITIAL_FORM);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="distribuidores"
      aria-labelledby="distribuidores-heading"
      className={`relative overflow-hidden bg-gradient-to-b from-[#062E22] via-[#0B231C] to-[#0F172A] text-bone ${
        standalonePage ? "py-12 sm:py-16" : "py-16 sm:py-24 md:py-28"
      }`}
    >
      {/* Efectos sutiles de iluminación */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/4 size-[32rem] rounded-full bg-emerald-500/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 right-1/4 size-[30rem] rounded-full bg-teal-400/10 blur-3xl"
      />

      <div className="container-x relative z-10">
        {/* Cabecera Hero de "Ser Distribuidores" */}
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-4 py-1.5 text-xs font-semibold text-emerald-300 backdrop-blur-md">
            <span className="relative flex size-6 items-center justify-center overflow-hidden rounded-full bg-white p-0.5">
              <Image
                src={site.logo}
                alt="VIDECOL"
                width={22}
                height={22}
                className="h-full w-full object-contain"
              />
            </span>
            <span>Programa Oficial de Alianzas · VIDECOL PRODUCTOS ECOLÓGICOS SAS</span>
          </div>

          <h2
            id="distribuidores-heading"
            className="display-l mt-4 text-balance text-white"
          >
            Conviértete en Distribuidor Autorizado VIDECOL
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-bone/80">
            Distribuye en tu ciudad nuestras dos líneas de alta rotación: <strong className="text-emerald-300">Desechables ecológicos 100% compostables</strong> (bolsas de fécula de maíz, vasos, contenedores de bagazo y cubiertos CPLA) y <strong className="text-sky-300">Filtros de agua con tecnología Geyser Aragon</strong>.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => formInputRef.current?.focus()}
              className="btn bg-[#10B981] text-[#052E16] font-bold hover:bg-[#34D399]"
            >
              <span>Postularme como Distribuidor</span>
              <ArrowRight size={16} />
            </button>
            <Link
              href="/products?linea=ECOLOGICAL_PRODUCTS"
              className="btn border border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              Ver Desechables Ecológicos
            </Link>
            <Link
              href="/products?linea=WATER_FILTERS"
              className="btn border border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              Ver Línea Filtros de Agua
            </Link>
          </div>
        </div>

        {/* Tarjetas de Niveles de Distribución */}
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {DISTRIBUTOR_TIERS.map((tier) => (
            <div
              key={tier.title}
              className="flex flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.05] p-6 backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/40 hover:bg-white/[0.08]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    {tier.badge}
                  </span>
                  <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                    {tier.highlight}
                  </span>
                </div>
                <h3 className="display-s mt-3 text-white">{tier.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-bone/75">
                  {tier.description}
                </p>

                <ul className="mt-5 space-y-2.5 border-t border-white/10 pt-4 text-xs text-bone/90">
                  {tier.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2">
                      <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-emerald-500/25 text-emerald-300">
                        <CheckIcon size={11} />
                      </span>
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>

        {/* Bloque Principal: Beneficios de Distribución + Formulario de Postulación */}
        <div className="mt-12 grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Columna Izquierda: Líneas Disponibles para Distribución */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-3xl border border-emerald-400/25 bg-emerald-950/50 p-6 sm:p-7">
              <p className="eyebrow text-emerald-300">Portafolio Mayorista VIDECOL</p>
              <h3 className="display-s mt-2 text-white">
                Dos líneas con demanda creciente en toda Colombia
              </h3>

              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-300">
                      🌱 LÍNEA 1 · DESECHABLES ECOLÓGICOS
                    </span>
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                      Cajas x 50 a 500 uds
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-bone/80">
                    Bolsas biodegradables de fécula de maíz, vasos de bagazo de caña 12 oz, contenedores portacomidas y cubiertos CPLA con certificaciones ASTM D6400, EN 13432 y OK Compost.
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-300">
                      💧 LÍNEA 2 · FILTROS DE AGUA Y CARTUCHOS
                    </span>
                    <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-sky-200">
                      Alta recompra de cartuchos
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-bone/80">
                    Purificador de grifo VIDECOL (Tecnología Geyser Euro) junto con cartuchos de repuesto Aragon 5 etapas (3.000 L), generando ingresos recurrentes por recambio.
                  </p>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 text-xs">
                <div className="rounded-xl bg-white/5 p-3">
                  <p className="font-mono text-lg font-bold text-emerald-300">24–72h</p>
                  <p className="mt-0.5 text-bone/70">Despacho nacional desde Bogotá y Medellín</p>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <p className="font-mono text-lg font-bold text-emerald-300">100% DIAN</p>
                  <p className="mt-0.5 text-bone/70">Facturación electrónica NIT 901.674.642</p>
                </div>
              </div>
            </div>
          </div>

          {/* Columna Derecha: Formulario "Solicitud para Ser Distribuidor" */}
          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-white/15 bg-white p-6 text-ink shadow-2xl sm:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#047857]">
                    <VerifiedBadgeIcon size={14} />
                    <span>Formulario Oficial · Ser Distribuidores</span>
                  </span>
                  <h3 className="display-s mt-2 text-ink">
                    Solicita la lista de precios mayorista
                  </h3>
                  <p className="mt-1 text-xs text-mute">
                    Completa tus datos comerciales y nuestro equipo de distribución te enviará el catálogo mayorista y escalas de descuento.
                  </p>
                </div>
              </div>

              {result?.ok ? (
                <div className="mt-6 rounded-2xl border border-emerald-600/30 bg-emerald-50 p-6 text-emerald-950">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-full bg-[#047857] text-white">
                      <CheckIcon size={20} />
                    </span>
                    <div>
                      <p className="text-base font-bold">
                        ¡Solicitud de Distribuidor Recibida!
                      </p>
                      <p className="text-xs text-emerald-800">
                        Radicado #{result.inquiryId ?? "DIST-VIDECOL"}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-emerald-900">
                    {result.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => setResult(null)}
                    className="btn mt-5 bg-[#047857] text-white hover:bg-[#065f46]"
                  >
                    Enviar otra solicitud
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
                  {result && !result.ok && (
                    <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                      {result.message}
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="dist-name"
                        className="block text-xs font-semibold uppercase tracking-wider text-mute"
                      >
                        Nombre completo *
                      </label>
                      <input
                        ref={formInputRef}
                        id="dist-name"
                        type="text"
                        required
                        autoComplete="name"
                        value={values.name}
                        onChange={(e) => updateField("name", e.target.value)}
                        placeholder="Ej. Andrés Felipe Morales"
                        className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/40 px-4 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none sm:text-sm"
                      />
                      {result?.fieldErrors?.name && (
                        <p className="mt-1 text-xs text-red-600">
                          {result.fieldErrors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="dist-company"
                        className="block text-xs font-semibold uppercase tracking-wider text-mute"
                      >
                        Negocio / Empresa / Comercializadora *
                      </label>
                      <input
                        id="dist-company"
                        type="text"
                        required
                        autoComplete="organization"
                        value={values.company}
                        onChange={(e) => updateField("company", e.target.value)}
                        placeholder="Ej. EcoEmpaques del Valle SAS"
                        className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/40 px-4 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none sm:text-sm"
                      />
                      {result?.fieldErrors?.company && (
                        <p className="mt-1 text-xs text-red-600">
                          {result.fieldErrors.company}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="dist-email"
                        className="block text-xs font-semibold uppercase tracking-wider text-mute"
                      >
                        Correo electrónico *
                      </label>
                      <input
                        id="dist-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={values.email}
                        onChange={(e) => updateField("email", e.target.value)}
                        placeholder="compras@tuempresa.com"
                        className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/40 px-4 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none sm:text-sm"
                      />
                      {result?.fieldErrors?.email && (
                        <p className="mt-1 text-xs text-red-600">
                          {result.fieldErrors.email}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="dist-phone"
                        className="block text-xs font-semibold uppercase tracking-wider text-mute"
                      >
                        Teléfono / WhatsApp (🇨🇴 Colombia) *
                      </label>
                      <div className="mt-1.5 flex h-12 items-center overflow-hidden rounded-xl border border-line bg-bone/40 focus-within:border-[#047857] focus-within:bg-white">
                        <span className="flex h-full shrink-0 items-center gap-1 border-r border-line bg-emerald-50/80 px-3 font-mono text-xs font-bold text-[#047857]">
                          <span>🇨🇴</span>
                          <span>+57</span>
                        </span>
                        <input
                          id="dist-phone"
                          type="tel"
                          required
                          autoComplete="tel"
                          value={values.phone ?? ""}
                          onChange={(e) => updateField("phone", e.target.value)}
                          placeholder="300 123 4567"
                          className="h-full w-full bg-transparent px-3.5 text-base text-ink focus:outline-none sm:text-sm"
                        />
                      </div>
                      {result?.fieldErrors?.phone && (
                        <p className="mt-1 text-xs text-red-600">
                          {result.fieldErrors.phone}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="dist-city"
                        className="block text-xs font-semibold uppercase tracking-wider text-mute"
                      >
                        Ciudad y Departamento *
                      </label>
                      <input
                        id="dist-city"
                        type="text"
                        required
                        value={values.country}
                        onChange={(e) => updateField("country", e.target.value)}
                        placeholder="Ej. Medellín, Antioquia / Bogotá D.C."
                        className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/40 px-4 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none sm:text-sm"
                      />
                      {result?.fieldErrors?.country && (
                        <p className="mt-1 text-xs text-red-600">
                          {result.fieldErrors.country}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="dist-line"
                        className="block text-xs font-semibold uppercase tracking-wider text-mute"
                      >
                        Línea de interés para distribuir *
                      </label>
                      <select
                        id="dist-line"
                        value={values.productType}
                        onChange={(e) => updateField("productType", e.target.value)}
                        className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/40 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none sm:text-sm"
                      >
                        {DISTRIBUTOR_LINES.map((line) => (
                          <option key={line} value={line}>
                            {line}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="dist-volume"
                        className="block text-xs font-semibold uppercase tracking-wider text-mute"
                      >
                        Volumen mensual proyectado *
                      </label>
                      <select
                        id="dist-volume"
                        value={values.volume}
                        onChange={(e) => updateField("volume", e.target.value)}
                        className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/40 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none sm:text-sm"
                      >
                        {VOLUME_OPTIONS.map((vol) => (
                          <option key={vol} value={vol}>
                            {vol}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="dist-message"
                      className="block text-xs font-semibold uppercase tracking-wider text-mute"
                    >
                      Cuéntanos sobre tu canal de distribución o requerimiento *
                    </label>
                    <textarea
                      id="dist-message"
                      rows={3}
                      required
                      value={values.message}
                      onChange={(e) => updateField("message", e.target.value)}
                      placeholder="Indícanos tu teléfono/WhatsApp de contacto, tipo de clientes que atiendes y qué referencias deseas distribuir (bolsas compostables, vasos, contenedores, filtros de agua, etc.)..."
                      className="mt-1.5 w-full rounded-xl border border-line bg-bone/40 p-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none sm:text-sm"
                    />
                    {result?.fieldErrors?.message && (
                      <p className="mt-1 text-xs text-red-600">
                        {result.fieldErrors.message}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-mute">
                      Respuesta prioritaria por el equipo mayorista de VIDECOL SAS.
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn w-full bg-[#047857] text-white hover:bg-[#065f46] disabled:opacity-50 sm:w-auto"
                    >
                      <span>
                        {submitting
                          ? "Enviando postulación…"
                          : "Quiero Ser Distribuidor VIDECOL"}
                      </span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
