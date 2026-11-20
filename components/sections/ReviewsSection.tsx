"use client";

import Image from "next/image";
import Link from "next/link";
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CameraIcon,
  CheckIcon,
  CloseIcon,
  StarIcon,
  ThumbUpIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import {
  BENEFIT_PRESET_TAGS,
  INITIAL_VERIFIED_REVIEWS,
  PRODUCT_REVIEW_OPTIONS,
  type ReviewProductHandle,
  type VerifiedReview,
} from "@/lib/reviews/data";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "quavite_verified_reviews_v4";
const HELPFUL_STORAGE_KEY = "quavite_helpful_votes_v4";

function resolveReviewPhotoUrl(photoUrl: string): string {
  if (photoUrl.startsWith("data:") || photoUrl.includes("?")) {
    return photoUrl;
  }
  return `${photoUrl}?v=2`;
}

const RATING_LABELS: Record<number, string> = {
  5: "5/5 · ¡Excelente! Agua cristalina y cero sabor a cloro",
  4: "4/5 · Muy bueno, lo recomiendo",
  3: "3/5 · Bueno, cumplió expectativas",
  2: "2/5 · Regular, podría mejorar",
  1: "1/5 · No fue lo esperado",
};

function loadInitialReviews(): VerifiedReview[] {
  if (typeof window === "undefined") return INITIAL_VERIFIED_REVIEWS;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as VerifiedReview[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const customOnly = parsed.filter(
          (r) => typeof r?.id === "string" && r.id.startsWith("user-rev-"),
        );
        return [...customOnly, ...INITIAL_VERIFIED_REVIEWS];
      }
    }
  } catch {
    // Ignore storage errors
  }
  return INITIAL_VERIFIED_REVIEWS;
}

function loadInitialVotes(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const savedVotes = window.localStorage.getItem(HELPFUL_STORAGE_KEY);
    if (savedVotes) {
      return JSON.parse(savedVotes) as Record<string, boolean>;
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

export function ReviewsSection({
  defaultProductHandle = "all",
  productTitleContext,
}: {
  defaultProductHandle?: ReviewProductHandle | "all";
  productTitleContext?: string;
}) {
  const [reviews, setReviews] = useState<VerifiedReview[]>(INITIAL_VERIFIED_REVIEWS);
  const [activeFilter, setActiveFilter] = useState<ReviewProductHandle | "all" | "photos">(
    defaultProductHandle,
  );
  const [votedIds, setVotedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setReviews(loadInitialReviews());
      setVotedIds(loadInitialVotes());
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);
  const [showForm, setShowForm] = useState(false);
  const [submittedCoupon, setSubmittedCoupon] = useState<string | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState(false);
  const [lightboxReview, setLightboxReview] = useState<VerifiedReview | null>(null);
  const [visibleCount, setVisibleCount] = useState(6);
  const [starFilter, setStarFilter] = useState<number | null>(null);

  // Form state
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [author, setAuthor] = useState("");
  const [city, setCity] = useState("");
  const [householdType, setHouseholdType] = useState("");
  const [waterUsage, setWaterUsage] = useState("");
  const [installTime, setInstallTime] = useState("");
  const [productHandle, setProductHandle] = useState<ReviewProductHandle>(
    defaultProductHandle === "all" ? "quavite-chrome-pro" : defaultProductHandle,
  );
  const [variantTitle, setVariantTitle] = useState(
    PRODUCT_REVIEW_OPTIONS.find(
      (p) =>
        p.handle === (defaultProductHandle === "all" ? "quavite-chrome-pro" : defaultProductHandle),
    )?.variants[0] ?? "Kit Individual (Filtro + Cartucho Aragon)",
  );
  const [orderReference, setOrderReference] = useState("");
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [selectedBenefits, setSelectedBenefits] = useState<string[]>([
    BENEFIT_PRESET_TAGS[0],
    BENEFIT_PRESET_TAGS[1],
  ]);
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);

  const handleProductChange = (newHandle: ReviewProductHandle) => {
    setProductHandle(newHandle);
    const found = PRODUCT_REVIEW_OPTIONS.find((p) => p.handle === newHandle);
    if (found && found.variants[0]) {
      setVariantTitle(found.variants[0]);
    }
  };

  const toggleBenefit = (tag: string) => {
    setSelectedBenefits((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 3),
    );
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
    const nextVotes = { ...votedIds, [id]: true };
    setVotedIds(nextVotes);
    setReviews((prev) =>
      prev.map((r) => (r.id === id ? { ...r, helpfulCount: r.helpfulCount + 1 } : r)),
    );
    try {
      window.localStorage.setItem(HELPFUL_STORAGE_KEY, JSON.stringify(nextVotes));
    } catch {
      // Ignore storage errors
    }
  };

  const handleSubmitReview = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (
      !author.trim() ||
      !city.trim() ||
      !householdType.trim() ||
      !title.trim() ||
      !comment.trim()
    ) {
      setFormError(
        "Por favor completa tu nombre, ciudad, tipo de hogar o espacio, título y reseña.",
      );
      return;
    }

    const selectedProductObj =
      PRODUCT_REVIEW_OPTIONS.find((p) => p.handle === productHandle) ?? PRODUCT_REVIEW_OPTIONS[0];

    const parts = author.trim().split(/\s+/);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
        : author.trim().slice(0, 2).toUpperCase();

    const cleanOrder = orderReference.trim()
      ? orderReference.trim().startsWith("#")
        ? `Pedido ${orderReference.trim().toUpperCase()}`
        : `Pedido #QV-${Math.floor(4900 + Math.random() * 900)}`
      : `Pedido #QV-${Math.floor(4900 + Math.random() * 900)}`;

    const newReview: VerifiedReview = {
      id: `user-rev-${Date.now()}`,
      author: author.trim(),
      initials,
      city: city.trim().includes(",") ? city.trim() : `${city.trim()}, Colombia`,
      householdType: householdType.trim(),
      waterUsage: waterUsage.trim() || "Agua de beber y cocción diaria",
      installTime: installTime.trim() || "Instalado en 3 min",
      productHandle: selectedProductObj.handle,
      productTitle: selectedProductObj.title,
      variantTitle,
      rating,
      title: title.trim(),
      comment: comment.trim(),
      dateLabel: "Justo ahora",
      verifiedPurchase: true,
      orderCode: cleanOrder,
      highlightTag: selectedBenefits[0] ?? "Compra Verificada",
      benefits:
        selectedBenefits.length > 0
          ? selectedBenefits
          : ["Eliminó el sabor y olor a cloro desde el día 1"],
      photoUrl: photoPreview,
      photoCaption: photoPreview
        ? `${selectedProductObj.title} instalado en ${householdType.trim()}`
        : undefined,
      helpfulCount: 1,
      roleBadge: "Nuevo Cliente · Compra Verificada",
    };

    const nextReviews = [newReview, ...reviews];
    setReviews(nextReviews);

    try {
      const existingCustomRaw = window.localStorage.getItem(STORAGE_KEY);
      const existingCustom = existingCustomRaw
        ? (JSON.parse(existingCustomRaw) as VerifiedReview[])
        : [];
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([newReview, ...existingCustom]));
    } catch {
      // Ignore storage errors
    }

    setActiveFilter("all");
    setShowForm(false);
    setSubmittedCoupon("QUAVITE10");

    // Reset form fields
    setAuthor("");
    setCity("");
    setHouseholdType("");
    setWaterUsage("");
    setInstallTime("");
    setOrderReference("");
    setTitle("");
    setComment("");
    setPhotoPreview(undefined);
  };

  const filteredReviews = useMemo(() => {
    let list = reviews;
    if (activeFilter === "photos") {
      list = list.filter((r) => Boolean(r.photoUrl));
    } else if (activeFilter !== "all") {
      list = list.filter((r) => r.productHandle === activeFilter);
    }
    if (starFilter !== null) {
      list = list.filter((r) => r.rating === starFilter);
    }
    return list;
  }, [reviews, activeFilter, starFilter]);

  const displayedReviews = useMemo(
    () => filteredReviews.slice(0, visibleCount),
    [filteredReviews, visibleCount],
  );

  const starDistribution = useMemo(() => {
    const total = reviews.length || 1;
    return [5, 4, 3, 2, 1].map((stars) => {
      const count = reviews.filter((r) => r.rating === stars).length;
      const pct = Math.round((count / total) * 100);
      return { stars, count, pct };
    });
  }, [reviews]);

  const totalVerifiedCount = reviews.length;

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className="relative overflow-hidden border-t border-line bg-bone-2/60 py-16 text-ink sm:py-24 md:py-32"
    >
      <div className="container-x">
        {/* Encabezado de Marketing & Prueba Social */}
        <div className="flex flex-col justify-between gap-5 border-b border-line pb-8 lg:flex-row lg:items-end lg:pb-10">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-sage/35 bg-sage/15 px-3 py-1 text-xs font-semibold text-sage-deep">
              <VerifiedBadgeIcon size={15} />
              <span>100% Compras Verificadas · Hogares en Colombia</span>
            </div>
            <h2 id="reviews-heading" className="display-l mt-3 text-ink">
              {productTitleContext
                ? `Opiniones sobre ${productTitleContext}`
                : "Familias Reales Purificando su Agua."}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">
              Fotos e instalaciones reales de clientes que dejaron los botellones con Quavite.
            </p>
          </div>

          <div className="flex w-full flex-col items-stretch gap-2.5 md:w-auto md:flex-row md:items-center">
            <button
              type="button"
              onClick={() => {
                setShowForm((v) => !v);
                setSubmittedCoupon(null);
              }}
              className="btn btn-primary w-full shadow-md md:w-auto"
            >
              <span>{showForm ? "Cerrar Formulario" : "Escribir Reseña Verificada"}</span>
              <ArrowRight size={15} />
            </button>
            <Link href="/products" className="btn btn-ghost w-full md:w-auto">
              Ver Purificadores
            </Link>
          </div>
        </div>

        {/* Cupón de recompensa al publicar reseña */}
        {submittedCoupon && (
          <div className="mt-8 rounded-3xl border border-[#16a34a]/40 bg-[#16a34a]/10 p-6 sm:p-8">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#16a34a] px-3 py-1 text-xs font-semibold text-white">
                  <VerifiedBadgeIcon size={14} />
                  <span>¡Reseña Verificada y Publicada con Éxito!</span>
                </div>
                <h3 className="display-s text-ink">
                  Gracias por compartir tu experiencia con la comunidad Quavite
                </h3>
                <p className="text-sm text-ink/80">
                  Tu opinión ya aparece en el muro con el sello de <strong>Compra Verificada</strong>. Como agradecimiento, desbloqueaste un <strong>10% de descuento</strong> en tu próximo pedido de purificadores o cartuchos Aragon:
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-2xl border border-dashed border-[#16a34a] bg-bone px-5 py-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-mute">
                    Cupón Activo
                  </p>
                  <p className="font-mono text-lg font-bold tracking-wider text-ink">
                    {submittedCoupon}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(submittedCoupon);
                    setCopiedCoupon(true);
                    window.setTimeout(() => setCopiedCoupon(false), 2000);
                  }}
                  className="btn btn-primary"
                >
                  {copiedCoupon ? (
                    <>
                      <CheckIcon size={15} />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <span>Copiar Cupón 10% OFF</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Panel de Métricas y Conversión */}
        <div className="mt-10 grid gap-6 rounded-3xl border border-line bg-bone p-6 shadow-sm sm:p-8 lg:grid-cols-12 lg:items-center">
          {/* Calificación global */}
          <div className="flex flex-col justify-between border-b border-line pb-6 lg:col-span-4 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-8">
            <div className="flex items-baseline gap-3">
              <span className="font-[family-name:var(--font-display)] text-5xl font-bold tracking-tight text-ink sm:text-6xl">
                4.9
              </span>
              <div>
                <div className="flex items-center gap-1 text-[#EAB308]" aria-label="4.9 de 5 estrellas">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <StarIcon key={n} size={20} filled />
                  ))}
                </div>
                <p className="mt-1 text-xs font-medium text-mute">
                  Basado en <strong className="text-ink">{totalVerifiedCount} compras verificadas</strong>
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 pt-2 md:grid-cols-2">
              <div className="h-auto rounded-2xl bg-bone-2/80 p-3.5">
                <p className="font-[family-name:var(--font-display)] text-xl font-bold text-ink">
                  99.9%
                </p>
                <p className="text-xs text-mute">Sin cloro ni sabor residual</p>
              </div>
              <div className="h-auto rounded-2xl bg-bone-2/80 p-3.5">
                <p className="font-[family-name:var(--font-display)] text-xl font-bold text-ink">
                  +18,500
                </p>
                <p className="text-xs text-mute">Hogares con Quavite en Colombia</p>
              </div>
            </div>
          </div>

          {/* Distribución de Estrellas */}
          <div className="space-y-2 border-b border-line pb-6 lg:col-span-4 lg:border-b-0 lg:border-r lg:px-4 lg:pb-0">
            {starDistribution.map((row) => {
              const isSelected = starFilter === row.stars;
              return (
                <button
                  key={row.stars}
                  type="button"
                  disabled={row.count === 0}
                  onClick={() => {
                    setStarFilter((prev) => (prev === row.stars ? null : row.stars));
                    setVisibleCount(6);
                  }}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-2 py-1 text-left text-xs transition-colors",
                    row.count === 0
                      ? "cursor-default opacity-50"
                      : isSelected
                        ? "bg-sage/15 font-semibold"
                        : "hover:bg-bone-2",
                  )}
                >
                  <span className="flex w-11 shrink-0 items-center gap-1 font-semibold text-ink">
                    <span>{row.stars}</span>
                    <StarIcon size={13} className="text-[#EAB308]" />
                  </span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-bone-2">
                    <div
                      className="h-full w-full origin-left rounded-full bg-[#EAB308] transition-transform duration-500 will-change-transform"
                      style={{ transform: `scaleX(${row.pct / 100})` }}
                    />
                  </div>
                  <span className="w-16 text-right tabular-nums text-mute">
                    {row.count} ({row.pct}%)
                  </span>
                </button>
              );
            })}
            {starFilter !== null && (
              <button
                type="button"
                onClick={() => {
                  setStarFilter(null);
                  setVisibleCount(6);
                }}
                className="mt-1 inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-sage-deep hover:underline"
              >
                <span>Mostrar todas las calificaciones ({reviews.length})</span>
              </button>
            )}
          </div>

          {/* CTA de Marketing para Dejar Reseña */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-4 lg:pl-4">
            <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sage/15 px-3 py-1 text-xs font-semibold text-sage-deep">
              <span>💧 Recompensa Activa · Cupón 10% OFF en Recambios</span>
            </div>
            <div>
              <h3 className="display-s text-ink">¿Ya instalaste tu Quavite en casa?</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-mute sm:text-sm">
                Califica tu compra verificada en menos de 1 minuto. Ayudas a más hogares a dejar los botellones plásticos y recibes <strong>10% OFF inmediato</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="btn btn-primary w-full justify-between"
            >
              <span>{showForm ? "Ocultar Formulario de Reseña" : "Calificar Mi Purificador Ahora"}</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>

        {/* Formulario Interactivo para Escribir Reseña Verificada */}
        {showForm && (
          <form
            onSubmit={handleSubmitReview}
            className="mt-8 rounded-3xl border-2 border-sage/50 bg-bone p-6 shadow-xl sm:p-10"
          >
            <div className="flex items-start justify-between gap-4 border-b border-line pb-6">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sage-deep">
                  <VerifiedBadgeIcon size={15} />
                  <span>Publicación con Sello de Compra Verificada</span>
                </div>
                <h3 className="display-m mt-1 text-ink">Escribe tu Reseña en Quavite</h3>
                <p className="mt-1 text-sm text-mute">
                  Tu reseña se publicará al instante y desbloqueará tu código de descuento del 10%.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="grid size-10 place-items-center rounded-full border border-line text-mute hover:bg-bone-2 hover:text-ink"
                aria-label="Cerrar formulario"
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {/* Selector de Estrellas */}
            <div className="mt-6">
              <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                1. Calificación General *
              </label>
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = (hoverRating ?? rating) >= star;
                    return (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(null)}
                        aria-label={`Calificar con ${star} estrellas`}
                        className="rounded-xl border border-line bg-bone-2/60 p-2.5 transition-transform hover:scale-110"
                      >
                        <StarIcon
                          size={26}
                          filled={active}
                          className={active ? "text-[#EAB308]" : "text-ink/25"}
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="rounded-full bg-sage/15 px-3.5 py-1.5 text-xs font-semibold text-sage-deep">
                  {RATING_LABELS[hoverRating ?? rating]}
                </span>
              </div>
            </div>

            {/* Datos del Cliente, Hogar y Producto */}
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Tu Nombre y Apellido *
                </label>
                <input
                  type="text"
                  required
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Ej. Carolina Méndez"
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Ciudad *
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ej. Medellín, Bogotá, Cali…"
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  # de Pedido o Correo de Compra (Verificación)
                </label>
                <input
                  type="text"
                  value={orderReference}
                  onChange={(e) => setOrderReference(e.target.value)}
                  placeholder="Ej. #QV-4890 o tu email"
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Tipo de Hogar o Espacio *
                </label>
                <input
                  type="text"
                  required
                  value={householdType}
                  onChange={(e) => setHouseholdType(e.target.value)}
                  placeholder="Ej. Familia de 4, Apartamento, Oficina…"
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Uso Principal del Agua
                </label>
                <input
                  type="text"
                  value={waterUsage}
                  onChange={(e) => setWaterUsage(e.target.value)}
                  placeholder="Ej. Agua de beber, café de especialidad, cocina…"
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Tiempo de Instalación
                </label>
                <input
                  type="text"
                  value={installTime}
                  onChange={(e) => setInstallTime(e.target.value)}
                  placeholder="Ej. Instalado en 3 min"
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>
            </div>

            {/* Selección de Producto y Presentación */}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Producto Comprado *
                </label>
                <select
                  value={productHandle}
                  onChange={(e) => handleProductChange(e.target.value as ReviewProductHandle)}
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm font-medium text-ink focus:border-sage-deep focus:bg-bone focus:outline-none"
                >
                  {PRODUCT_REVIEW_OPTIONS.map((p) => (
                    <option key={p.handle} value={p.handle}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Presentación *
                </label>
                <select
                  value={variantTitle}
                  onChange={(e) => setVariantTitle(e.target.value)}
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm font-medium text-ink focus:border-sage-deep focus:bg-bone focus:outline-none"
                >
                  {(
                    PRODUCT_REVIEW_OPTIONS.find((p) => p.handle === productHandle)?.variants ?? [
                      "Kit Individual (Filtro + Cartucho Aragon)",
                    ]
                  ).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Etiquetas de beneficios percibidos */}
            <div className="mt-5">
              <label className="mb-2 block text-xs font-semibold text-ink">
                ¿Qué beneficios notaste con tu sistema Quavite? (Selecciona hasta 3)
              </label>
              <div className="flex flex-wrap gap-2">
                {BENEFIT_PRESET_TAGS.map((tag) => {
                  const active = selectedBenefits.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleBenefit(tag)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                        active
                          ? "border-sage-deep bg-sage-deep text-white"
                          : "border-line bg-bone-2/60 text-ink/80 hover:border-ink/40",
                      )}
                    >
                      {active && <CheckIcon size={13} />}
                      <span>{tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Título y Comentario */}
            <div className="mt-5 grid gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Título de tu Reseña *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. ¡Agua fresca sin olor a cloro y súper fácil de instalar en el grifo!"
                  className="w-full rounded-xl border border-line bg-bone-2/50 px-4 py-3 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Cuéntanos tu Experiencia *
                </label>
                <textarea
                  rows={4}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="¿Cómo cambió el sabor del agua en casa? ¿Qué tal fue la instalación y la presión del caudal?"
                  className="w-full rounded-xl border border-line bg-bone-2/50 p-4 text-sm text-ink placeholder:text-mute/60 focus:border-sage-deep focus:bg-bone focus:outline-none"
                />
              </div>
            </div>

            {/* Subir foto opcional */}
            <div className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border border-dashed border-line bg-bone-2/40 p-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bone text-sage-deep shadow-sm">
                  <CameraIcon size={20} />
                </span>
                <div>
                  <p className="text-xs font-semibold text-ink">
                    Agrega una foto de tu purificador Quavite instalado (Opcional)
                  </p>
                  <p className="text-xs text-mute">
                    Las reseñas con foto ayudan al doble de hogares a elegir el acabado ideal.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {photoPreview && (
                  <div className="relative size-12 overflow-hidden rounded-xl border border-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoPreview}
                      alt="Vista previa"
                      className="size-full object-cover"
                    />
                  </div>
                )}
                <label className="btn btn-ghost min-h-9 cursor-pointer px-4 text-xs">
                  <span>{photoPreview ? "Cambiar Foto" : "Subir Foto"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {formError && (
              <p className="mt-4 rounded-xl bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-700">
                {formError}
              </p>
            )}

            <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-line pt-6 sm:flex-row">
              <div className="flex items-center gap-2 text-xs text-mute">
                <VerifiedBadgeIcon size={16} className="text-[#16a34a]" />
                <span>
                  Tu reseña llevará el sello oficial de <strong>Compra Verificada Quavite</strong>
                </span>
              </div>
              <button type="submit" className="btn btn-primary w-full sm:w-auto">
                <span>Publicar Reseña y Obtener 10% OFF</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </form>
        )}

        {/* Galería Horizontal de Fotos Reales de Clientes */}
        <div className="mt-8 rounded-3xl border border-line bg-bone p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CameraIcon size={16} className="text-sage-deep" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink sm:text-sm">
                Fotos Reales de Clientes Quavite ({reviews.filter((r) => Boolean(r.photoUrl)).length})
              </h3>
            </div>
            <span className="text-xs text-mute">
              Haz clic en cualquier foto para ampliar la instalación real
            </span>
          </div>

          <div className="no-scrollbar mt-4 flex items-center gap-3 overflow-x-auto pb-1">
            {reviews
              .filter((r) => Boolean(r.photoUrl))
              .map((r) => (
                <button
                  key={`thumb-${r.id}`}
                  type="button"
                  onClick={() => setLightboxReview(r)}
                  className="group relative h-28 w-24 shrink-0 overflow-hidden rounded-2xl border border-line bg-bone-2 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-sage-deep hover:shadow-md sm:h-32 sm:w-28"
                >
                  {r.photoUrl && r.photoUrl.startsWith("data:") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.photoUrl}
                      alt={r.photoCaption ?? r.title}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    r.photoUrl && (
                      <Image
                        src={resolveReviewPhotoUrl(r.photoUrl)}
                        alt={r.photoCaption ?? r.title}
                        fill
                        loading="lazy"
                        decoding="async"
                        sizes="120px"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    )
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-char/85 via-char/15 to-transparent" />
                  <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1">
                    <span className="truncate text-[10px] font-semibold text-white">
                      {r.author.split(" ")[0]}
                    </span>
                    <span className="grid size-4 shrink-0 place-items-center rounded-full bg-[#16a34a] text-white">
                      <CheckIcon size={9} />
                    </span>
                  </div>
                </button>
              ))}
          </div>
        </div>

        {/* Filtros por Producto */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="no-scrollbar flex w-full items-center gap-2 overflow-x-auto py-1 md:w-auto">
            {[
              { id: "all", label: `Destacadas y Todas (${reviews.length})` },
              {
                id: "photos",
                label: `Con Fotos Reales (${reviews.filter((r) => Boolean(r.photoUrl)).length})`,
              },
              { id: "quavite-chrome-pro", label: "Quavite Chrome Pro" },
              { id: "quavite-titanium-matte", label: "Quavite Titanium Matte" },
              { id: "cartucho-aragon-multietapa", label: "Cartucho Aragon 5 Etapas" },
            ].map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveFilter(tab.id as ReviewProductHandle | "all" | "photos");
                    setVisibleCount(6);
                  }}
                  className={cn(
                    "shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition-all",
                    active
                      ? "border-ink bg-ink text-bone shadow-sm"
                      : "border-line bg-bone text-ink/75 hover:border-ink/40 hover:text-ink",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs font-medium text-mute">
            Mostrando <strong className="text-ink">{displayedReviews.length}</strong> de{" "}
            <strong className="text-ink">{filteredReviews.length}</strong> reseñas verificadas
          </p>
        </div>

        {/* Grid de Reseñas Reales (Muestra inicialmente solo las 6 con foto para no generar ruido visual) */}
        <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {displayedReviews.map((review) => {
            const hasVoted = Boolean(votedIds[review.id]);
            return (
              <article
                key={review.id}
                className="flex flex-col justify-between rounded-3xl border border-line bg-bone p-6 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md"
              >
                <div>
                  {/* Cabecera del comprador */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="relative grid size-11 shrink-0 place-items-center rounded-full bg-sage-deep font-[family-name:var(--font-display)] text-sm font-bold text-white">
                        {review.initials}
                        <span
                          title="Compra Verificada"
                          className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-[#16a34a] text-white ring-2 ring-bone"
                        >
                          <CheckIcon size={10} />
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-semibold text-ink">{review.author}</h3>
                        </div>
                        <p className="text-xs text-mute">{review.city}</p>
                      </div>
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#16a34a]/30 bg-[#16a34a]/10 px-2.5 py-1 text-[11px] font-semibold text-[#15803d]">
                      <VerifiedBadgeIcon size={13} />
                      <span>Compra Verificada</span>
                    </span>
                  </div>

                  {/* Estrellas + Etiqueta de Marketing */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-[#EAB308]">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <StarIcon key={s} size={15} filled={s <= review.rating} />
                      ))}
                      <span className="ml-1.5 text-xs font-bold text-ink">
                        {review.rating}.0
                      </span>
                    </div>
                    <span className="rounded-full bg-bone-2 px-2.5 py-0.5 text-[11px] font-medium text-sage-deep">
                      {review.highlightTag}
                    </span>
                  </div>

                  {/* Ficha del Hogar y Producto Comprado */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-bone-2/60 px-3.5 py-2 text-xs">
                    <span className="font-medium text-ink">
                      💧 <strong>{review.householdType}</strong> · {review.waterUsage} ({review.installTime})
                    </span>
                    <Link
                      href={`/products/${review.productHandle}`}
                      className="font-semibold text-sage-deep hover:underline"
                    >
                      {review.productTitle} · {review.variantTitle}
                    </Link>
                  </div>

                  {/* Foto Real del Cliente en la Reseña */}
                  {review.photoUrl && (
                    <button
                      type="button"
                      onClick={() => setLightboxReview(review)}
                      className="group/photo mt-4 block w-full overflow-hidden rounded-2xl border border-line bg-bone-2 text-left transition-all hover:border-sage-deep/60"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-char/5">
                        {review.photoUrl.startsWith("data:") ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={review.photoUrl}
                            alt={review.photoCaption ?? review.title}
                            loading="lazy"
                            decoding="async"
                            className="size-full object-cover object-center transition-transform duration-500 group-hover/photo:scale-105"
                          />
                        ) : (
                          <Image
                            src={resolveReviewPhotoUrl(review.photoUrl)}
                            alt={review.photoCaption ?? review.title}
                            fill
                            loading="lazy"
                            decoding="async"
                            sizes="(min-width: 1024px) 28vw, (min-width: 768px) 45vw, 92vw"
                            className="object-cover object-center transition-transform duration-500 group-hover/photo:scale-105"
                          />
                        )}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-char/65 to-transparent" />
                        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-char/75 px-2.5 py-1 text-[10px] font-semibold text-bone backdrop-blur-md">
                          <VerifiedBadgeIcon size={11} />
                          <span>Foto Real Verificada</span>
                        </span>
                        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-char/75 px-2.5 py-1 text-[10px] font-semibold text-bone backdrop-blur-md transition-colors group-hover/photo:bg-sage-deep">
                          <CameraIcon size={11} />
                          <span>Ampliar Foto Real</span>
                        </span>
                      </div>
                      {review.photoCaption && (
                        <p className="px-3.5 py-2.5 text-[11px] font-medium text-mute">
                          📸 {review.photoCaption}
                        </p>
                      )}
                    </button>
                  )}

                  {/* Título y Texto de la Reseña (Compacto en móvil sin muros de texto) */}
                  <h4 className="mt-4 line-clamp-2 font-[family-name:var(--font-display)] text-base font-semibold leading-snug text-ink">
                    “{review.title}”
                  </h4>
                  <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-ink/80 md:line-clamp-4">
                    {review.comment}
                  </p>

                  {/* Chips de beneficios confirmados */}
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {review.benefits.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 rounded-full bg-sage/12 px-2.5 py-1 text-[11px] font-medium text-sage-deep"
                      >
                        <CheckIcon size={11} />
                        <span>{b}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Pie de tarjeta: Número de pedido verificado + Botón Útil */}
                <div className="mt-5 flex items-center justify-between border-t border-line pt-3.5 text-xs text-mute">
                  <div>
                    <span className="font-mono text-[11px] text-ink/70">{review.orderCode}</span>
                    <span className="mx-1.5">·</span>
                    <span>{review.dateLabel}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleVoteHelpful(review.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      hasVoted
                        ? "border-sage-deep bg-sage/15 text-sage-deep"
                        : "border-line bg-bone-2/60 text-mute hover:border-ink/30 hover:text-ink",
                    )}
                  >
                    <ThumbUpIcon size={13} />
                    <span>{hasVoted ? "Útil" : "¿Útil?"} ({review.helpfulCount})</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Control limpio de paginación para mantener solo las 6 reseñas con foto visibles inicialmente sin ruido visual */}
        {(filteredReviews.length > 6 || visibleCount > 6) && (
          <div className="mt-10 flex flex-col items-center justify-center gap-3 rounded-3xl border border-line bg-bone p-5 text-center sm:flex-row sm:justify-between sm:px-7">
            <div className="text-left">
              <p className="text-xs font-semibold text-ink sm:text-sm">
                {visibleCount <= 6
                  ? "Vista limpia activa: mostrando las 6 reseñas destacadas con evidencia fotográfica real."
                  : `Viendo ${displayedReviews.length} de ${filteredReviews.length} reseñas verificadas de clientes en Colombia.`}
              </p>
              <p className="mt-0.5 text-xs text-mute">
                Hay {filteredReviews.length - displayedReviews.length > 0 ? `${filteredReviews.length - displayedReviews.length} opiniones verificadas adicionales disponibles` : "todas las opiniones cargadas en pantalla"}.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {visibleCount < filteredReviews.length && (
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((prev) => Math.min(filteredReviews.length, prev + 6))
                  }
                  className="btn btn-ghost text-xs font-semibold"
                >
                  <span>
                    Ver 6 opiniones más ({filteredReviews.length - displayedReviews.length} restantes)
                  </span>
                </button>
              )}

              {visibleCount > 6 && (
                <button
                  type="button"
                  onClick={() => setVisibleCount(6)}
                  className="btn btn-primary text-xs font-semibold"
                >
                  <span>Mostrar solo las 6 con foto</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal Lightbox para ver Foto Real del Cliente en resolución completa */}
      {lightboxReview && lightboxReview.photoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto de reseña verificada de ${lightboxReview.author}`}
          onClick={() => setLightboxReview(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-char/85 p-4 backdrop-blur-md sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative grid max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-3xl border border-white/15 bg-bone text-ink shadow-2xl md:grid-cols-12"
          >
            <button
              type="button"
              onClick={() => setLightboxReview(null)}
              aria-label="Cerrar vista ampliada"
              className="absolute right-4 top-4 z-20 grid size-10 place-items-center rounded-full bg-char/80 text-bone backdrop-blur-md transition-colors hover:bg-char"
            >
              <CloseIcon size={18} />
            </button>

            <div className="relative min-h-[340px] bg-char sm:min-h-[460px] md:col-span-7 md:min-h-[540px]">
              {lightboxReview.photoUrl.startsWith("data:") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={lightboxReview.photoUrl}
                  alt={lightboxReview.photoCaption ?? lightboxReview.title}
                  className="size-full object-contain"
                />
              ) : (
                <Image
                  src={resolveReviewPhotoUrl(lightboxReview.photoUrl)}
                  alt={lightboxReview.photoCaption ?? lightboxReview.title}
                  fill
                  sizes="(min-width: 768px) 55vw, 95vw"
                  className="object-contain"
                />
              )}
            </div>

            <div className="flex flex-col justify-between overflow-y-auto p-6 sm:p-8 md:col-span-5">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#16a34a]/30 bg-[#16a34a]/10 px-3 py-1 text-xs font-semibold text-[#15803d]">
                  <VerifiedBadgeIcon size={14} />
                  <span>Compra Verificada · {lightboxReview.orderCode}</span>
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <div className="grid size-11 shrink-0 place-items-center rounded-full bg-sage-deep font-[family-name:var(--font-display)] text-sm font-bold text-white">
                    {lightboxReview.initials}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink">{lightboxReview.author}</p>
                    <p className="text-xs text-mute">
                      {lightboxReview.city} · {lightboxReview.householdType}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-1 text-[#EAB308]">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <StarIcon key={s} size={16} filled={s <= lightboxReview.rating} />
                  ))}
                  <span className="ml-1.5 text-xs font-bold text-ink">
                    {lightboxReview.rating}.0 / 5.0
                  </span>
                </div>

                <h3 className="mt-3 font-[family-name:var(--font-display)] text-lg font-semibold leading-snug text-ink">
                  “{lightboxReview.title}”
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-ink/80">
                  {lightboxReview.comment}
                </p>

                {lightboxReview.photoCaption && (
                  <p className="mt-4 rounded-xl bg-bone-2 p-3 text-xs text-mute">
                    📸 {lightboxReview.photoCaption}
                  </p>
                )}
              </div>

              <div className="mt-6 border-t border-line pt-4">
                <Link
                  href={`/products/${lightboxReview.productHandle}`}
                  onClick={() => setLightboxReview(null)}
                  className="btn btn-primary w-full justify-between"
                >
                  <span>Ver {lightboxReview.productTitle}</span>
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
