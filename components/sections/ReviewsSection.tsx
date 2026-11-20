"use client";

import Image from "next/image";
import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import {
  getPublishedReviewsAction,
  submitCustomerReviewAction,
} from "@/app/actions/commerce";
import {
  CameraIcon,
  CheckIcon,
  CloseIcon,
  StarIcon,
  ThumbUpIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import type { BusinessLine, CustomerReview } from "@/lib/commerce/types";
import { RESTORED_PUBLISHED_REVIEWS } from "@/lib/commerce/seed";
import {
  PRODUCT_REVIEW_OPTIONS,
  type ReviewProductHandle,
} from "@/lib/reviews/data";
import { cn } from "@/lib/utils";

const HELPFUL_STORAGE_KEY = "videcol_helpful_votes_v1";

const RATING_LABELS: Record<number, string> = {
  5: "5/5 · Excelente calidad y experiencia",
  4: "4/5 · Muy bueno, cumplió lo esperado",
  3: "3/5 · Aceptable, cumple su función",
  2: "2/5 · Regular, tiene aspectos por mejorar",
  1: "1/5 · No cumplió mis expectativas",
};

function formatReviewDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-CO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "VC";
}

export function ReviewsSection({
  defaultProductHandle = "all",
  defaultBusinessLine = "ALL",
  defaultCategory = "ALL",
  strictProductIsolation = false,
  productTitleContext,
  standalonePage = false,
}: {
  defaultProductHandle?: ReviewProductHandle | "all";
  defaultBusinessLine?: "ALL" | BusinessLine;
  defaultCategory?: string;
  strictProductIsolation?: boolean;
  productTitleContext?: string;
  standalonePage?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [reviews, setReviews] = useState<CustomerReview[]>(RESTORED_PUBLISHED_REVIEWS);
  const [loaded, setLoaded] = useState(true);
  const [catalogProducts, setCatalogProducts] = useState<
    Array<{
      id: string;
      handle: string;
      title: string;
      businessLine: BusinessLine;
      category: string;
      variants: string[];
    }>
  >(
    PRODUCT_REVIEW_OPTIONS.map((p) => ({
      id: p.handle,
      handle: p.handle,
      title: p.title,
      businessLine: p.businessLine,
      category: p.category,
      variants: p.variants,
    })),
  );

  const [selectedBusinessLine, setSelectedBusinessLine] = useState<"ALL" | BusinessLine>(
    defaultBusinessLine,
  );
  const [selectedCategory, setSelectedCategory] = useState<string>(defaultCategory);
  const [selectedProductHandle, setSelectedProductHandle] = useState<string>(
    defaultProductHandle,
  );
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [votedIds, setVotedIds] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState(9);

  // Post-delivery / customer review submission modal/form
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState<{
    verifiedPurchase: boolean;
    productTitle: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerCity, setCustomerCity] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [formProductHandle, setFormProductHandle] = useState<string>(
    defaultProductHandle !== "all"
      ? defaultProductHandle
      : PRODUCT_REVIEW_OPTIONS[0]?.handle ?? "quavite-chrome-pro",
  );
  const [variantTitle, setVariantTitle] = useState<string>(
    PRODUCT_REVIEW_OPTIONS.find(
      (p) =>
        p.handle ===
        (defaultProductHandle !== "all"
          ? defaultProductHandle
          : PRODUCT_REVIEW_OPTIONS[0]?.handle),
    )?.variants[0] ?? "Presentación Estándar",
  );
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);

  const loadReviews = useCallback(() => {
    startTransition(async () => {
      try {
        const res = await getPublishedReviewsAction(
          strictProductIsolation && defaultProductHandle !== "all"
            ? { productHandle: defaultProductHandle }
            : undefined,
        );
        if (res.reviews && res.reviews.length > 0) {
          setReviews(res.reviews);
        } else if (strictProductIsolation && defaultProductHandle !== "all") {
          setReviews(
            RESTORED_PUBLISHED_REVIEWS.filter(
              (r) => r.productHandle === defaultProductHandle,
            ),
          );
        }
        if (res.catalogProducts && res.catalogProducts.length > 0) {
          setCatalogProducts(res.catalogProducts);
        }
      } catch {
        // Fallback to empty state
      } finally {
        setLoaded(true);
      }
    });
  }, [strictProductIsolation, defaultProductHandle]);

  useEffect(() => {
    loadReviews();
    const rafId = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem(HELPFUL_STORAGE_KEY);
        if (saved) {
          setVotedIds(JSON.parse(saved) as Record<string, boolean>);
        }
      } catch {
        // Ignore storage error
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [loadReviews]);

  const availableCategories = useMemo(() => {
    const source =
      selectedBusinessLine === "ALL"
        ? catalogProducts
        : catalogProducts.filter((p) => p.businessLine === selectedBusinessLine);
    return Array.from(new Set(source.map((p) => p.category))).filter(Boolean);
  }, [catalogProducts, selectedBusinessLine]);

  const availableProductsForFilter = useMemo(() => {
    return catalogProducts.filter((p) => {
      if (selectedBusinessLine !== "ALL" && p.businessLine !== selectedBusinessLine) {
        return false;
      }
      if (selectedCategory !== "ALL" && p.category !== selectedCategory) {
        return false;
      }
      return true;
    });
  }, [catalogProducts, selectedBusinessLine, selectedCategory]);

  // Filtered reviews according to current view isolation & filters
  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (strictProductIsolation && defaultProductHandle !== "all") {
        if (r.productHandle !== defaultProductHandle) return false;
      } else {
        if (selectedBusinessLine !== "ALL" && r.businessLine !== selectedBusinessLine) {
          return false;
        }
        if (selectedCategory !== "ALL" && r.category !== selectedCategory) {
          return false;
        }
        if (
          selectedProductHandle !== "all" &&
          selectedProductHandle !== "ALL" &&
          r.productHandle !== selectedProductHandle
        ) {
          return false;
        }
      }
      if (starFilter !== null && r.rating !== starFilter) {
        return false;
      }
      return true;
    });
  }, [
    reviews,
    strictProductIsolation,
    defaultProductHandle,
    selectedBusinessLine,
    selectedCategory,
    selectedProductHandle,
    starFilter,
  ]);

  // Summary metrics calculated strictly from published reviews matching the current product/line scope
  const scopedReviewsForSummary = useMemo(() => {
    return reviews.filter((r) => {
      if (strictProductIsolation && defaultProductHandle !== "all") {
        return r.productHandle === defaultProductHandle;
      }
      if (selectedBusinessLine !== "ALL" && r.businessLine !== selectedBusinessLine) {
        return false;
      }
      if (selectedCategory !== "ALL" && r.category !== selectedCategory) {
        return false;
      }
      if (
        selectedProductHandle !== "all" &&
        selectedProductHandle !== "ALL" &&
        r.productHandle !== selectedProductHandle
      ) {
        return false;
      }
      return true;
    });
  }, [
    reviews,
    strictProductIsolation,
    defaultProductHandle,
    selectedBusinessLine,
    selectedCategory,
    selectedProductHandle,
  ]);

  const summary = useMemo(() => {
    const total = scopedReviewsForSummary.length;
    const avg =
      total > 0
        ? Number(
            (
              scopedReviewsForSummary.reduce((acc, r) => acc + r.rating, 0) / total
            ).toFixed(1),
          )
        : 0;
    const verifiedCount = scopedReviewsForSummary.filter((r) => r.verifiedPurchase).length;
    const distribution = [5, 4, 3, 2, 1].map((stars) => {
      const count = scopedReviewsForSummary.filter((r) => r.rating === stars).length;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return { stars, count, pct };
    });
    return { total, avg, verifiedCount, distribution };
  }, [scopedReviewsForSummary]);

  const handleFormProductChange = (newHandle: string) => {
    setFormProductHandle(newHandle);
    const found = catalogProducts.find((p) => p.handle === newHandle);
    if (found && found.variants[0]) {
      setVariantTitle(found.variants[0]);
    }
  };

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVoteHelpful = (id: string) => {
    if (votedIds[id]) return;
    const next = { ...votedIds, [id]: true };
    setVotedIds(next);
    setReviews((prev) =>
      prev.map((r) => (r.id === id ? { ...r, helpfulCount: r.helpfulCount + 1 } : r)),
    );
    try {
      window.localStorage.setItem(HELPFUL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmittedSuccess(null);

    if (!customerName.trim() || !customerEmail.includes("@")) {
      setFormError("Ingresa tu nombre y el correo electrónico usado en tu pedido.");
      return;
    }
    if (title.trim().length < 3 || comment.trim().length < 10) {
      setFormError(
        "Escribe un título breve y un comentario de al menos 10 caracteres sobre el producto.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitCustomerReviewAction({
        productHandle:
          strictProductIsolation && defaultProductHandle !== "all"
            ? defaultProductHandle
            : formProductHandle,
        variantTitle,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerCity: customerCity.trim() || "Colombia",
        orderNumber: orderNumber.trim() || undefined,
        rating,
        title: title.trim(),
        comment: comment.trim(),
        photoUrl: photoPreview,
      });

      setSubmittedSuccess({
        verifiedPurchase: created.verifiedPurchase,
        productTitle: created.productTitle,
      });
      setShowForm(false);
      setCustomerName("");
      setCustomerEmail("");
      setCustomerCity("");
      setOrderNumber("");
      setTitle("");
      setComment("");
      setPhotoPreview(undefined);
      loadReviews();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "No fue posible registrar tu reseña.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeFormProduct =
    catalogProducts.find(
      (p) =>
        p.handle ===
        (strictProductIsolation && defaultProductHandle !== "all"
          ? defaultProductHandle
          : formProductHandle),
    ) ?? catalogProducts[0];

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className={cn(
        "relative overflow-hidden bg-bone text-ink",
        standalonePage ? "py-10 sm:py-14" : "border-t border-line py-16 sm:py-24",
      )}
    >
      <div className="container-x">
        {/* Encabezado y Resumen Calculado de Reseñas Publicadas */}
        <div className="grid gap-8 rounded-3xl border border-emerald-900/12 bg-white p-6 shadow-xs sm:p-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#047857]">
              <VerifiedBadgeIcon size={14} />
              <span>
                {strictProductIsolation && productTitleContext
                  ? `Reseñas del Producto · ${productTitleContext}`
                  : "Reseñas de Clientes · VIDECOL Colombia"}
              </span>
            </div>

            <h2 id="reviews-heading" className="display-m mt-3 text-ink">
              {strictProductIsolation && productTitleContext
                ? `Opiniones sobre ${productTitleContext}`
                : "Lo que opinan nuestros clientes en Colombia"}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute">
              {strictProductIsolation
                ? "Mostrando únicamente las reseñas reales publicadas para este producto. La insignia Compra verificada se otorga automáticamente cuando existe un pedido real asociado."
                : "Explora reseñas reales de compradores de nuestras dos líneas: Filtros de agua Geyser Aragon y Productos ecológicos 100% compostables (bolsas biodegradables, vasos, contenedores y cubiertos)."}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                id="escribir-resena"
                onClick={() => {
                  setSubmittedSuccess(null);
                  setShowForm((prev) => !prev);
                }}
                className="btn bg-[#047857] text-white hover:bg-[#065f46]"
              >
                {showForm ? "Cerrar formulario" : "Escribir una reseña"}
              </button>
              {summary.total > 0 && (
                <span className="text-xs text-mute">
                  {summary.total}{" "}
                  {summary.total === 1 ? "reseña publicada" : "reseñas publicadas"} ·{" "}
                  <strong className="text-[#047857]">
                    {summary.verifiedCount} con compra verificada
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Tarjeta de Resumen de Calificación Real */}
          <div className="rounded-2xl border border-line bg-bone/60 p-5 lg:col-span-5">
            {summary.total > 0 ? (
              <div className="grid gap-5 sm:grid-cols-12 sm:items-center">
                <div className="text-center sm:col-span-5 sm:border-r sm:border-line sm:pr-4">
                  <p className="font-[family-name:var(--font-display)] text-4xl font-bold text-ink">
                    {summary.avg.toFixed(1)}
                  </p>
                  <div className="mt-1 flex items-center justify-center gap-0.5 text-[#EAB308]">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <StarIcon
                        key={n}
                        size={16}
                        filled={n <= Math.round(summary.avg)}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-mute">
                    Basado en {summary.total}{" "}
                    {summary.total === 1 ? "reseña" : "reseñas"}
                  </p>
                </div>

                <div className="space-y-1.5 sm:col-span-7">
                  {summary.distribution.map((row) => (
                    <button
                      key={row.stars}
                      type="button"
                      onClick={() =>
                        setStarFilter((prev) => (prev === row.stars ? null : row.stars))
                      }
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-1.5 py-0.5 text-xs transition-colors",
                        starFilter === row.stars
                          ? "bg-emerald-50 font-semibold text-[#047857]"
                          : "text-mute hover:bg-bone-2",
                      )}
                    >
                      <span className="w-8 text-left font-mono">{row.stars} ★</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                        <div
                          className="h-full rounded-full bg-[#047857]"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right font-mono text-[11px]">
                        {row.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-center">
                <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-emerald-50 text-[#047857]">
                  <StarIcon size={20} />
                </div>
                <p className="mt-2.5 text-sm font-semibold text-ink">
                  Sin calificaciones registradas aún
                </p>
                <p className="mt-1 text-xs leading-relaxed text-mute">
                  En VIDECOL solo mostramos reseñas auténticas de clientes reales. Si ya recibiste tu pedido, comparte tu experiencia.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Confirmación después de enviar reseña */}
        {submittedSuccess && (
          <div className="mt-6 flex items-start justify-between gap-4 rounded-2xl border border-emerald-600/30 bg-emerald-50 p-4 text-sm text-emerald-950">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-[#047857] text-white">
                <CheckIcon size={14} />
              </span>
              <div>
                <p className="font-semibold">
                  ¡Gracias! Tu reseña para {submittedSuccess.productTitle} fue publicada.
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  {submittedSuccess.verifiedPurchase
                    ? "Validamos tu pedido en el sistema y tu reseña lleva la insignia oficial de Compra verificada."
                    : "Tu reseña ha sido registrada. Recuerda que la insignia Compra verificada solo se muestra cuando coincide con un pedido entregado o pagado en el sistema."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubmittedSuccess(null)}
              className="text-emerald-800 hover:text-emerald-950"
              aria-label="Cerrar aviso"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        )}

        {/* Formulario de Recolección Post-Entrega / Reseña de Cliente */}
        {showForm && (
          <form
            onSubmit={handleSubmitReview}
            className="mt-6 rounded-3xl border border-emerald-700/25 bg-white p-6 shadow-md sm:p-8"
          >
            <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
              <div>
                <p className="eyebrow text-[#047857]">Recolección Post-Compra · VIDECOL</p>
                <h3 className="display-s mt-1 text-ink">
                  Comparte tu experiencia real con nuestro producto
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="grid size-9 place-items-center rounded-full border border-line text-mute hover:text-ink"
                aria-label="Cerrar formulario"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {formError}
              </div>
            )}

            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              {/* Selector de Producto (Fijo si estamos en la página de un producto específico) */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Producto reseñado *
                </label>
                {strictProductIsolation && defaultProductHandle !== "all" ? (
                  <input
                    type="text"
                    readOnly
                    value={activeFormProduct?.title ?? productTitleContext ?? defaultProductHandle}
                    className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bone-2 px-3.5 text-sm font-medium text-ink"
                  />
                ) : (
                  <select
                    value={formProductHandle}
                    onChange={(e) => handleFormProductChange(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink focus:border-[#047857] focus:outline-none"
                  >
                    <optgroup label="🌱 Productos ecológicos y compostables">
                      {catalogProducts
                        .filter((p) => p.businessLine === "ECOLOGICAL_PRODUCTS")
                        .map((p) => (
                          <option key={p.handle} value={p.handle}>
                            {p.title}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="💧 Filtros de agua y cartuchos">
                      {catalogProducts
                        .filter((p) => p.businessLine === "WATER_FILTERS")
                        .map((p) => (
                          <option key={p.handle} value={p.handle}>
                            {p.title}
                          </option>
                        ))}
                    </optgroup>
                  </select>
                )}
              </div>

              {/* Presentación / Pack */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Presentación adquirida
                </label>
                <select
                  value={variantTitle}
                  onChange={(e) => setVariantTitle(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink focus:border-[#047857] focus:outline-none"
                >
                  {(activeFormProduct?.variants ?? ["Presentación Estándar"]).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              {/* Calificación en Estrellas (1 a 5 elegibles por igual) */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Tu calificación general *
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = (hoverRating ?? rating) >= star;
                      return (
                        <button
                          key={star}
                          type="button"
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(null)}
                          onClick={() => setRating(star)}
                          className="rounded-lg p-1 transition-transform hover:scale-110"
                          aria-label={`${star} estrellas`}
                        >
                          <StarIcon
                            size={26}
                            filled={active}
                            className={active ? "text-[#EAB308]" : "text-line"}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-medium text-ink">
                    {RATING_LABELS[hoverRating ?? rating]}
                  </span>
                </div>
              </div>

              {/* Nombre del cliente */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Tu nombre o alias público *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ej. Carolina Gómez / Restaurante La Huerta"
                  className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-base text-ink focus:border-[#047857] focus:outline-none sm:text-sm"
                />
              </div>

              {/* Correo electrónico para validar orden */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Correo electrónico de tu compra *
                </label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                  className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-base text-ink focus:border-[#047857] focus:outline-none sm:text-sm"
                />
              </div>

              {/* Ciudad */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Ciudad / Municipio
                </label>
                <input
                  type="text"
                  value={customerCity}
                  onChange={(e) => setCustomerCity(e.target.value)}
                  placeholder="Ej. Bogotá D.C., Medellín, Cali"
                  className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-base text-ink focus:border-[#047857] focus:outline-none sm:text-sm"
                />
              </div>

              {/* Número de Pedido (opcional, para insignia Compra Verificada) */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Número de pedido (opcional para Compra Verificada)
                </label>
                <input
                  type="text"
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="Ej. ORD-2026-1001"
                  className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-mono text-base text-ink focus:border-[#047857] focus:outline-none sm:text-sm"
                />
              </div>

              {/* Título de la reseña */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Título de tu reseña *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Bolsas muy resistentes y realmente compostables / Agua sin sabor a cloro"
                  className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-base text-ink focus:border-[#047857] focus:outline-none sm:text-sm"
                />
              </div>

              {/* Texto de la reseña */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                  Tu opinión detallada *
                </label>
                <textarea
                  rows={4}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Cuéntanos cómo te funcionó el producto, calidad del material, resistencia o facilidad de instalación..."
                  className="mt-1.5 w-full rounded-xl border border-line bg-white p-3.5 text-base text-ink focus:border-[#047857] focus:outline-none sm:text-sm"
                />
              </div>

              {/* Fotografía opcional */}
              <div className="sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-emerald-700/40 bg-emerald-50/50 px-4 py-2.5 text-xs font-semibold text-[#047857] hover:bg-emerald-50">
                  <CameraIcon size={16} />
                  <span>{photoPreview ? "Cambiar foto adjunta" : "Adjuntar foto real del producto (opcional)"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {photoPreview && (
                  <div className="mt-3 flex items-center gap-3">
                    <div className="relative size-16 overflow-hidden rounded-xl border border-line">
                      <Image
                        src={photoPreview}
                        alt="Vista previa"
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setPhotoPreview(undefined)}
                      className="text-xs text-red-600 underline"
                    >
                      Quitar foto
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
              <p className="text-xs text-mute">
                Publicamos reseñas auténticas tanto positivas como críticas constructivas.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="btn bg-[#047857] text-white hover:bg-[#065f46] disabled:opacity-50"
              >
                {submitting ? "Enviando reseña…" : "Publicar reseña"}
              </button>
            </div>
          </form>
        )}

        {/* Controles de Filtro por Línea de Negocio, Categoría y Producto (cuando no estamos aislados a 1 solo producto) */}
        {!strictProductIsolation && (
          <div className="mt-8 space-y-4 rounded-2xl border border-line bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "ALL", label: "Todas las líneas" },
                    { id: "ECOLOGICAL_PRODUCTS", label: "🌱 Productos ecológicos y bolsas" },
                    { id: "WATER_FILTERS", label: "💧 Filtros de agua y cartuchos" },
                  ] as const
                ).map((tab) => {
                  const active = selectedBusinessLine === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setSelectedBusinessLine(tab.id);
                        setSelectedCategory("ALL");
                        setSelectedProductHandle("all");
                      }}
                      className={cn(
                        "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                        active
                          ? "border-[#047857] bg-[#047857] text-white"
                          : "border-line bg-bone/60 text-ink hover:border-[#047857]/40",
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Filtro por Producto y Categoría */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar reseñas por categoría"
                  value={selectedCategory}
                  onChange={(e) => {
                    setSelectedCategory(e.target.value);
                    setSelectedProductHandle("all");
                  }}
                  className="h-9 rounded-xl border border-line bg-bone/50 px-3 text-xs font-medium text-ink focus:border-[#047857] focus:outline-none"
                >
                  <option value="ALL">Todas las categorías</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar reseñas por producto"
                  value={selectedProductHandle}
                  onChange={(e) => setSelectedProductHandle(e.target.value)}
                  className="h-9 max-w-[260px] rounded-xl border border-line bg-bone/50 px-3 text-xs font-medium text-ink focus:border-[#047857] focus:outline-none"
                >
                  <option value="all">Todos los productos</option>
                  {availableProductsForFilter.map((p) => (
                    <option key={p.handle} value={p.handle}>
                      {p.title}
                    </option>
                  ))}
                </select>

                {starFilter !== null && (
                  <button
                    type="button"
                    onClick={() => setStarFilter(null)}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900"
                  >
                    <span>{starFilter} ★</span>
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Listado de Tarjetas de Reseñas o Estado Vacío Invitador */}
        <div className="mt-8">
          {!loaded && isPending ? (
            <div className="rounded-3xl border border-line bg-white p-12 text-center text-sm text-mute">
              Cargando reseñas de clientes…
            </div>
          ) : filteredReviews.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-emerald-800/25 bg-white p-10 text-center sm:p-14">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-[#047857]">
                <VerifiedBadgeIcon size={28} />
              </div>
              <h3 className="display-s mt-4 text-ink">
                {strictProductIsolation && productTitleContext
                  ? `Sé el primero en reseñar ${productTitleContext}`
                  : "Aún no hay reseñas publicadas para este filtro"}
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-mute">
                En VIDECOL nunca publicamos testimonios inventados ni calificaciones artificiales. Todas las reseñas provienen de clientes reales tras recibir sus pedidos de filtros de agua, bolsas biodegradables o empaques compostables.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="btn bg-[#047857] text-white hover:bg-[#065f46]"
                >
                  Escribir una reseña ahora
                </button>
                {(selectedBusinessLine !== "ALL" ||
                  selectedCategory !== "ALL" ||
                  selectedProductHandle !== "all" ||
                  starFilter !== null) &&
                  !strictProductIsolation && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBusinessLine("ALL");
                        setSelectedCategory("ALL");
                        setSelectedProductHandle("all");
                        setStarFilter(null);
                      }}
                      className="btn btn-ghost"
                    >
                      Ver todas las líneas
                    </button>
                  )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {filteredReviews.slice(0, visibleCount).map((rev) => {
                  const isEco = rev.businessLine === "ECOLOGICAL_PRODUCTS";
                  return (
                    <article
                      key={rev.id}
                      className="flex flex-col justify-between rounded-2xl border border-line bg-white p-5 shadow-2xs transition-shadow hover:shadow-md sm:p-6"
                    >
                      <div>
                        {/* Cabecera: Estrellas, Fecha y Línea de Negocio */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-0.5 text-[#EAB308]">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <StarIcon key={n} size={15} filled={n <= rev.rating} />
                            ))}
                          </div>
                          <time
                            dateTime={rev.createdAt}
                            className="text-[11px] font-medium text-mute"
                          >
                            {formatReviewDate(rev.createdAt)}
                          </time>
                        </div>

                        {/* Producto reseñado y categoría */}
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                              isEco
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-sky-100 text-sky-900",
                            )}
                          >
                            <span>{isEco ? "🌱" : "💧"}</span>
                            <span>
                              {isEco ? "Productos ecológicos" : "Filtros de agua"}
                            </span>
                          </span>
                          <span className="truncate rounded-full bg-bone px-2.5 py-0.5 text-[11px] font-medium text-ink">
                            {rev.productTitle}
                          </span>
                        </div>

                        {rev.variantTitle && (
                          <p className="mt-1 text-[11px] text-mute">
                            Presentación: {rev.variantTitle}
                          </p>
                        )}

                        <h3 className="mt-3 text-base font-semibold leading-snug text-ink">
                          {rev.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-mute">
                          {rev.comment}
                        </p>

                        {rev.photoUrl && (
                          <div className="relative mt-4 aspect-[16/10] w-full overflow-hidden rounded-xl border border-line bg-bone">
                            <Image
                              src={rev.photoUrl}
                              alt={rev.photoCaption ?? rev.title}
                              fill
                              unoptimized={rev.photoUrl.startsWith("data:")}
                              className="object-cover"
                            />
                          </div>
                        )}
                      </div>

                      {/* Pie de Tarjeta: Cliente, Ciudad y Compra Verificada Real */}
                      <div className="mt-5 border-t border-line pt-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-900 text-xs font-bold text-white">
                              {getInitials(rev.customerDisplayName)}
                            </span>
                            <div>
                              <p className="text-xs font-semibold text-ink">
                                {rev.customerDisplayName}
                              </p>
                              <p className="text-[11px] text-mute">{rev.city}</p>
                            </div>
                          </div>

                          {rev.verifiedPurchase && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#047857]">
                              <VerifiedBadgeIcon size={13} />
                              <span>Compra verificada</span>
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between text-[11px] text-mute">
                          <span>
                            {rev.verifiedPurchase && rev.orderNumber
                              ? `Pedido verificado #${rev.orderNumber}`
                              : "Opinión de cliente"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleVoteHelpful(rev.id)}
                            disabled={Boolean(votedIds[rev.id])}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 transition-colors",
                              votedIds[rev.id]
                                ? "border-emerald-700/30 bg-emerald-50 text-[#047857]"
                                : "border-line hover:border-ink/40",
                            )}
                          >
                            <ThumbUpIcon size={11} />
                            <span>Útil ({rev.helpfulCount})</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {filteredReviews.length > visibleCount && (
                <div className="mt-8 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + 6)}
                    className="btn btn-ghost"
                  >
                    Mostrar más reseñas ({filteredReviews.length - visibleCount} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
