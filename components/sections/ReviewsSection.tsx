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
  verifyReviewPurchaseEligibilityAction,
} from "@/app/actions/commerce";
import { useSambaPetExperience } from "@/components/storefront/SambaPetExperienceProvider";
import {
  CameraIcon,
  CheckIcon,
  CloseIcon,
  StarIcon,
  ThumbUpIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import type { BusinessLine, CustomerReview } from "@/lib/commerce/types";
import {
  PRODUCT_REVIEW_OPTIONS,
  type ReviewProductHandle,
} from "@/lib/reviews/data";
import { cn } from "@/lib/utils";

const HELPFUL_STORAGE_KEY = "sambapet_helpful_votes_v1";
const PAGE_SIZE = 9;

const RATING_LABELS: Record<number, string> = {
  5: "5/5 · A mi perro le encantó y excelente calidad",
  4: "4/5 · Muy bueno, cumplió lo esperado",
  3: "3/5 · Aceptable, cumple su función",
  2: "2/5 · Regular, tiene aspectos por mejorar",
  1: "1/5 · No cumplió mis expectativas",
};

type ReviewSortMode = "NEWEST" | "HIGHEST" | "LOWEST" | "HELPFUL";

function formatReviewDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-CO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "SP";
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
  mercadoLibreUrl?: string | null;
}) {
  const { openReviewsPanel, reviews: globalSeededReviews } = useSambaPetExperience();
  const [isPending, startTransition] = useTransition();
  const [reviews, setReviews] = useState<CustomerReview[]>(globalSeededReviews);
  const [, setLoaded] = useState(true);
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

  const [selectedCategory, setSelectedCategory] = useState<string>(defaultCategory);
  const [selectedProductHandle, setSelectedProductHandle] = useState<string>(
    defaultProductHandle,
  );
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<ReviewSortMode>("NEWEST");
  const [currentPage, setCurrentPage] = useState(1);
  const [votedIds, setVotedIds] = useState<Record<string, boolean>>({});

  const [showForm, setShowForm] = useState(false);
  const [verifyingPurchase, setVerifyingPurchase] = useState(false);
  const [purchaseVerifiedState, setPurchaseVerifiedState] = useState<{
    eligible: boolean;
    message?: string;
    error?: string;
    orderNumber?: string;
    customerName?: string;
    customerEmail?: string;
    city?: string;
    variantTitle?: string;
  } | null>(null);
  const [invitationToken, setInvitationToken] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState<{
    verifiedPurchase: boolean;
    productTitle: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerCity, setCustomerCity] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [formProductHandle, setFormProductHandle] = useState<string>(
    defaultProductHandle !== "all"
      ? defaultProductHandle
      : PRODUCT_REVIEW_OPTIONS[0]?.handle ?? "galletas-de-higado-samba-pet",
  );
  const [variantTitle, setVariantTitle] = useState<string>(
    PRODUCT_REVIEW_OPTIONS.find(
      (p) =>
        p.handle ===
        (defaultProductHandle !== "all"
          ? defaultProductHandle
          : PRODUCT_REVIEW_OPTIONS[0]?.handle),
    )?.variants[0] ?? "Bolsa Doypack Resellable x 200 g (1 Unidad)",
  );
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | undefined>(undefined);

  const loadReviews = useCallback(() => {
    startTransition(async () => {
      try {
        const res = await getPublishedReviewsAction({
          ...(strictProductIsolation && defaultProductHandle !== "all"
            ? { productHandle: defaultProductHandle }
            : {}),
        });
        if (res.reviews) {
          setReviews(res.reviews);
        }
        if (res.catalogProducts && res.catalogProducts.length > 0) {
          setCatalogProducts(res.catalogProducts);
        }
      } catch {
        // Keep current reviews on transient network error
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
        const params = new URLSearchParams(window.location.search);
        const urlOrder = params.get("orden")?.trim() ?? "";
        const urlInv = params.get("inv")?.trim() ?? "";
        const urlProd = params.get("producto")?.trim() ?? "";
        if (urlProd && defaultProductHandle === "all") {
          setFormProductHandle(urlProd);
        }
        if (urlOrder) setOrderNumber(urlOrder);
        if (urlInv) {
          setInvitationToken(urlInv);
          setShowForm(true);
          const targetHandle =
            (strictProductIsolation && defaultProductHandle !== "all"
              ? defaultProductHandle
              : urlProd || formProductHandle) ?? "galletas-de-higado-samba-pet";
          void verifyReviewPurchaseEligibilityAction({
            productHandle: targetHandle,
            orderNumber: urlOrder || undefined,
            invitationToken: urlInv,
          }).then((verRes) => {
            if (verRes.eligible) {
              setPurchaseVerifiedState({
                eligible: true,
                message: verRes.message,
                orderNumber: verRes.orderNumber,
                customerName: verRes.customerName,
                customerEmail: verRes.customerEmail,
                city: verRes.city,
                variantTitle: verRes.variantTitle,
              });
              setCustomerName(verRes.customerName);
              setCustomerEmail(verRes.customerEmail);
              setCustomerCity(verRes.city);
              setOrderNumber(verRes.orderNumber);
              setVariantTitle(verRes.variantTitle);
            } else {
              setPurchaseVerifiedState({
                eligible: false,
                error: verRes.error,
              });
            }
          });
        }
      } catch {
        // Ignore storage error
      }
    });
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadReviews]);

  const activeFormProduct = useMemo(
    () =>
      catalogProducts.find((p) => p.handle === formProductHandle) ??
      catalogProducts[0],
    [catalogProducts, formProductHandle],
  );

  const filteredReviews = useMemo(() => {
    const targetHandle = strictProductIsolation
      ? defaultProductHandle
      : selectedProductHandle;

    const matching = reviews.filter((r) => {
      if (!r.verifiedPurchase || r.status !== "PUBLISHED" || r.isTestData) {
        return false;
      }
      if (targetHandle !== "all" && r.productHandle !== targetHandle) {
        return false;
      }
      if (
        !strictProductIsolation &&
        defaultBusinessLine !== "ALL" &&
        r.businessLine !== defaultBusinessLine
      ) {
        return false;
      }
      if (
        !strictProductIsolation &&
        selectedCategory !== "ALL" &&
        r.category !== selectedCategory
      ) {
        return false;
      }
      if (starFilter !== null && Math.round(r.rating) !== starFilter) {
        return false;
      }
      return true;
    });

    const sorted = [...matching];
    if (sortBy === "HIGHEST") {
      sorted.sort((a, b) => b.rating - a.rating);
    } else if (sortBy === "LOWEST") {
      sorted.sort((a, b) => a.rating - b.rating);
    } else if (sortBy === "HELPFUL") {
      sorted.sort((a, b) => b.helpfulCount - a.helpfulCount);
    } else {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    return sorted;
  }, [
    reviews,
    strictProductIsolation,
    defaultProductHandle,
    selectedProductHandle,
    defaultBusinessLine,
    selectedCategory,
    starFilter,
    sortBy,
  ]);

  const totalVerifiedCount = filteredReviews.length;
  const averageRating = useMemo(() => {
    if (totalVerifiedCount === 0) return 0;
    const sum = filteredReviews.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / totalVerifiedCount).toFixed(1));
  }, [filteredReviews, totalVerifiedCount]);

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / PAGE_SIZE));
  const paginatedReviews = filteredReviews.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setFormError("La fotografía no debe superar 2.5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVerifyPurchaseStep = async () => {
    if (verifyingPurchase) return;
    setFormError(null);
    const targetHandle =
      strictProductIsolation && defaultProductHandle !== "all"
        ? defaultProductHandle
        : formProductHandle;

    if (!orderNumber.trim() && !customerEmail.trim() && !invitationToken.trim()) {
      setPurchaseVerifiedState({
        eligible: false,
        error: "Ingresa tu número de pedido de Samba Pet (ej. ORD-2026-000001) y tu correo de compra.",
      });
      return;
    }

    setVerifyingPurchase(true);
    try {
      const res = await verifyReviewPurchaseEligibilityAction({
        productHandle: targetHandle,
        customerEmail: customerEmail.trim() || undefined,
        orderNumber: orderNumber.trim() || undefined,
        invitationToken: invitationToken.trim() || undefined,
      });

      if (res.eligible) {
        setPurchaseVerifiedState({
          eligible: true,
          message: res.message,
          orderNumber: res.orderNumber,
          customerName: res.customerName,
          customerEmail: res.customerEmail,
          city: res.city,
          variantTitle: res.variantTitle,
        });
        if (res.customerName) setCustomerName(res.customerName);
        if (res.customerEmail) setCustomerEmail(res.customerEmail);
        if (res.city) setCustomerCity(res.city);
        if (res.orderNumber) setOrderNumber(res.orderNumber);
        if (res.variantTitle) setVariantTitle(res.variantTitle);
      } else {
        setPurchaseVerifiedState({
          eligible: false,
          error:
            res.error ||
            "Solo los compradores que hayan adquirido este producto en Samba Pet pueden publicar una reseña.",
        });
      }
    } catch {
      setPurchaseVerifiedState({
        eligible: false,
        error: "No fue posible verificar tu pedido. Intenta nuevamente.",
      });
    } finally {
      setVerifyingPurchase(false);
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!purchaseVerifiedState?.eligible) {
      setFormError(
        "Solo los compradores que hayan adquirido este producto en Samba Pet pueden dejar una reseña.",
      );
      return;
    }

    if (title.trim().length < 4 || comment.trim().length < 10) {
      setFormError("Por favor escribe un título y tu experiencia con el producto para tu perro.");
      return;
    }

    setSubmitting(true);
    try {
      const targetHandle =
        strictProductIsolation && defaultProductHandle !== "all"
          ? defaultProductHandle
          : formProductHandle;

      const created = await submitCustomerReviewAction({
        productHandle: targetHandle,
        variantTitle,
        rating,
        title: title.trim(),
        comment: comment.trim(),
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerCity: customerCity.trim() || "Colombia",
        orderNumber: orderNumber.trim() || undefined,
        invitationToken: invitationToken.trim() || undefined,
        photoUrl: photoPreview,
      });

      setSubmittedSuccess({
        verifiedPurchase: created.verifiedPurchase,
        productTitle: created.productTitle,
      });
      setShowForm(false);
      setTitle("");
      setComment("");
      setPhotoPreview(undefined);
      loadReviews();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Error al enviar tu reseña. Por favor intenta de nuevo.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoteHelpful = (id: string) => {
    if (votedIds[id]) return;
    const next = { ...votedIds, [id]: true };
    setVotedIds(next);
    try {
      window.localStorage.setItem(HELPFUL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className={cn(
        "relative overflow-hidden border-t border-line bg-[#FFF8F0] text-[#192B46]",
        standalonePage ? "py-10 sm:py-14" : "py-16 sm:py-24",
      )}
    >
      <div className="container-x">
        {/* Encabezado y Resumen con Barras de Estrellas (Diseño Imagen 2 con las 6 Reseñas de Samba Pet) */}
        <div className="grid gap-8 rounded-3xl border border-[#192B46]/12 bg-white p-6 shadow-xs sm:p-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#B94417]/25 bg-[#FFF8F0] px-3.5 py-1 text-xs font-bold text-[#B94417]">
              <VerifiedBadgeIcon size={15} />
              <span>
                {strictProductIsolation && productTitleContext
                  ? `Reseñas de Compradores Verificados · ${productTitleContext}`
                  : "Sistema Oficial de Reseñas Verificadas · Samba Pet Colombia"}
              </span>
            </div>

            <h2 id="reviews-heading" className="display-l mt-3 text-[#192B46]">
              {strictProductIsolation && productTitleContext
                ? `Opiniones Verificadas sobre ${productTitleContext}`
                : "Opiniones de Compradores Verificados en Colombia"}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#273447]">
              En <strong>Samba Pet</strong> solo publicamos reseñas respaldadas por compras reales verificadas en nuestro sistema. Cada reseña con la insignia{" "}
              <strong className="text-emerald-800">✓ Compra verificada</strong> corresponde a un pedido confirmado y entregado.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                id="escribir-resena"
                onClick={() => {
                  setShowForm((v) => !v);
                  setSubmittedSuccess(null);
                }}
                className="btn btn-primary"
              >
                {showForm ? "Cerrar verificación de compra" : "Dejar reseña de mi compra"}
              </button>
              <span className="text-xs font-bold text-emerald-800">
                ✓ {totalVerifiedCount}{" "}
                {totalVerifiedCount === 1
                  ? "compra verificada"
                  : "compras verificadas"}
              </span>
            </div>
          </div>

          {/* Tarjeta Derecha de Calificación Promedio y Barras de Distribución 5★ a 1★ */}
          <div className="rounded-2xl border border-line bg-[#FFF8F0]/65 p-5 lg:col-span-5">
            <div className="grid gap-5 sm:grid-cols-12 sm:items-center">
              <div className="text-center sm:col-span-5 sm:border-r sm:border-line sm:pr-4">
                <p className="font-[family-name:var(--font-display)] text-4xl font-bold text-[#192B46]">
                  {(averageRating || 5.0).toFixed(1)}
                </p>
                <div className="mt-1 flex items-center justify-center gap-0.5 text-[#EAB308]">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <StarIcon
                      key={n}
                      size={16}
                      filled={n <= Math.round(averageRating || 5)}
                    />
                  ))}
                </div>
                <p className="mt-1.5 text-xs font-bold text-emerald-800">
                  ✓ {totalVerifiedCount}{" "}
                  {totalVerifiedCount === 1
                    ? "compra verificada"
                    : "compras verificadas"}
                </p>
              </div>

              <div className="space-y-1.5 sm:col-span-7">
                {[5, 4, 3, 2, 1].map((stars) => {
                  const starCount = filteredReviews.filter(
                    (r) => Math.round(r.rating) === stars,
                  ).length;
                  const pct =
                    totalVerifiedCount > 0
                      ? (starCount / totalVerifiedCount) * 100
                      : 0;
                  const isSelected = starFilter === stars;
                  return (
                    <button
                      key={stars}
                      type="button"
                      onClick={() => {
                        setStarFilter((prev) => (prev === stars ? null : stars));
                        setCurrentPage(1);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-1.5 py-0.5 text-xs transition-colors",
                        isSelected
                          ? "bg-white font-bold text-[#B94417] shadow-2xs"
                          : "text-[#273447] hover:bg-white/70",
                      )}
                    >
                      <span className="w-8 text-left font-mono font-semibold">
                        {stars} ★
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#192B46]/12">
                        <div
                          className="h-full rounded-full bg-[#192B46]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-20 text-right font-mono text-[11px]">
                        {starCount} ({pct.toFixed(1)}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {submittedSuccess && (
          <div
            role="status"
            className="mt-6 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-xs text-emerald-950 sm:text-sm"
          >
            <p className="font-bold">
              ✓ ¡Gracias! Tu reseña verificada para {submittedSuccess.productTitle} ha sido publicada en Samba Pet.
            </p>
          </div>
        )}

        {/* Formulario con Verificación de Compra Real en Samba Pet */}
        {showForm && (
          <div className="mt-8 rounded-3xl border border-[#192B46]/15 bg-white p-6 shadow-md sm:p-8">
            <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
              <div>
                <p className="eyebrow text-[#B94417]">Verificación de Compra Real · Samba Pet</p>
                <h3 className="display-s mt-1 text-[#192B46]">
                  Publica la opinión sobre el pedido de tu perro
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="grid size-8 place-items-center rounded-full border border-line text-[#192B46]"
                aria-label="Cerrar formulario de reseña"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              {!strictProductIsolation && (
                <div>
                  <label className="block text-xs font-bold text-[#192B46]">
                    Producto adquirido *
                  </label>
                  <select
                    value={formProductHandle}
                    onChange={(e) => {
                      setFormProductHandle(e.target.value);
                      setPurchaseVerifiedState(null);
                    }}
                    className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3 py-2.5 text-xs font-semibold text-[#192B46]"
                  >
                    {catalogProducts.map((p) => (
                      <option key={p.handle} value={p.handle}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#192B46]">
                  Número de Pedido Samba Pet *
                </label>
                <input
                  type="text"
                  value={orderNumber}
                  onChange={(e) => {
                    setOrderNumber(e.target.value.toUpperCase());
                    setPurchaseVerifiedState(null);
                  }}
                  placeholder="Ej. ORD-2026-000001"
                  className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 font-mono text-xs text-[#192B46]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#192B46]">
                  Correo electrónico de la compra *
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => {
                    setCustomerEmail(e.target.value);
                    setPurchaseVerifiedState(null);
                  }}
                  placeholder="tucorreo@ejemplo.com"
                  className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-xs text-[#192B46]"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleVerifyPurchaseStep}
                disabled={verifyingPurchase}
                className="btn btn-secondary min-h-10 px-4 text-xs"
              >
                {verifyingPurchase
                  ? "Verificando pedido en Samba Pet…"
                  : "1. Verificar mi pedido en Samba Pet"}
              </button>

              {purchaseVerifiedState && (
                <span
                  className={cn(
                    "rounded-xl px-3.5 py-2 text-xs font-semibold",
                    purchaseVerifiedState.eligible
                      ? "bg-emerald-50 text-emerald-900"
                      : "bg-red-50 text-red-800",
                  )}
                >
                  {purchaseVerifiedState.eligible
                    ? `✓ Compra verificada (${purchaseVerifiedState.orderNumber})`
                    : purchaseVerifiedState.error}
                </span>
              )}
            </div>

            {purchaseVerifiedState?.eligible && (
              <form onSubmit={handleSubmitReview} className="mt-6 space-y-4 border-t border-line pt-5">
                <div>
                  <label className="block text-xs font-bold text-[#192B46]">
                    Calificación (1 a 5 estrellas)
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(null)}
                        onClick={() => setRating(star)}
                        className="text-[#EAB308]"
                        aria-label={`${star} estrellas`}
                      >
                        <StarIcon size={22} filled={star <= (hoverRating ?? rating)} />
                      </button>
                    ))}
                    <span className="ml-2 text-xs font-semibold text-[#273447]">
                      {RATING_LABELS[hoverRating ?? rating]}
                    </span>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-[#192B46]">
                      Tu nombre *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2 text-xs text-[#192B46]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#192B46]">
                      Ciudad *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerCity}
                      onChange={(e) => setCustomerCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2 text-xs text-[#192B46]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#192B46]">
                    Título de tu opinión *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="¿Cómo le fue a tu perro con este producto de Samba Pet?"
                    className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-xs text-[#192B46]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#192B46]">
                    Tu experiencia detallada *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Cuéntanos la raza o peso de tu perro, la presentación elegida y qué tal le pareció..."
                    className="mt-1 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2.5 text-xs text-[#192B46]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-[#FFF8F0] px-3.5 py-2 text-xs font-semibold text-[#192B46]">
                    <CameraIcon size={15} />
                    <span>Subir foto con mi perro (opcional)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submitting || isPending}
                    className="btn btn-primary"
                  >
                    {submitting ? "Publicando…" : "Publicar reseña verificada"}
                  </button>
                </div>

                {formError && (
                  <p className="text-xs font-semibold text-red-700" role="alert">
                    {formError}
                  </p>
                )}
              </form>
            )}
          </div>
        )}

        {/* Listado de Reseñas o Estado Inicial de 0 Reseñas para SKUs Nuevos */}
        {totalVerifiedCount === 0 ? (
          <div
            data-testid="zero-reviews-empty-state"
            className="mt-8 rounded-3xl border border-line bg-white p-8 text-center shadow-2xs sm:p-12"
          >
            <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-[#FFF8F0] px-3.5 py-1 font-mono text-xs font-bold text-[#192B46]">
              <span>0 RESEÑAS REGISTRADAS</span>
            </div>
            <h3 className="display-s mt-3 text-[#192B46]">
              Este SKU comienza con cero reseñas hasta recibir opiniones de sus compradores.
            </h3>
            <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-[#273447] sm:text-sm">
              En Samba Pet no precargamos reseñas ficticias. Cuando recibas tu pedido, ingresa tu número de orden (`ORD-2026-...`) arriba para publicar la primera calificación verificada.
            </p>
            {!showForm && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="btn btn-secondary mt-5 text-xs"
              >
                Tengo un pedido · Escribir la primera reseña
              </button>
            )}
          </div>
        ) : (
          <div className="mt-8 space-y-6">
            {/* Barra de Filtros por Línea, Categoría, Producto y Ordenamiento (Diseño Imagen 2) */}
            <div className="rounded-2xl border border-line bg-white p-4 shadow-2xs sm:p-5">
              <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                {!strictProductIsolation ? (
                  <div className="no-scrollbar -mx-1 flex w-full snap-x snap-mandatory items-center gap-2 overflow-x-auto px-1 pb-1 lg:w-auto lg:pb-0">
                    {[
                      { id: "ALL", label: "Todas las líneas" },
                      { id: "Alimento Seco", label: "🍖 Alimento Seco" },
                      { id: "Snacks y Galletas", label: "🦴 Snacks y Galletas" },
                    ].map((tab) => {
                      const active = selectedCategory === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setSelectedCategory(tab.id);
                            setSelectedProductHandle("all");
                            setCurrentPage(1);
                          }}
                          className={cn(
                            "shrink-0 snap-start rounded-full border px-4 py-2 text-xs font-bold transition-colors",
                            active
                              ? "border-[#192B46] bg-[#192B46] text-white shadow-2xs"
                              : "border-line bg-white text-[#192B46] hover:border-[#B94417]",
                          )}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs font-bold text-[#192B46]">
                    Mostrando {totalVerifiedCount} reseñas verificadas de este producto
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {!strictProductIsolation && (
                    <>
                      <select
                        aria-label="Filtrar por categoría"
                        value={selectedCategory}
                        onChange={(e) => {
                          setSelectedCategory(e.target.value);
                          setSelectedProductHandle("all");
                          setCurrentPage(1);
                        }}
                        className="h-10 rounded-xl border border-line bg-[#FFF8F0]/60 px-3 text-xs font-semibold text-[#192B46]"
                      >
                        <option value="ALL">Todas las categorías</option>
                        <option value="Alimento Seco">🍖 Alimento Seco</option>
                        <option value="Snacks y Galletas">🦴 Snacks y Galletas</option>
                      </select>

                      <select
                        aria-label="Filtrar por producto"
                        value={selectedProductHandle}
                        onChange={(e) => {
                          setSelectedProductHandle(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="h-10 max-w-[240px] rounded-xl border border-line bg-[#FFF8F0]/60 px-3 text-xs font-semibold text-[#192B46]"
                      >
                        <option value="all">Todos los productos</option>
                        {catalogProducts.map((p) => (
                          <option key={p.handle} value={p.handle}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  <select
                    aria-label="Ordenar reseñas"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as ReviewSortMode)}
                    className="h-10 rounded-xl border border-line bg-[#FFF8F0]/60 px-3 text-xs font-semibold text-[#192B46]"
                  >
                    <option value="NEWEST">Ordenar: Más recientes</option>
                    <option value="HIGHEST">Mayor calificación</option>
                    <option value="LOWEST">Menor calificación</option>
                    <option value="HELPFUL">Más útiles</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Grid de las 6 Tarjetas de Reseñas Verificadas de Samba Pet con Insignias de Producto y Presentación */}
            <div className="grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
              {paginatedReviews.map((rev) => {
                const isSnack = rev.category === "Snacks y Galletas";
                return (
                  <article
                    key={rev.id}
                    className="flex h-full flex-col justify-between rounded-2xl border border-line bg-white p-5 shadow-2xs transition-shadow hover:shadow-md sm:p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-0.5 text-[#EAB308]">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <StarIcon key={n} size={15} filled={n <= rev.rating} />
                          ))}
                        </div>
                        <time
                          dateTime={rev.createdAt}
                          className="text-[11px] font-medium text-[#273447]"
                        >
                          {formatReviewDate(rev.createdAt)}
                        </time>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                            isSnack
                              ? "bg-[#FFF8F0] text-[#B94417] ring-1 ring-[#B94417]/25"
                              : "bg-[#192B46]/10 text-[#192B46]",
                          )}
                        >
                          <span>{isSnack ? "🦴" : "🍖"}</span>
                          <span>{rev.category || "Alimento Seco"}</span>
                        </span>
                        <span className="truncate rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#192B46]">
                          {rev.productTitle}
                        </span>
                      </div>

                      {rev.variantTitle && (
                        <p className="mt-1 text-[11px] text-[#273447]">
                          Presentación: {rev.variantTitle}
                        </p>
                      )}

                      <h3 className="mt-3 text-base font-bold leading-snug text-[#192B46]">
                        {rev.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#273447]">
                        {rev.comment}
                      </p>

                      {rev.photoUrl && (
                        <div className="relative mt-4 aspect-[16/10] w-full overflow-hidden rounded-xl border border-line bg-[#FFF8F0]">
                          <Image
                            src={rev.photoUrl}
                            alt={rev.photoCaption ?? rev.title}
                            fill
                            sizes="320px"
                            className="object-cover"
                          />
                        </div>
                      )}

                      {rev.adminResponse && (
                        <div className="mt-3 rounded-xl border border-[#192B46]/15 bg-[#FFF8F0] p-3 text-xs">
                          <p className="font-bold text-[#B94417]">
                            Respuesta Oficial Samba Pet:
                          </p>
                          <p className="mt-1 text-[#273447]">{rev.adminResponse}</p>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 border-t border-line pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#192B46] font-mono text-xs font-bold text-white">
                            {getInitials(rev.customerDisplayName)}
                          </span>
                          <div>
                            <strong className="block text-xs font-bold text-[#192B46]">
                              {rev.customerDisplayName}
                            </strong>
                            <span className="text-[11px] text-[#273447]">
                              {rev.city}
                            </span>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
                          <CheckIcon size={11} /> Compra verificada
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-between text-[11px] text-[#273447]">
                        <span>Comprador verificado en Samba Pet</span>
                        <button
                          type="button"
                          onClick={() => handleVoteHelpful(rev.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-[#192B46] transition-colors hover:border-[#B94417]"
                        >
                          <ThumbUpIcon size={11} />
                          <span>Útil ({rev.helpfulCount + (votedIds[rev.id] ? 1 : 0)})</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="btn btn-secondary min-h-9 px-3 text-xs"
                >
                  Anterior
                </button>
                <span className="text-xs font-semibold text-[#192B46]">
                  Página {currentPage} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="btn btn-secondary min-h-9 px-3 text-xs"
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
