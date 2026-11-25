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
import { generateStorefrontReviews357 } from "@/lib/reviews/simulation-357";
import { cn } from "@/lib/utils";

const HELPFUL_STORAGE_KEY = "videcol_helpful_votes_v1";
const PAGE_SIZE = 9;

const RATING_LABELS: Record<number, string> = {
  5: "5/5 · Excelente calidad y experiencia",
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
  return name.trim().slice(0, 2).toUpperCase() || "VC";
}

export function ReviewsSection({
  defaultProductHandle = "all",
  defaultBusinessLine = "ALL",
  defaultCategory = "ALL",
  strictProductIsolation = false,
  productTitleContext,
  standalonePage = false,
  mercadoLibreUrl = null,
}: {
  defaultProductHandle?: ReviewProductHandle | "all";
  defaultBusinessLine?: "ALL" | BusinessLine;
  defaultCategory?: string;
  strictProductIsolation?: boolean;
  productTitleContext?: string;
  standalonePage?: boolean;
  mercadoLibreUrl?: string | null;
}) {
  const [isPending, startTransition] = useTransition();
  const [reviews, setReviews] = useState<CustomerReview[]>(() =>
    generateStorefrontReviews357(),
  );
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
  const [sortBy, setSortBy] = useState<ReviewSortMode>("NEWEST");
  const [currentPage, setCurrentPage] = useState(1);
  const [votedIds, setVotedIds] = useState<Record<string, boolean>>({});

  // Purchase Verification Gate & Review Submission Form State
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

  const effectiveMercadoLibreUrl =
    mercadoLibreUrl ??
    (defaultProductHandle === "quavite-chrome-pro"
      ? "https://www.mercadolibre.com.co/filtro-purificador-de-agua-para-llave-de-cocina--geyser/up/MCOU2436395688?matt_tool=15401541&pdp_filters=item_id%3AMCO849526856&ua=V6QZK-v7-h5Adjl5Owzb4rYBn0pYyL679t0T7nOpLBJA7GY#origin=share&sid=share&wid=MCO849526856"
      : null);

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
        // Keep initial reviews on transient network error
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
        // Check URL query params for guest review invitation link (?orden=...&inv=...)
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
              : urlProd || formProductHandle) ?? "quavite-chrome-pro";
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
  }, [loadReviews, strictProductIsolation, defaultProductHandle, formProductHandle]);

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

  // Scoped verified reviews for rating summary
  const scopedReviewsForSummary = useMemo(() => {
    return reviews.filter((r) => {
      if (!r.verifiedPurchase || r.isTestData) return false;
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

  // Filtered and sorted reviews
  const filteredReviews = useMemo(() => {
    const base = scopedReviewsForSummary.filter((r) => {
      if (starFilter !== null && r.rating !== starFilter) {
        return false;
      }
      return true;
    });

    const sorted = [...base];
    if (sortBy === "HIGHEST") {
      sorted.sort((a, b) => b.rating - a.rating);
    } else if (sortBy === "LOWEST") {
      sorted.sort((a, b) => a.rating - b.rating);
    } else if (sortBy === "HELPFUL") {
      sorted.sort((a, b) => b.helpfulCount - a.helpfulCount);
    } else {
      sorted.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return sorted;
  }, [scopedReviewsForSummary, starFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedReviews = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredReviews.slice(start, start + PAGE_SIZE);
  }, [filteredReviews, safePage]);

  const summary = useMemo(() => {
    const total = scopedReviewsForSummary.length;
    const rawAvg =
      total > 0
        ? scopedReviewsForSummary.reduce((acc, r) => acc + r.rating, 0) / total
        : 0;
    const avg = total > 0 ? Number(rawAvg.toFixed(1)) : 0;
    const verifiedCount = scopedReviewsForSummary.filter((r) => r.verifiedPurchase).length;
    const distribution = [5, 4, 3, 2, 1].map((stars) => {
      const count = scopedReviewsForSummary.filter((r) => r.rating === stars).length;
      const pct = total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0;
      return { stars, count, pct };
    });
    return { total, avg, verifiedCount, distribution };
  }, [scopedReviewsForSummary]);

  const handleFormProductChange = (newHandle: string) => {
    setFormProductHandle(newHandle);
    setPurchaseVerifiedState(null);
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

  const handleVerifyPurchaseClick = async () => {
    setFormError(null);
    const targetHandle =
      strictProductIsolation && defaultProductHandle !== "all"
        ? defaultProductHandle
        : formProductHandle;

    if (!invitationToken && (!orderNumber.trim() || !customerEmail.includes("@"))) {
      setPurchaseVerifiedState({
        eligible: false,
        error: "Solo los clientes que hayan comprado este producto en VIDECOL pueden dejar una reseña.",
      });
      setFormError(
        "Ingresa el número de pedido (ej. ORD-2026-000001) y el correo electrónico registrado en tu compra para verificar tu titularidad.",
      );
      return;
    }

    setVerifyingPurchase(true);
    try {
      const res = await verifyReviewPurchaseEligibilityAction({
        productHandle: targetHandle,
        customerEmail: customerEmail.trim(),
        orderNumber: orderNumber.trim(),
        invitationToken: invitationToken || undefined,
      });

      if (!res.eligible) {
        setPurchaseVerifiedState({
          eligible: false,
          error: res.error,
        });
        setFormError(
          res.reason && res.reason !== "RATE_LIMIT"
            ? `${res.error} (${res.reason})`
            : res.error,
        );
      } else {
        setPurchaseVerifiedState({
          eligible: true,
          message: res.message,
          orderNumber: res.orderNumber,
          customerName: res.customerName,
          customerEmail: res.customerEmail,
          city: res.city,
          variantTitle: res.variantTitle,
        });
        if (!customerName.trim()) setCustomerName(res.customerName);
        setCustomerEmail(res.customerEmail);
        if (!customerCity.trim()) setCustomerCity(res.city);
        setOrderNumber(res.orderNumber);
        setVariantTitle(res.variantTitle);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "No fue posible verificar el pedido.",
      );
    } finally {
      setVerifyingPurchase(false);
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmittedSuccess(null);

    if (!purchaseVerifiedState?.eligible) {
      setFormError(
        "Solo los clientes que hayan comprado este producto en VIDECOL pueden dejar una reseña.",
      );
      return;
    }

    if (!customerName.trim() || (!customerEmail.includes("@") && !invitationToken)) {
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
        invitationToken: invitationToken || undefined,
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
      setPurchaseVerifiedState(null);
      setInvitationToken("");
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
        {/* Encabezado y Resumen Calculado Exclusivamente de Compras Verificadas */}
        <div className="grid gap-8 rounded-3xl border border-emerald-900/12 bg-white p-6 shadow-xs sm:p-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/20 bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#047857]">
              <VerifiedBadgeIcon size={14} />
              <span>
                {strictProductIsolation && productTitleContext
                  ? `Reseñas de Compradores Verificados · ${productTitleContext}`
                  : "Sistema Oficial de Reseñas Verificadas · VIDECOL Colombia"}
              </span>
            </div>

            <h2 id="reviews-heading" className="display-m mt-3 text-ink">
              {strictProductIsolation && productTitleContext
                ? `Opiniones Verificadas sobre ${productTitleContext}`
                : "Opiniones de Compradores Verificados en Colombia"}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mute">
              En VIDECOL solo publicamos reseñas respaldadas por compras reales verificadas en
              nuestro sistema. Cada reseña con la insignia{" "}
              <strong className="text-[#047857]">✓ Compra verificada</strong> corresponde a un
              pedido confirmado y entregado.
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
                {showForm ? "Cerrar verificación de compra" : "Dejar reseña de mi compra"}
              </button>
              {summary.total > 0 ? (
                <span className="text-xs text-mute">
                  <strong className="text-[#047857]">
                    ✓ {summary.verifiedCount}{" "}
                    {summary.verifiedCount === 1
                      ? "compra verificada"
                      : "compras verificadas"}
                  </strong>
                </span>
              ) : (
                <span className="text-xs font-medium text-mute">
                  Aún no hay reseñas de este producto.
                </span>
              )}
            </div>
          </div>

          {/* Tarjeta de Resumen de Calificación Real (Sin fabricar 5.0 cuando hay 0 verificadas) */}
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
                  <p className="mt-1.5 text-xs font-medium text-[#047857]">
                    ✓ {summary.verifiedCount}{" "}
                    {summary.verifiedCount === 1
                      ? "compra verificada"
                      : "compras verificadas"}
                  </p>
                </div>

                <div className="space-y-1.5 sm:col-span-7">
                  {summary.distribution.map((row) => (
                    <button
                      key={row.stars}
                      type="button"
                      onClick={() => {
                        setStarFilter((prev) => (prev === row.stars ? null : row.stars));
                        setCurrentPage(1);
                      }}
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
                      <span className="w-16 text-right font-mono text-[11px]">
                        {row.count} ({row.pct.toFixed(1)}%)
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div data-testid="zero-verified-reviews-state" className="text-center">
                <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-emerald-50 text-[#047857]">
                  <VerifiedBadgeIcon size={20} />
                </div>
                <p className="mt-2.5 text-sm font-bold text-ink">
                  Aún no hay reseñas de este producto
                </p>
                <p className="mt-1 text-xs leading-relaxed text-mute">
                  En VIDECOL nunca inventamos calificaciones de 5 estrellas. Solo los clientes que
                  han comprado y recibido este producto pueden publicar su calificación verificada.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Confirmación después de enviar reseña verificada */}
        {submittedSuccess && (
          <div className="mt-6 flex items-start justify-between gap-4 rounded-2xl border border-emerald-600/30 bg-emerald-50 p-4 text-sm text-emerald-950">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-[#047857] text-white">
                <CheckIcon size={14} />
              </span>
              <div>
                <p className="font-semibold">
                  ¡Gracias! Tu reseña para {submittedSuccess.productTitle} fue publicada con la
                  insignia ✓ Compra verificada.
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Tu compra fue validada en PostgreSQL y tu opinión ya hace parte de las
                  calificaciones verificadas de VIDECOL.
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

        {/* Puerta de Verificación de Compra Obligatoria + Formulario de Reseña (Sección 10) */}
        {showForm && (
          <div
            data-testid="review-submission-gate"
            className="mt-6 rounded-3xl border border-emerald-700/25 bg-white p-6 shadow-md sm:p-8"
          >
            <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
              <div>
                <p className="eyebrow text-[#047857]">Verificación de Compra Real · VIDECOL</p>
                <h3 className="display-s mt-1 text-ink">
                  {purchaseVerifiedState?.eligible
                    ? "Tu compra fue verificada. ¡Comparte tu experiencia!"
                    : "Verifica tu pedido para publicar una reseña"}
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

            {/* Aviso Obligatorio para Visitantes sin Compra Verificada */}
            {!purchaseVerifiedState?.eligible ? (
              <div className="mt-5 space-y-5">
                <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-950">
                  <p className="font-bold">
                    Solo los clientes que hayan comprado este producto en VIDECOL pueden dejar una reseña.
                  </p>
                  <p className="mt-1 text-amber-900/85">
                    Ingresa el número de tu pedido (ej. <code>ORD-2026-000001</code>) y el correo
                    electrónico registrado en tu compra (o utiliza el enlace seguro enviado a tu
                    correo tras la entrega).
                  </p>
                </div>

                {formError && (
                  <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
                    {formError}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                      Producto comprado *
                    </label>
                    {strictProductIsolation && defaultProductHandle !== "all" ? (
                      <input
                        type="text"
                        readOnly
                        value={
                          activeFormProduct?.title ??
                          productTitleContext ??
                          defaultProductHandle
                        }
                        className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bone-2 px-3.5 text-xs font-medium text-ink"
                      />
                    ) : (
                      <select
                        value={formProductHandle}
                        onChange={(e) => handleFormProductChange(e.target.value)}
                        className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3 text-xs text-ink focus:border-[#047857] focus:outline-none"
                      >
                        {catalogProducts.map((p) => (
                          <option key={p.handle} value={p.handle}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                      Número de Pedido *
                    </label>
                    <input
                      type="text"
                      value={orderNumber}
                      onChange={(e) => setOrderNumber(e.target.value)}
                      placeholder="Ej. ORD-2026-000001"
                      className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 font-mono text-xs text-ink focus:border-[#047857] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                      Correo Electrónico de Compra *
                    </label>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="cliente@ejemplo.com"
                      className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-xs text-ink focus:border-[#047857] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleVerifyPurchaseClick()}
                    disabled={verifyingPurchase}
                    className="btn btn-primary h-11 px-5 text-xs"
                  >
                    {verifyingPurchase
                      ? "Verificando compra en el servidor…"
                      : "Verificar mi compra en VIDECOL"}
                  </button>
                </div>
              </div>
            ) : (
              /* Formulario Habilitado Solo Tras Verificación Autoritativa de Compra */
              <form onSubmit={handleSubmitReview} className="mt-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#047857]/30 bg-[#ECFDF5] px-4 py-3 text-xs font-bold text-[#047857]">
                  <span className="inline-flex items-center gap-1.5">
                    <VerifiedBadgeIcon size={15} />
                    <span>Tu compra fue verificada. ¡Comparte tu experiencia!</span>
                  </span>
                  <span className="font-mono text-[11px]">
                    Pedido #{purchaseVerifiedState.orderNumber} · {variantTitle}
                  </span>
                </div>

                {formError && (
                  <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                    {formError}
                  </div>
                )}

                <div className="grid gap-5 sm:grid-cols-2">
                  {/* Calificación en Estrellas */}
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

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                      Tu nombre público *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink focus:border-[#047857] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                      Ciudad / Municipio
                    </label>
                    <input
                      type="text"
                      value={customerCity}
                      onChange={(e) => setCustomerCity(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink focus:border-[#047857] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                      Título de tu reseña *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Ej. Excelente purificación del agua y montaje en 2 minutos"
                      className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-ink focus:border-[#047857] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-mute">
                      ¿Cómo te fue con tu compra? (Tu opinión) *
                    </label>
                    <p className="mt-1 text-xs font-medium text-[#047857]">
                      Pregunta opcional sugerida:{" "}
                      {activeFormProduct?.handle === "quavite-chrome-pro" ||
                      activeFormProduct?.id === "prod-fil-001"
                        ? "¿Cómo te fue al instalarlo en la llave de tu cocina?"
                        : activeFormProduct?.handle === "cartucho-aragon-multietapa" ||
                            activeFormProduct?.id === "prod-car-001"
                          ? "¿Cómo te fue al cambiar el cartucho de tu filtro?"
                          : activeFormProduct?.handle.includes("contenedores") ||
                              activeFormProduct?.handle.includes("portacomidas") ||
                              activeFormProduct?.id === "prod-eco-002"
                            ? "¿Qué empacaste y cómo llegó la comida a su destino?"
                            : activeFormProduct?.handle.includes("bolsas") ||
                                activeFormProduct?.id === "prod-eco-004"
                              ? "¿Para qué las usaste y cómo te fue con el tamaño que elegiste?"
                              : "¿Qué te gustaría que supiera alguien que está pensando en comprarlo?"}
                    </p>
                    <textarea
                      rows={4}
                      required
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Escribe aquí con tus propias palabras tu experiencia real..."
                      className="mt-1.5 w-full rounded-xl border border-line bg-white p-3.5 text-sm text-ink focus:border-[#047857] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-emerald-700/40 bg-emerald-50/50 px-4 py-2.5 text-xs font-semibold text-[#047857] hover:bg-emerald-50">
                      <CameraIcon size={16} />
                      <span>
                        {photoPreview
                          ? "Cambiar foto adjunta"
                          : "Adjuntar foto real del producto (opcional)"}
                      </span>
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

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857]">
                    <VerifiedBadgeIcon size={14} />
                    <span>Se publicará con insignia ✓ Compra verificada</span>
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn bg-[#047857] text-white hover:bg-[#065f46] disabled:opacity-50"
                  >
                    {submitting ? "Publicando reseña…" : "Publicar reseña verificada"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Controles de Filtro y Ordenamiento (100% Responsivos en Mobile, Tablet y Desktop) */}
        {(!strictProductIsolation || filteredReviews.length > 1) && (
          <div className="mt-8 rounded-2xl border border-line bg-white p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
              {!strictProductIsolation ? (
                <div className="no-scrollbar -mx-1 flex w-full snap-x snap-mandatory items-center gap-2 overflow-x-auto px-1 pb-1 lg:w-auto lg:pb-0">
                  {(
                    [
                      { id: "ALL", label: "Todas las líneas" },
                      { id: "WATER_FILTERS", label: "💧 Filtros de agua y cartuchos" },
                      { id: "ECOLOGICAL_PRODUCTS", label: "🌱 Desechables ecológicos" },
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
                          setCurrentPage(1);
                        }}
                        className={cn(
                          "shrink-0 snap-start rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors",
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
              ) : (
                <span className="text-xs font-semibold text-ink">
                  Mostrando {filteredReviews.length}{" "}
                  {filteredReviews.length === 1
                    ? "reseña verificada"
                    : "reseñas verificadas"}
                </span>
              )}

              <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:w-auto lg:flex-wrap lg:items-center">
                {!strictProductIsolation && (
                  <>
                    <select
                      aria-label="Filtrar reseñas por categoría"
                      value={selectedCategory}
                      onChange={(e) => {
                        setSelectedCategory(e.target.value);
                        setSelectedProductHandle("all");
                        setCurrentPage(1);
                      }}
                      className="h-10 w-full rounded-xl border border-line bg-bone/50 px-3 text-xs font-medium text-ink focus:border-[#047857] focus:outline-none lg:w-auto"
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
                      onChange={(e) => {
                        setSelectedProductHandle(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="h-10 w-full rounded-xl border border-line bg-bone/50 px-3 text-xs font-medium text-ink focus:border-[#047857] focus:outline-none lg:max-w-[260px]"
                    >
                      <option value="all">Todos los productos</option>
                      {availableProductsForFilter.map((p) => (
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
                  onChange={(e) => {
                    setSortBy(e.target.value as ReviewSortMode);
                    setCurrentPage(1);
                  }}
                  className="h-10 w-full rounded-xl border border-line bg-bone/50 px-3 text-xs font-semibold text-ink focus:border-[#047857] focus:outline-none sm:col-span-2 lg:w-auto"
                >
                  <option value="NEWEST">Ordenar: Más recientes</option>
                  <option value="HIGHEST">Mayor calificación</option>
                  <option value="LOWEST">Menor calificación</option>
                  <option value="HELPFUL">Más útiles</option>
                </select>

                {starFilter !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setStarFilter(null);
                      setCurrentPage(1);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900"
                  >
                    <span>{starFilter} ★</span>
                    <CloseIcon size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Listado de Tarjetas de Reseñas Verificadas o Estado Vacío Honesto */}
        <div className="mt-8">
          {!loaded && isPending ? (
            <div className="rounded-3xl border border-line bg-white p-12 text-center text-sm text-mute">
              Verificando reseñas de compradores…
            </div>
          ) : filteredReviews.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-emerald-800/25 bg-white p-10 text-center sm:p-14">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-[#047857]">
                <VerifiedBadgeIcon size={28} />
              </div>
              <h3 className="display-s mt-4 text-ink">
                Este producto aún no tiene reseñas de compradores verificados.
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-mute">
                Solo los clientes que hayan comprado este producto en VIDECOL pueden dejar una
                reseña. Si ya realizaste tu compra y recibiste tu pedido, verifica tu número de
                orden para compartir tu opinión.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="btn bg-[#047857] text-white hover:bg-[#065f46]"
                >
                  Verificar mi pedido y dejar reseña
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
                {paginatedReviews.map((rev) => {
                  const isEco = rev.businessLine === "ECOLOGICAL_PRODUCTS";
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
                            className="text-[11px] font-medium text-mute"
                          >
                            {formatReviewDate(rev.createdAt)}
                          </time>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                              isEco
                                ? "bg-[#047857] text-white"
                                : "bg-[#ECFDF5] text-[#047857]",
                            )}
                          >
                            <span>{isEco ? "🌱" : "💧"}</span>
                            <span>
                              {isEco ? "Desechables ecológicos" : "Filtros de agua"}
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

                        {rev.adminResponse && (
                          <div className="mt-3 rounded-xl border border-[#047857]/20 bg-[#ECFDF5]/70 p-3 text-xs">
                            <p className="font-bold text-[#047857]">
                              Respuesta Oficial VIDECOL:
                            </p>
                            <p className="mt-0.5 text-ink/85">{rev.adminResponse}</p>
                          </div>
                        )}
                      </div>

                      <div className="mt-5 border-t border-line pt-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#047857] text-xs font-bold text-white">
                              {getInitials(rev.customerDisplayName)}
                            </span>
                            <div>
                              <p className="text-xs font-semibold text-ink">
                                {rev.customerDisplayName}
                              </p>
                              <p className="text-[11px] text-mute">{rev.city}</p>
                            </div>
                          </div>

                          {rev.verifiedPurchase && !rev.isTestData && (
                            <span
                              data-testid="verified-purchase-badge"
                              className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#047857]"
                            >
                              <span>✓ Compra verificada</span>
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between text-[11px] text-mute">
                          <span>
                            {rev.verifiedPurchase && rev.orderNumber
                              ? `Pedido verificado #${rev.orderNumber}`
                              : "Comprador verificado"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleVoteHelpful(rev.id)}
                            disabled={Boolean(votedIds[rev.id])}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 transition-colors",
                              votedIds[rev.id]
                                ? "border-[#047857]/30 bg-[#ECFDF5] text-[#047857]"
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

              {/* Paginación */}
              {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink disabled:opacity-40"
                  >
                    ← Anterior
                  </button>
                  <span className="px-3 text-xs font-semibold text-ink">
                    Página {safePage} de {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink disabled:opacity-40"
                  >
                    Siguiente →
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sección Separada: Opiniones en Mercado Libre (Sección 3 — Nunca fusionada con conteos de VIDECOL) */}
        {effectiveMercadoLibreUrl && (
          <div
            data-testid="mercadolibre-separate-reviews-section"
            className="mt-10 rounded-3xl border border-amber-400/50 bg-white p-6 shadow-2xs sm:p-7"
          >
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFE600] px-3 py-1 text-[11px] font-extrabold text-slate-900">
                  <span>Fuente Externa Independiente · Mercado Libre Colombia</span>
                </span>
                <h3 className="display-s mt-2 text-ink">Opiniones en Mercado Libre</h3>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-mute">
                  Las opiniones publicadas en Mercado Libre pertenecen a dicha plataforma externa y
                  no se contabilizan ni se mezclan con las reseñas de{" "}
                  <strong>✓ Compra verificada</strong> de la tienda oficial VIDECOL. Puedes
                  consultar la ficha pública directamente en Mercado Libre.
                </p>
              </div>
              <a
                href={effectiveMercadoLibreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-900/15 bg-[#FFE600] px-4 py-2.5 text-xs font-extrabold text-slate-900 shadow-2xs transition-colors hover:bg-[#f5dc00]"
              >
                <span>Ver publicación en Mercado Libre</span>
                <span aria-hidden>↗</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
