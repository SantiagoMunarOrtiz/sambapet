"use client";

import { useRef, useState } from "react";
import {
  submitB2BInquiryAction,
  type B2BActionResult,
  type B2BFormPayload,
} from "@/app/actions/contact";
import { ArrowRight, CheckIcon, VerifiedBadgeIcon } from "@/components/ui/Icons";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

/**
 * Variables de configuración para el Formulario de Proveedores / Mayoristas / B2B:
 * - NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY (ej: Web3Forms https://api.web3forms.com/submit)
 * - NEXT_PUBLIC_FORMSPREE_ENDPOINT (ej: Formspree https://formspree.io/f/xxxxxx)
 * - NEXT_PUBLIC_SUPPLIER_FORM_ENDPOINT (Endpoint personalizado o FormSubmit a munarsantiago1@gmail.com)
 */
const SUPPLIER_WEB3FORMS_KEY = process.env.NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY ?? "";
const SUPPLIER_FORMSPREE_URL = process.env.NEXT_PUBLIC_FORMSPREE_ENDPOINT ?? "";
const SUPPLIER_CUSTOM_ENDPOINT =
  process.env.NEXT_PUBLIC_SUPPLIER_FORM_ENDPOINT ??
  "https://formsubmit.co/ajax/munarsantiago1@gmail.com";

const INITIAL_FORM: B2BFormPayload = {
  name: "",
  company: "",
  email: "",
  country: "",
  productType: "",
  volume: "",
  message: "",
};

const PRODUCT_TYPES = [
  "Purificadores de Grifo Quavite Chrome Pro / Titanium Matte (Mayorista)",
  "Suministro Corporativo de Cartuchos Aragon 5 Etapas",
  "Soluciones para Restaurantes, Cafés y Hoteles (HORECA)",
  "Dotación para Proyectos Inmobiliarios y Constructoras",
  "Distribución Autorizada / Alianza Comercial",
];

const VOLUME_OPTIONS = [
  "Dotación de Oficina / Piloto (10 – 25 Unidades)",
  "25 – 100 Sistemas o Cartuchos / Mes",
  "100 – 500 Unidades / Mes",
  "500+ Unidades / Proyecto Institucional",
  "Requerimiento Corporativo a Medida",
];

/**
 * Sección 06 — Proyectos B2B, HORECA y Distribuidores Mayoristas de Quavite.
 */
export function B2BSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const formInputRef = useRef<HTMLInputElement>(null);

  const [values, setValues] = useState<B2BFormPayload>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<B2BActionResult | null>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const q = gsap.utils.selector(sectionRef);

      gsap.fromTo(
        q("[data-b2b-heading]"),
        { yPercent: 108, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.95,
          stagger: 0.09,
          ease: EASE.expo,
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top 78%",
            once: true,
          },
        },
      );

      gsap.fromTo(
        q("[data-b2b-reveal]"),
        { opacity: 0, y: 28 },
        {
          opacity: 1,
          y: 0,
          duration: 0.85,
          stagger: 0.1,
          ease: EASE.out,
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top 72%",
            once: true,
          },
        },
      );
    },
    { scope: sectionRef },
  );

  const updateField = <K extends keyof B2BFormPayload>(key: K, val: B2BFormPayload[K]) => {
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
        // Dispatch browser-side webhook/relay (Web3Forms / Formspree / FormSubmit endpoint)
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
                      subject: `[Quavite B2B / Proveedores] ${values.company} — ${values.name}`,
                      from_name: "Quavite Colombia B2B",
                      replyto: values.email,
                      Referencia: res.inquiryId ?? "B2B",
                      ...values,
                    }
                  : {
                      _subject: `[Quavite B2B / Proveedores] ${values.company} — ${values.name}`,
                      _replyto: values.email,
                      _template: "table",
                      Referencia: res.inquiryId ?? "B2B",
                      Nombre: values.name,
                      Empresa: values.company,
                      Correo_Corporativo: values.email,
                      Pais_Ciudad: values.country,
                      Linea_de_Interes: values.productType,
                      Volumen_Estimado: values.volume,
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
      ref={sectionRef}
      id="contact"
      aria-labelledby="b2b-heading"
      className="grain relative overflow-hidden bg-char py-16 text-bone sm:py-24 md:py-32"
    >
      <div className="container-x relative z-10">
        <div className="grid items-start gap-10 sm:gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:col-span-5">
            <p data-b2b-reveal className="eyebrow text-sand">
              04 · Empresas, HORECA y Mayoristas
            </p>
            <h2 id="b2b-heading" className="display-l mt-2.5 text-bone sm:mt-4">
              <span className="block overflow-hidden pb-1">
                <span data-b2b-heading className="block">
                  AGUA PURIFICADA
                </span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span data-b2b-heading className="block">
                  PARA TU EMPRESA.
                </span>
              </span>
            </h2>
            <p data-b2b-reveal className="lede mt-3 text-bone/75 sm:mt-4">
              Precios mayoristas para oficinas, restaurantes, hoteles y distribuidores con despacho prioritario en Colombia.
            </p>

            <ul data-b2b-reveal className="mt-4 space-y-1.5 text-xs text-bone/85 sm:text-sm">
              <li>✓ Descuentos por volumen desde 10 unidades</li>
              <li>✓ Facturación electrónica y soporte técnico directo</li>
              <li>✓ Suministro programado de cartuchos Aragon</li>
            </ul>

            <div data-b2b-reveal className="mt-5 sm:mt-7">
              <button
                type="button"
                onClick={() => formInputRef.current?.focus()}
                className="btn btn-light arrow-link w-full md:w-auto"
              >
                Cotizar Proyecto Mayorista <ArrowRight />
              </button>
            </div>
          </div>

          <div data-b2b-reveal className="lg:col-span-7">
            <div className="h-auto w-full rounded-2xl border border-line-dark bg-char-2/90 p-5 shadow-2xl sm:rounded-3xl sm:p-10">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line-dark pb-4 sm:pb-6">
                <div>
                  <h3 className="display-s text-bone">Cotización Mayorista y Corporativa</h3>
                  <p className="mt-1 text-xs text-bone/60 sm:text-sm">
                    Respuesta directa en menos de 24 horas hábiles.
                  </p>
                </div>
                <span className="eyebrow text-sand">B2B Directo</span>
              </div>

              <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4 sm:mt-8 sm:space-y-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
                  <div>
                    <label htmlFor="b2b-name" className="mb-1.5 block text-xs font-medium tracking-wide text-bone/80 sm:mb-2">
                      Nombre *
                    </label>
                    <input
                      ref={formInputRef}
                      id="b2b-name"
                      name="name"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="Tu nombre completo"
                      value={values.name}
                      onChange={(e) => updateField("name", e.target.value)}
                      aria-invalid={Boolean(result?.fieldErrors?.name)}
                      className="field"
                    />
                    {result?.fieldErrors?.name && (
                      <p className="mt-1.5 text-xs text-sand">{result.fieldErrors.name}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="b2b-company" className="mb-1.5 block text-xs font-medium tracking-wide text-bone/80 sm:mb-2">
                      Empresa / Proyecto *
                    </label>
                    <input
                      id="b2b-company"
                      name="company"
                      type="text"
                      required
                      autoComplete="organization"
                      placeholder="Nombre de tu empresa, constructora o comercio"
                      value={values.company}
                      onChange={(e) => updateField("company", e.target.value)}
                      aria-invalid={Boolean(result?.fieldErrors?.company)}
                      className="field"
                    />
                    {result?.fieldErrors?.company && (
                      <p className="mt-1.5 text-xs text-sand">{result.fieldErrors.company}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
                  <div>
                    <label htmlFor="b2b-email" className="mb-1.5 block text-xs font-medium tracking-wide text-bone/80 sm:mb-2">
                      Correo Corporativo *
                    </label>
                    <input
                      id="b2b-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="nombre@empresa.com"
                      value={values.email}
                      onChange={(e) => updateField("email", e.target.value)}
                      aria-invalid={Boolean(result?.fieldErrors?.email)}
                      className="field"
                    />
                    {result?.fieldErrors?.email && (
                      <p className="mt-1.5 text-xs text-sand">{result.fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="b2b-country" className="mb-1.5 block text-xs font-medium tracking-wide text-bone/80 sm:mb-2">
                      País / Ciudad *
                    </label>
                    <input
                      id="b2b-country"
                      name="country"
                      type="text"
                      required
                      autoComplete="country-name"
                      placeholder="Ej. Colombia · Bogotá"
                      value={values.country}
                      onChange={(e) => updateField("country", e.target.value)}
                      aria-invalid={Boolean(result?.fieldErrors?.country)}
                      className="field"
                    />
                    {result?.fieldErrors?.country && (
                      <p className="mt-1.5 text-xs text-sand">{result.fieldErrors.country}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
                  <div>
                    <label htmlFor="b2b-product-type" className="mb-1.5 block text-xs font-medium tracking-wide text-bone/80 sm:mb-2">
                      Línea de Interés *
                    </label>
                    <select
                      id="b2b-product-type"
                      name="productType"
                      required
                      value={values.productType}
                      onChange={(e) => updateField("productType", e.target.value)}
                      aria-invalid={Boolean(result?.fieldErrors?.productType)}
                      className="field"
                    >
                      <option value="" className="text-ink">
                        Selecciona una categoría
                      </option>
                      {PRODUCT_TYPES.map((pt) => (
                        <option key={pt} value={pt} className="text-ink">
                          {pt}
                        </option>
                      ))}
                    </select>
                    {result?.fieldErrors?.productType && (
                      <p className="mt-1.5 text-xs text-sand">{result.fieldErrors.productType}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="b2b-volume" className="mb-1.5 block text-xs font-medium tracking-wide text-bone/80 sm:mb-2">
                      Volumen Aproximado *
                    </label>
                    <select
                      id="b2b-volume"
                      name="volume"
                      required
                      value={values.volume}
                      onChange={(e) => updateField("volume", e.target.value)}
                      aria-invalid={Boolean(result?.fieldErrors?.volume)}
                      className="field"
                    >
                      <option value="" className="text-ink">
                        Selecciona el volumen estimado
                      </option>
                      {VOLUME_OPTIONS.map((vol) => (
                        <option key={vol} value={vol} className="text-ink">
                          {vol}
                        </option>
                      ))}
                    </select>
                    {result?.fieldErrors?.volume && (
                      <p className="mt-1.5 text-xs text-sand">{result.fieldErrors.volume}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="b2b-message" className="mb-1.5 block text-xs font-medium tracking-wide text-bone/80 sm:mb-2">
                    Mensaje *
                  </label>
                  <textarea
                    id="b2b-message"
                    name="message"
                    rows={4}
                    required
                    placeholder="Cuéntanos el número de puntos de hidratación, acabado preferido (Chrome / Titanium) o alcance de distribución…"
                    value={values.message}
                    onChange={(e) => updateField("message", e.target.value)}
                    aria-invalid={Boolean(result?.fieldErrors?.message)}
                    className="field min-h-28 resize-y"
                  />
                  {result?.fieldErrors?.message && (
                    <p className="mt-1.5 text-xs text-sand">{result.fieldErrors.message}</p>
                  )}
                </div>

                {result && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`rounded-2xl border p-4 text-sm ${
                      result.ok
                        ? "border-emerald-500/45 bg-emerald-500/15 text-bone"
                        : "border-sand/40 bg-sand/10 text-sand"
                    }`}
                  >
                    {result.ok ? (
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-emerald-500 text-char">
                          <CheckIcon size={14} />
                        </span>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-bone">
                              ¡Solicitud Corporativa Enviada!
                            </p>
                            {result.inquiryId && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-bone/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-sand">
                                <VerifiedBadgeIcon size={12} />
                                {result.inquiryId}
                              </span>
                            )}
                          </div>
                          <p className="text-xs leading-relaxed text-bone/85">{result.message}</p>
                        </div>
                      </div>
                    ) : (
                      <p>{result.message}</p>
                    )}
                  </div>
                )}

                <div className="flex flex-col items-stretch justify-between gap-4 pt-2 md:flex-row md:items-center">
                  <p className="text-xs text-bone/55">
                    Atención directa por el equipo de ingeniería comercial de Quavite.
                  </p>
                  <button
                    id="b2b-submit"
                    type="submit"
                    disabled={submitting}
                    aria-busy={submitting}
                    className="btn btn-light arrow-link w-full md:w-auto"
                  >
                    {submitting ? (
                      <>
                        <span
                          className="size-4 animate-spin rounded-full border-2 border-ink/25 border-t-ink"
                          aria-hidden
                        />
                        <span>Enviando Solicitud…</span>
                      </>
                    ) : (
                      <>
                        <span>Enviar Solicitud</span>
                        <ArrowRight />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
