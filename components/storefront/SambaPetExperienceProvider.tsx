"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getPublishedReviewsAction,
  submitCustomerReviewAction,
} from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { SAMBAPET_CONSENT_KEY } from "@/components/layout/ShopifyAnalytics";
import {
  CheckIcon,
  CloseIcon,
  StarIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import type { CustomerReview } from "@/lib/commerce/types";
import {
  cn,
  describePresentationCtaLabel,
  resolveFoodFinderMatches,
  type FoodFinderGoalId,
  type FoodFinderLifeStageId,
} from "@/lib/utils";

export type DogLifeStageId = FoodFinderLifeStageId;
export type DogFoodGoalId = FoodFinderGoalId;

export interface CatalogFoodFinderVariant {
  id: string;
  sku: string;
  title: string;
  shortLabel: string;
  unitsPerPack: number;
  weightGrams: number;
  weightLabel: string;
  priceCop: number;
  compareAtCop?: number;
  pricePerKiloCop: number;
}

export interface CatalogFoodFinderItem {
  id: string;
  handle: string;
  sku: string;
  title: string;
  category: "Alimento Seco" | "Snacks y Galletas";
  isBundle?: boolean;
  lifeStages: DogLifeStageId[];
  foodGoals: DogFoodGoalId[];
  summary: string;
  kibbleOrShapeNote: string;
  imageUrl: string;
  variants: CatalogFoodFinderVariant[];
}

export const SAMBA_PET_FOOD_FINDER_CATALOG: CatalogFoodFinderItem[] = [
  {
    id: "prod-car-001",
    handle: "alimento-seco-horneado-perros-samba-pet",
    sku: "ALI-001",
    title: "Alimento Seco Balanceado Horneado para Perros · Samba Pet",
    category: "Alimento Seco",
    lifeStages: ["ADULT_MEDIUM_LARGE", "ALL_STAGES"],
    foodGoals: ["DAILY_FOOD", "BOTH"],
    summary:
      "Comida diaria completa con proteína cárnica e hígado bovino real (mín. 26 %), arroz integral al vapor y minerales quelados.",
    kibbleOrShapeNote: "Croqueta horneada de 14 mm · Razas medianas, grandes y adultos (11 a 45+ kg)",
    imageUrl: "/images/products/IMG_7047.webp",
    variants: [
      {
        id: "var-car-001-uni",
        sku: "ALI-001-UND",
        title: "Bolsa Doypack x 1 kg · Razas Medianas y Grandes (Croqueta 14 mm · 1 Unidad)",
        shortLabel: "Bolsa 1 kg",
        unitsPerPack: 1,
        weightGrams: 1000,
        weightLabel: "1 kg (1 bolsa × 1 kg)",
        priceCop: 42900,
        compareAtCop: 48900,
        pricePerKiloCop: 42900,
      },
      {
        id: "var-car-001-anu",
        sku: "ALI-001-PACK3",
        title: "Pack Trimestral x 3 Bolsas (3 kg · Contiene 3 Unidades de 1 kg)",
        shortLabel: "Pack 3 bolsas (3 kg)",
        unitsPerPack: 3,
        weightGrams: 3000,
        weightLabel: "3 kg (3 bolsas × 1 kg)",
        priceCop: 118900,
        compareAtCop: 128700,
        pricePerKiloCop: 39633,
      },
      {
        id: "var-ali-001-caja10",
        sku: "ALI-001-CAJA10",
        title: "Caja Mayorista x 10 Bolsas (10 kg · Contiene 10 Unidades de 1 kg)",
        shortLabel: "Caja 10 bolsas (10 kg)",
        unitsPerPack: 10,
        weightGrams: 10000,
        weightLabel: "10 kg (10 bolsas × 1 kg)",
        priceCop: 379000,
        compareAtCop: 429000,
        pricePerKiloCop: 37900,
      },
    ],
  },
  {
    id: "prod-eco-001",
    handle: "pouch-dispensador-hermetico-paseo-samba-pet",
    sku: "ALI-002",
    title: "Alimento Seco Horneado Cachorros y Razas Pequeñas · Samba Pet",
    category: "Alimento Seco",
    lifeStages: ["PUPPY_SMALL", "ALL_STAGES"],
    foodGoals: ["DAILY_FOOD", "BOTH"],
    summary:
      "Comida diaria horneada de alta digestibilidad (proteína 28 % + DHA natural) en empaque Doypack con cierre hermético de doble riel.",
    kibbleOrShapeNote: "Micro-croqueta horneada de 9 mm · Cachorros (3–12 meses) y razas pequeñas (1,5 a 10 kg)",
    imageUrl: "/images/products/IMG_7050.webp",
    variants: [
      {
        id: "var-eco-001-p50",
        sku: "ALI-002-500G",
        title: "Bolsa Doypack x 500 g · Croqueta Pequeña 9 mm (1 Unidad)",
        shortLabel: "Bolsa 500 g",
        unitsPerPack: 1,
        weightGrams: 500,
        weightLabel: "500 g (1 bolsa × 500 g)",
        priceCop: 23900,
        compareAtCop: 27900,
        pricePerKiloCop: 47800,
      },
      {
        id: "var-acc-001-lxl",
        sku: "ALI-002-1500G",
        title: "Pack Ahorro x 3 Bolsas de 500 g (1,5 kg · Contiene 3 Unidades de 500 g)",
        shortLabel: "Pack 3 bolsas (1,5 kg)",
        unitsPerPack: 3,
        weightGrams: 1500,
        weightLabel: "1,5 kg (3 bolsas × 500 g)",
        priceCop: 64900,
        compareAtCop: 71700,
        pricePerKiloCop: 43267,
      },
      {
        id: "var-eco-001-c500",
        sku: "ALI-002-CAJA10",
        title: "Caja Mayorista x 10 Bolsas de 500 g (5 kg · Contiene 10 Unidades)",
        shortLabel: "Caja 10 bolsas (5 kg)",
        unitsPerPack: 10,
        weightGrams: 5000,
        weightLabel: "5 kg (10 bolsas × 500 g)",
        priceCop: 209000,
        compareAtCop: 239000,
        pricePerKiloCop: 41800,
      },
    ],
  },
  {
    id: "prod-fil-001",
    handle: "galletas-de-higado-samba-pet",
    sku: "SNK-001",
    title: "Galletas de Hígado Horneadas para Perros · Samba Pet",
    category: "Snacks y Galletas",
    lifeStages: ["PUPPY_SMALL", "ADULT_MEDIUM_LARGE", "ALL_STAGES"],
    foodGoals: ["TREATS", "BOTH"],
    summary:
      "Premios horneados con hígado 100 % real libres de carnaza para entrenamiento, paseo y refuerzo positivo sin conservantes artificiales.",
    kibbleOrShapeNote: "100 % Natural · Libre de Carnaza · Cachorros (> 3 meses), adultos y senior",
    imageUrl: "/images/products/IMG_7046.webp",
    variants: [
      {
        id: "var-fil-001-ind",
        sku: "SNK-001-UND",
        title: "Bolsa Doypack Resellable x 200 g (1 Unidad · ~45 Galletas)",
        shortLabel: "Bolsa 200 g (~45 galletas)",
        unitsPerPack: 1,
        weightGrams: 200,
        weightLabel: "200 g (1 bolsa × 200 g)",
        priceCop: 24900,
        compareAtCop: 28900,
        pricePerKiloCop: 124500,
      },
      {
        id: "var-snk-001-pack3",
        sku: "SNK-001-PACK3",
        title: "Pack Ahorro x 3 Bolsas (600 g · Contiene 3 Unidades de 200 g)",
        shortLabel: "Pack 3 bolsas (600 g)",
        unitsPerPack: 3,
        weightGrams: 600,
        weightLabel: "600 g (3 bolsas × 200 g)",
        priceCop: 68900,
        compareAtCop: 74700,
        pricePerKiloCop: 114833,
      },
      {
        id: "var-snk-001-caja12",
        sku: "SNK-001-CAJA12",
        title: "Caja Mayorista x 12 Bolsas (2,4 kg · Contiene 12 Unidades de 200 g)",
        shortLabel: "Caja 12 bolsas (2,4 kg)",
        unitsPerPack: 12,
        weightGrams: 2400,
        weightLabel: "2,4 kg (12 bolsas × 200 g)",
        priceCop: 249000,
        compareAtCop: 298800,
        pricePerKiloCop: 103750,
      },
    ],
  },
  {
    id: "prod-kit-001",
    handle: "kit-entrenamiento-y-nutricion-perros-samba-pet",
    sku: "KIT-001",
    title: "Combo Nutrición Diaria y Premios (Alimento Seco 1 kg + 2 Galletas Hígado 200 g)",
    category: "Snacks y Galletas",
    isBundle: true,
    lifeStages: ["ADULT_MEDIUM_LARGE"],
    foodGoals: ["COMBO_KIT", "BOTH"],
    summary:
      "Incluye 1 bolsa de Alimento Seco Horneado (1 kg · croqueta 14 mm) + 2 bolsas de Galletas de Hígado (2 × 200 g = 400 g).",
    kibbleOrShapeNote: "1,4 kg netos totales · 3 bolsas físicas incluidas (perros adultos y medianos/grandes)",
    imageUrl: "/images/products/IMG_7036.webp",
    variants: [
      {
        id: "var-fil-001-fam",
        sku: "KIT-001-SAMBA",
        title: "Combo Perro Feliz · 1,4 kg Totales (1× Alimento 1 kg + 2× Galletas Hígado 200 g)",
        shortLabel: "Combo 1,4 kg (3 bolsas)",
        unitsPerPack: 1,
        weightGrams: 1400,
        weightLabel: "1,4 kg (1 kg Alimento + 2 × 200 g Galletas)",
        priceCop: 84900,
        compareAtCop: 92700,
        pricePerKiloCop: 60643,
      },
    ],
  },
];

// Client-side editorial fallback reviews are NOT marked verifiedPurchase unless loaded from delivered DB orders
const INITIAL_SEEDED_REVIEWS: CustomerReview[] = [
  {
    id: "rev-samba-001",
    productId: "prod-fil-001",
    productHandle: "galletas-de-higado-samba-pet",
    productTitle: "Galletas de Hígado Horneadas para Perros · Samba Pet",
    variantTitle: "Bolsa Doypack Resellable x 200 g (1 Unidad · ~45 Galletas)",
    businessLine: "WATER_FILTERS",
    category: "Snacks y Galletas",
    customerDisplayName: "Camila Restrepo",
    customerEmail: "",
    city: "Medellín",
    rating: 5,
    title: "Mi Golden Retriever hace caso al instante con estas galletas de hígado",
    comment:
      "Compré la bolsa Doypack de 200 g de Galletas de Hígado Horneadas para entrenar a Bruno. Huelen a hígado real, no dejan grasa en las manos y el cierre zipper mantiene las galletas crocantes.",
    verifiedPurchase: false,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 14,
    createdAt: "2026-11-18T14:20:00.000Z",
    updatedAt: "2026-11-18T14:20:00.000Z",
  },
  {
    id: "rev-samba-003",
    productId: "prod-car-001",
    productHandle: "alimento-seco-horneado-perros-samba-pet",
    productTitle: "Alimento Seco Balanceado Horneado para Perros · Samba Pet",
    variantTitle: "Bolsa Doypack x 1 kg · Razas Medianas y Grandes (Croqueta 14 mm · 1 Unidad)",
    businessLine: "WATER_FILTERS",
    category: "Alimento Seco",
    customerDisplayName: "Dra. Valentina Morales",
    customerEmail: "",
    city: "Cali",
    rating: 5,
    title: "Excelente aceptación de la croqueta horneada de 14 mm",
    comment:
      "Hicimos la transición gradual de 7 días al Alimento Seco Balanceado Horneado de 1 kg para nuestro Labrador de 28 kg. La croqueta horneada tiene aroma natural y el empaque conserva la frescura.",
    verifiedPurchase: false,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 18,
    createdAt: "2026-11-21T10:15:00.000Z",
    updatedAt: "2026-11-21T10:15:00.000Z",
  },
  {
    id: "rev-samba-005",
    productId: "prod-eco-001",
    productHandle: "pouch-dispensador-hermetico-paseo-samba-pet",
    productTitle: "Alimento Seco Horneado Cachorros y Razas Pequeñas · Samba Pet",
    variantTitle: "Bolsa Doypack x 500 g · Croqueta Pequeña 9 mm (1 Unidad)",
    businessLine: "WATER_FILTERS",
    category: "Alimento Seco",
    customerDisplayName: "Mariana Londoño",
    customerEmail: "",
    city: "Barranquilla",
    rating: 5,
    title: "El tamaño de croqueta de 9 mm es ideal para razas pequeñas",
    comment:
      "Usé el selector «Encuentra su alimento» y elegí esta bolsa de 500 g para mi French Poodle. La micro-croqueta de 9 mm es fácil de masticar.",
    verifiedPurchase: false,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 8,
    createdAt: "2026-11-23T11:30:00.000Z",
    updatedAt: "2026-11-23T11:30:00.000Z",
  },
  {
    id: "rev-samba-006",
    productId: "prod-kit-001",
    productHandle: "kit-entrenamiento-y-nutricion-perros-samba-pet",
    productTitle: "Combo Nutrición Diaria y Premios (Alimento Seco 1 kg + 2 Galletas Hígado 200 g)",
    variantTitle: "Combo Perro Feliz · 1,4 kg Totales (1× Alimento 1 kg + 2× Galletas Hígado 200 g)",
    businessLine: "WATER_FILTERS",
    category: "Snacks y Galletas",
    customerDisplayName: "Jorge Eliécer Pardo",
    customerEmail: "",
    city: "Bogotá D.C.",
    rating: 5,
    title: "Práctico para recibir comida diaria y premios en un solo envío",
    comment:
      "Con este combo de 1,4 kg recibimos la bolsa de 1 kg de alimento seco y las 2 bolsas de galletas de hígado para los paseos.",
    verifiedPurchase: false,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 12,
    createdAt: "2026-11-24T15:10:00.000Z",
    updatedAt: "2026-11-24T15:10:00.000Z",
  },
];

interface SambaPetExperienceContextValue {
  isFoodFinderOpen: boolean;
  openFoodFinder: () => void;
  closeFoodFinder: () => void;
  isReviewsOpen: boolean;
  reviewsFilterHandle: string | "all";
  reviewsContextTitle: string | null;
  openReviewsPanel: (productHandle?: string | "all", productTitle?: string | null) => void;
  closeReviewsPanel: () => void;
  openDistributorForm: () => void;
  reviews: CustomerReview[];
}

const SambaPetExperienceContext = createContext<SambaPetExperienceContextValue | null>(null);

export function useSambaPetExperience(): SambaPetExperienceContextValue {
  const ctx = useContext(SambaPetExperienceContext);
  if (!ctx) {
    throw new Error("useSambaPetExperience must be used inside <SambaPetExperienceProvider>");
  }
  return ctx;
}

export function SambaPetExperienceProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { addItem, isOpen: isCartOpen } = useCart();

  // 1. Food Finder ("Encuentra su alimento") 2-step state
  const [isFoodFinderOpen, setIsFoodFinderOpen] = useState(false);
  const [finderStep, setFinderStep] = useState<1 | 2>(1);
  const [selectedLifeStage, setSelectedLifeStage] = useState<DogLifeStageId | null>(null);
  const [selectedFoodGoal, setSelectedFoodGoal] = useState<DogFoodGoalId | null>(null);
  const [selectedVariantByProduct, setSelectedVariantByProduct] = useState<Record<string, string>>({
    "prod-car-001": "var-car-001-uni",
    "prod-eco-001": "var-eco-001-p50",
    "prod-fil-001": "var-fil-001-ind",
    "prod-kit-001": "var-fil-001-fam",
  });
  const [addingVariantId, setAddingVariantId] = useState<string | null>(null);
  const [addedVariantId, setAddedVariantId] = useState<string | null>(null);

  // 2. Unified Reviews Drawer ("★ Reseñas") state — side panel on desktop, bottom sheet on mobile
  const [isReviewsOpen, setIsReviewsOpen] = useState(false);
  const [reviewsFilterHandle, setReviewsFilterHandle] = useState<string | "all">("all");
  const [reviewsContextTitle, setReviewsContextTitle] = useState<string | null>(null);
  const [reviews, setReviews] = useState<CustomerReview[]>(INITIAL_SEEDED_REVIEWS);
  const [loadingLiveReviews, setLoadingLiveReviews] = useState(false);
  const hasFetchedLiveReviewsRef = useRef(false);
  const savedScrollYRef = useRef<number>(0);
  const lastFocusedTriggerRef = useRef<HTMLElement | null>(null);
  const closeReviewsBtnRef = useRef<HTMLButtonElement>(null);
  const closeFinderBtnRef = useRef<HTMLButtonElement>(null);

  // Quick verified review submission inside unified drawer
  const [showWriteReview, setShowWriteReview] = useState(false);
  const [reviewName, setReviewName] = useState("");
  const [reviewEmail, setReviewEmail] = useState("");
  const [reviewCity, setReviewCity] = useState("");
  const [reviewOrderNumber, setReviewOrderNumber] = useState("");
  const [reviewProductHandle, setReviewProductHandle] = useState("galletas-de-higado-samba-pet");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Cookie banner & keyboard focus visibility so floating pill never overlaps consent or keyboard controls
  const [cookieBannerVisible, setCookieBannerVisible] = useState(false);
  const [keyboardInputFocused, setKeyboardInputFocused] = useState(false);
  useEffect(() => {
    const syncConsent = () => {
      try {
        const val = window.localStorage.getItem(SAMBAPET_CONSENT_KEY);
        setCookieBannerVisible(val !== "granted" && val !== "denied");
      } catch {
        setCookieBannerVisible(false);
      }
    };
    syncConsent();
    const onFocusIn = (e: FocusEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        setKeyboardInputFocused(true);
      }
    };
    const onFocusOut = () => setKeyboardInputFocused(false);
    window.addEventListener("sambapet-consent-change", syncConsent);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.removeEventListener("sambapet-consent-change", syncConsent);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Detect current product handle when browsing /products/[handle]
  const currentRouteHandle = useMemo(() => {
    if (!pathname?.startsWith("/products/")) return null;
    const raw = pathname.replace("/products/", "").split("/")[0]?.trim();
    return raw || null;
  }, [pathname]);

  const currentRouteProduct = useMemo(() => {
    if (!currentRouteHandle) return null;
    return (
      SAMBA_PET_FOOD_FINDER_CATALOG.find((p) => p.handle === currentRouteHandle) ?? null
    );
  }, [currentRouteHandle]);

  const refreshReviews = useCallback(async () => {
    setLoadingLiveReviews(true);
    try {
      const res = await getPublishedReviewsAction({});
      if (Array.isArray(res.reviews)) {
        setReviews(res.reviews);
        hasFetchedLiveReviewsRef.current = true;
      }
    } catch {
      // Preserve current reviews list on transient network error
    } finally {
      setLoadingLiveReviews(false);
    }
  }, []);

  const restoreTriggerFocusAndScroll = useCallback(() => {
    if (typeof window === "undefined") return;
    const y = savedScrollYRef.current;
    const trigger = lastFocusedTriggerRef.current;
    window.requestAnimationFrame(() => {
      if (typeof y === "number" && Math.abs(window.scrollY - y) > 4) {
        window.scrollTo({ top: y });
      }
      if (trigger && typeof trigger.focus === "function" && document.contains(trigger)) {
        trigger.focus({ preventScroll: true });
      }
    });
  }, []);

  const openFoodFinder = useCallback(() => {
    if (typeof window !== "undefined") {
      savedScrollYRef.current = window.scrollY;
      lastFocusedTriggerRef.current = document.activeElement as HTMLElement | null;
    }
    setIsReviewsOpen(false);
    setFinderStep(1);
    setSelectedLifeStage(null);
    setSelectedFoodGoal(null);
    setIsFoodFinderOpen(true);
    window.setTimeout(() => {
      closeFinderBtnRef.current?.focus({ preventScroll: true });
    }, 50);
  }, []);

  const closeFoodFinder = useCallback(() => {
    setIsFoodFinderOpen(false);
    restoreTriggerFocusAndScroll();
  }, [restoreTriggerFocusAndScroll]);

  const openReviewsPanel = useCallback(
    (productHandle?: string | "all", productTitle?: string | null) => {
      if (typeof window !== "undefined") {
        savedScrollYRef.current = window.scrollY;
        lastFocusedTriggerRef.current = document.activeElement as HTMLElement | null;
      }
      setIsFoodFinderOpen(false);

      const effectiveHandle =
        productHandle && productHandle !== "all"
          ? productHandle
          : currentRouteHandle ?? "all";
      const effectiveTitle =
        productTitle ??
        (effectiveHandle !== "all"
          ? SAMBA_PET_FOOD_FINDER_CATALOG.find((p) => p.handle === effectiveHandle)?.title ??
            effectiveHandle
          : null);

      setReviewsFilterHandle(effectiveHandle);
      setReviewsContextTitle(effectiveTitle);
      if (effectiveHandle !== "all") {
        setReviewProductHandle(effectiveHandle);
      }
      setIsReviewsOpen(true);

      if (!hasFetchedLiveReviewsRef.current) {
        void refreshReviews();
      }

      window.setTimeout(() => {
        closeReviewsBtnRef.current?.focus({ preventScroll: true });
      }, 50);
    },
    [currentRouteHandle, refreshReviews],
  );

  const closeReviewsPanel = useCallback(() => {
    setIsReviewsOpen(false);
    restoreTriggerFocusAndScroll();
  }, [restoreTriggerFocusAndScroll]);

  const openDistributorForm = useCallback(() => {
    setIsFoodFinderOpen(false);
    setIsReviewsOpen(false);
    if (typeof window !== "undefined") {
      const formEl = document.getElementById("formulario-distribuidor");
      if (formEl) {
        formEl.scrollIntoView({ behavior: "smooth", block: "start" });
        const firstInput = formEl.querySelector<HTMLInputElement>("input[name='name'], input");
        if (firstInput) {
          window.setTimeout(() => firstInput.focus({ preventScroll: true }), 320);
        }
        return;
      }
    }
    router.push("/distribuidores#formulario-distribuidor");
  }, [router]);

  useEffect(() => {
    if (!isFoodFinderOpen && !isReviewsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (isFoodFinderOpen) closeFoodFinder();
        if (isReviewsOpen) closeReviewsPanel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFoodFinderOpen, isReviewsOpen, closeFoodFinder, closeReviewsPanel]);

  const matchedFinderProducts = useMemo(
    () =>
      resolveFoodFinderMatches(
        SAMBA_PET_FOOD_FINDER_CATALOG,
        selectedLifeStage,
        selectedFoodGoal,
      ),
    [selectedLifeStage, selectedFoodGoal],
  );

  const handleSelectFoodGoal = (goal: DogFoodGoalId) => {
    setSelectedFoodGoal(goal);
    const stage = selectedLifeStage ?? "ALL_STAGES";
    const matches = resolveFoodFinderMatches(
      SAMBA_PET_FOOD_FINDER_CATALOG,
      stage,
      goal,
    );

    // Exact 1 match -> open that food's PDP directly!
    if (matches.length === 1 && matches[0]) {
      const single = matches[0];
      setIsFoodFinderOpen(false);
      if (pathname !== `/products/${single.handle}`) {
        router.push(`/products/${single.handle}`);
      }
    }
  };

  const handleFinderAddToCart = async (variantId: string) => {
    if (addingVariantId) return;
    setAddingVariantId(variantId);
    const ok = await addItem(variantId, 1);
    setAddingVariantId(null);
    if (ok) {
      setAddedVariantId(variantId);
      window.setTimeout(() => {
        setAddedVariantId(null);
        setIsFoodFinderOpen(false);
      }, 850);
    }
  };

  const filteredReviews = useMemo(() => {
    if (reviewsFilterHandle === "all") return reviews;
    return reviews.filter((r) => r.productHandle === reviewsFilterHandle);
  }, [reviews, reviewsFilterHandle]);

  const averageRating = useMemo(() => {
    if (filteredReviews.length === 0) return null;
    const sum = filteredReviews.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / filteredReviews.length).toFixed(1));
  }, [filteredReviews]);

  const handleQuickReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewFeedback(null);
    setReviewSubmitting(true);
    try {
      const targetProd =
        SAMBA_PET_FOOD_FINDER_CATALOG.find((p) => p.handle === reviewProductHandle) ??
        SAMBA_PET_FOOD_FINDER_CATALOG[0]!;
      const created = await submitCustomerReviewAction({
        productHandle: targetProd.handle,
        variantTitle: targetProd.variants[0]?.title ?? "Presentación Estándar",
        rating: reviewRating,
        title: reviewTitle.trim(),
        comment: reviewComment.trim(),
        customerName: reviewName.trim(),
        customerEmail: reviewEmail.trim(),
        customerCity: reviewCity.trim() || "Bogotá D.C.",
        orderNumber: reviewOrderNumber.trim(),
      });
      setReviewFeedback({
        type: "ok",
        text: `¡Gracias! Tu opinión sobre ${created.productTitle} quedó registrada.`,
      });
      setReviewTitle("");
      setReviewComment("");
      setShowWriteReview(false);
      await refreshReviews();
    } catch (err) {
      setReviewFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "No fue posible enviar la reseña.",
      });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const isCheckoutOrAdmin =
    pathname?.startsWith("/checkout") || pathname?.startsWith("/admin");
  const hideFloatingReviewsBtn =
    Boolean(isCheckoutOrAdmin) ||
    isFoodFinderOpen ||
    isReviewsOpen ||
    isCartOpen ||
    cookieBannerVisible ||
    keyboardInputFocused;

  const ctxValue = useMemo<SambaPetExperienceContextValue>(
    () => ({
      isFoodFinderOpen,
      openFoodFinder,
      closeFoodFinder,
      isReviewsOpen,
      reviewsFilterHandle,
      reviewsContextTitle,
      openReviewsPanel,
      closeReviewsPanel,
      openDistributorForm,
      reviews,
    }),
    [
      isFoodFinderOpen,
      openFoodFinder,
      closeFoodFinder,
      isReviewsOpen,
      reviewsFilterHandle,
      reviewsContextTitle,
      openReviewsPanel,
      closeReviewsPanel,
      openDistributorForm,
      reviews,
    ],
  );

  return (
    <SambaPetExperienceContext.Provider value={ctxValue}>
      {children}

      {/* =====================================================================
          ACCESO FLOTANTE UNIFICADO DE RESEÑAS (Abre el mismo panel lateral/inferior)
         ===================================================================== */}
      {!hideFloatingReviewsBtn && (
        <button
          type="button"
          data-testid="floating-reviews-trigger"
          onClick={() =>
            openReviewsPanel(
              currentRouteHandle ?? "all",
              currentRouteProduct?.title ?? null,
            )
          }
          aria-label="Abrir panel de reseñas de alimentos Samba Pet"
          className={cn(
            "fixed left-3.5 z-[54] inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#192B46]/20 bg-white px-3.5 py-2 text-xs font-bold text-[#192B46] shadow-md transition-colors hover:border-[#B94417] hover:text-[#B94417] sm:left-6",
            currentRouteHandle ? "bottom-24 lg:bottom-6" : "bottom-5 sm:bottom-6",
          )}
        >
          <span className="text-[#E2A856]" aria-hidden>
            ★
          </span>
          <span>Reseñas</span>
        </button>
      )}

      {/* =====================================================================
          1. MODAL DE MÁXIMO 2 PASOS: «ENCUENTRA SU ALIMENTO» (0, 1 o varias coincidencias)
         ===================================================================== */}
      {isFoodFinderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Encuentra su alimento en máximo 2 pasos"
          data-testid="food-finder-modal"
          className="fixed inset-0 z-[75] flex items-end justify-center sm:items-center sm:p-4"
        >
          <div
            onClick={closeFoodFinder}
            className="fixed inset-0 bg-[#192B46]/65 backdrop-blur-xs"
            aria-hidden
          />

          <div className="relative z-10 flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-[#192B46]/15 bg-[#FFF8F0] text-[#192B46] shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between gap-3 border-b border-[#192B46]/12 bg-[#192B46] px-5 py-4 text-white sm:px-7">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B94417] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  🐾 Selector en 2 Pasos · Samba Pet
                </span>
                <h2 className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold !text-white sm:text-xl">
                  Encuentra su alimento
                </h2>
              </div>
              <button
                ref={closeFinderBtnRef}
                type="button"
                onClick={closeFoodFinder}
                aria-label="Cerrar selector Encuentra su alimento"
                className="grid size-9 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white hover:text-[#192B46]"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-[#192B46]/10 bg-white px-5 py-2.5 text-xs sm:px-7">
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setFinderStep(1)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold transition-colors",
                    finderStep === 1
                      ? "bg-[#192B46] text-white"
                      : "bg-[#FFF8F0] text-[#192B46] hover:bg-[#192B46]/10",
                  )}
                >
                  <span>1. Etapa de vida</span>
                </button>
                <span aria-hidden className="text-[#273447]/40">
                  →
                </span>
                <button
                  type="button"
                  disabled={!selectedLifeStage}
                  onClick={() => selectedLifeStage && setFinderStep(2)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold transition-colors",
                    finderStep === 2
                      ? "bg-[#192B46] text-white"
                      : "bg-[#FFF8F0] text-[#273447] disabled:opacity-45",
                  )}
                >
                  <span>2. Comida diaria o premios</span>
                </button>
              </div>

              {selectedLifeStage && (
                <button
                  type="button"
                  onClick={() => {
                    setFinderStep(1);
                    setSelectedLifeStage(null);
                    setSelectedFoodGoal(null);
                  }}
                  className="text-[11px] font-semibold text-[#B94417] underline hover:text-[#192B46]"
                >
                  Cambiar selección
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-7">
              {finderStep === 1 ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                      Paso 1 de 2 · Etapa de vida
                    </p>
                    <h3 className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-[#192B46] sm:text-xl">
                      ¿En qué etapa de vida está tu perro?
                    </h3>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      {
                        id: "PUPPY_SMALL" as DogLifeStageId,
                        badge: "3–12 meses o 1,5–10 kg",
                        title: "Cachorro o Raza Pequeña",
                        desc: "Micro-croqueta horneada de 9 mm y premios fáciles de masticar.",
                      },
                      {
                        id: "ADULT_MEDIUM_LARGE" as DogLifeStageId,
                        badge: "1 a 7+ años · 11 a 45+ kg",
                        title: "Perro Adulto o Senior",
                        desc: "Croqueta horneada de 14 mm y galletas de hígado 100 % naturales.",
                      },
                      {
                        id: "ALL_STAGES" as DogLifeStageId,
                        badge: "Varias edades en casa",
                        title: "Comparar todas las etapas",
                        desc: "Compara todas las referencias de comida diaria o premios vigentes.",
                      },
                    ].map((opt) => {
                      const active = selectedLifeStage === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`finder-step1-${opt.id}`}
                          onClick={() => {
                            setSelectedLifeStage(opt.id);
                            setSelectedFoodGoal(null);
                            setFinderStep(2);
                          }}
                          className={cn(
                            "flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors",
                            active
                              ? "border-[#192B46] bg-[#192B46] text-white shadow-sm"
                              : "border-[#192B46]/15 bg-white text-[#192B46] hover:border-[#B94417]",
                          )}
                        >
                          <div>
                            <span
                              className={cn(
                                "inline-block rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold",
                                active
                                  ? "bg-[#B94417] text-white"
                                  : "bg-[#FFF8F0] text-[#B94417]",
                              )}
                            >
                              {opt.badge}
                            </span>
                            <h4 className="mt-2 font-[family-name:var(--font-display)] text-base font-bold">
                              {opt.title}
                            </h4>
                            <p
                              className={cn(
                                "mt-1 text-xs leading-relaxed",
                                active ? "text-white/85" : "text-[#273447]",
                              )}
                            >
                              {opt.desc}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "mt-3 inline-flex items-center gap-1 text-xs font-bold",
                              active ? "text-[#E2A856]" : "text-[#B94417]",
                            )}
                          >
                            Continuar →
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                      Paso 2 de 2 · Alimentación
                    </p>
                    <h3 className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-[#192B46] sm:text-xl">
                      ¿Buscas comida diaria, premios o combo?
                    </h3>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      {
                        id: "DAILY_FOOD" as DogFoodGoalId,
                        title: "Comida diaria",
                        desc: "Alimento seco horneado completo.",
                      },
                      {
                        id: "TREATS" as DogFoodGoalId,
                        title: "Premios",
                        desc: "Galletas de hígado horneadas.",
                      },
                      {
                        id: "COMBO_KIT" as DogFoodGoalId,
                        title: "Combo ahorro",
                        desc: "Alimento 1 kg + 2 bolsas premios.",
                      },
                      {
                        id: "BOTH" as DogFoodGoalId,
                        title: "Comparar opciones",
                        desc: "Ver comida diaria y premios juntos.",
                      },
                    ].map((goal) => {
                      const active = selectedFoodGoal === goal.id;
                      return (
                        <button
                          key={goal.id}
                          type="button"
                          data-testid={`finder-step2-${goal.id}`}
                          onClick={() => handleSelectFoodGoal(goal.id)}
                          className={cn(
                            "rounded-2xl border p-3 text-left transition-colors",
                            active
                              ? "border-[#192B46] bg-[#192B46] text-white shadow-xs"
                              : "border-[#192B46]/15 bg-white text-[#192B46] hover:border-[#B94417]",
                          )}
                        >
                          <p className="text-sm font-bold">{goal.title}</p>
                          <p
                            className={cn(
                              "mt-0.5 text-xs",
                              active ? "text-white/80" : "text-[#273447]",
                            )}
                          >
                            {goal.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {selectedFoodGoal && matchedFinderProducts.length === 0 && (
                    <div
                      data-testid="food-finder-zero-matches"
                      className="rounded-2xl border border-[#192B46]/15 bg-white p-5 text-center"
                    >
                      <p className="text-sm font-bold text-[#192B46]">
                        No hay un combo prearmado para esta etapa específica
                      </p>
                      <p className="mt-1 text-xs text-[#273447]">
                        El Combo Perro Feliz incluye croqueta de 14 mm para perros adultos. Para cachorros o razas pequeñas puedes cambiar la selección a comida diaria (croqueta 9 mm) o ver todo el catálogo.
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFoodGoal(null);
                            setFinderStep(1);
                          }}
                          className="btn btn-primary min-h-10 px-4 text-xs"
                        >
                          Cambiar selección
                        </button>
                        <Link
                          href="/products"
                          onClick={() => setIsFoodFinderOpen(false)}
                          className="btn btn-secondary min-h-10 px-4 text-xs"
                        >
                          Ver catálogo
                        </Link>
                      </div>
                    </div>
                  )}

                  {selectedFoodGoal && matchedFinderProducts.length > 0 && (
                    <div
                      data-testid="food-finder-results"
                      className="space-y-4 border-t border-[#192B46]/12 pt-4"
                    >
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#B94417]">
                        Compara {matchedFinderProducts.length} opciones disponibles (peso, precio y $/kg):
                      </p>

                      <div className="grid gap-4 sm:grid-cols-2">
                        {matchedFinderProducts.map((item) => {
                          const activeVarId =
                            selectedVariantByProduct[item.id] ?? item.variants[0]!.id;
                          const activeVar =
                            item.variants.find((v) => v.id === activeVarId) ??
                            item.variants[0]!;
                          const isAdding = addingVariantId === activeVar.id;
                          const isAdded = addedVariantId === activeVar.id;
                          const ctaText = describePresentationCtaLabel({
                            unitsPerPack: activeVar.unitsPerPack,
                            isBundle: item.isBundle,
                            variantTitle: activeVar.title,
                          });

                          return (
                            <div
                              key={item.id}
                              data-testid={`finder-result-card-${item.handle}`}
                              className="flex flex-col justify-between rounded-2xl border border-[#192B46]/15 bg-white p-4 shadow-2xs"
                            >
                              <div className="space-y-3">
                                <div className="flex items-start gap-3">
                                  <div className="relative aspect-square w-20 shrink-0 overflow-hidden rounded-xl border border-[#192B46]/10 bg-[#FFF8F0]">
                                    <Image
                                      src={item.imageUrl}
                                      alt={item.title}
                                      width={160}
                                      height={160}
                                      sizes="80px"
                                      className="h-full w-full object-contain"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <span className="rounded-full bg-[#192B46] px-2 py-0.5 text-[10px] font-bold text-white">
                                      {item.category}
                                    </span>
                                    <h4 className="mt-1 font-[family-name:var(--font-display)] text-sm font-bold leading-snug text-[#192B46]">
                                      {item.title}
                                    </h4>
                                    <p className="mt-0.5 text-[11px] text-[#273447]">
                                      {item.kibbleOrShapeNote}
                                    </p>
                                  </div>
                                </div>

                                {item.variants.length > 1 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {item.variants.map((v) => {
                                      const isSelected = v.id === activeVar.id;
                                      return (
                                        <button
                                          key={v.id}
                                          type="button"
                                          aria-pressed={isSelected}
                                          onClick={() =>
                                            setSelectedVariantByProduct((prev) => ({
                                              ...prev,
                                              [item.id]: v.id,
                                            }))
                                          }
                                          className={cn(
                                            "rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors",
                                            isSelected
                                              ? "border-[#192B46] bg-[#192B46] text-white"
                                              : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                                          )}
                                        >
                                          {isSelected ? `✓ ${v.shortLabel}` : v.shortLabel}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#192B46]/10 bg-[#FFF8F0] p-2.5 text-xs">
                                  <div>
                                    <span className="block text-[10px] font-bold uppercase text-[#273447]">
                                      Presentación
                                    </span>
                                    <strong
                                      data-testid={`finder-weight-${item.handle}`}
                                      className="font-mono text-xs font-extrabold text-[#192B46]"
                                    >
                                      {activeVar.weightLabel}
                                    </strong>
                                  </div>
                                  <div className="text-right">
                                    <strong className="block font-mono text-sm font-extrabold text-[#192B46]">
                                      ${activeVar.priceCop.toLocaleString("es-CO")} COP
                                    </strong>
                                    <span
                                      data-testid={`finder-price-per-kilo-${item.handle}`}
                                      className="font-mono text-[11px] font-bold text-[#B94417]"
                                    >
                                      ${activeVar.pricePerKiloCop.toLocaleString("es-CO")} COP/kg
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="mt-3 flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  data-testid={`finder-buy-btn-${item.handle}`}
                                  disabled={Boolean(addingVariantId)}
                                  onClick={() => void handleFinderAddToCart(activeVar.id)}
                                  className="btn btn-primary min-h-10 flex-1 px-3 text-xs"
                                >
                                  {isAdded ? (
                                    <>
                                      <CheckIcon size={14} />
                                      <span>✓ 1 agregada al carrito</span>
                                    </>
                                  ) : isAdding ? (
                                    "Agregando…"
                                  ) : (
                                    ctaText
                                  )}
                                </button>
                                <Link
                                  href={`/products/${item.handle}?sku=${encodeURIComponent(activeVar.sku)}`}
                                  onClick={() => setIsFoodFinderOpen(false)}
                                  className="btn btn-secondary min-h-10 px-3 text-xs"
                                >
                                  Abrir ficha
                                </Link>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          2. PANEL UNIFICADO DE RESEÑAS (Lateral en Escritorio · Desde Abajo en Celular)
         ===================================================================== */}
      {isReviewsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Opiniones de alimentos Samba Pet"
          data-testid="unified-reviews-drawer"
          className="fixed inset-0 z-[76] flex items-end justify-end"
        >
          <div
            onClick={closeReviewsPanel}
            className="fixed inset-0 bg-[#192B46]/60 backdrop-blur-xs"
            aria-hidden
          />

          <div className="relative z-10 flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[#192B46]/15 bg-[#FFF8F0] text-[#192B46] shadow-2xl md:h-dvh md:max-h-dvh md:max-w-md md:rounded-none md:rounded-l-3xl md:border-l md:border-t-0">
            <div className="flex items-center justify-between gap-3 border-b border-[#192B46]/12 bg-[#192B46] px-5 py-4 text-white">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#B94417] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  ★ Opiniones Reales · Samba Pet
                </span>
                <h2 className="mt-1 truncate font-[family-name:var(--font-display)] text-base font-bold !text-white sm:text-lg">
                  {reviewsFilterHandle !== "all" && reviewsContextTitle
                    ? reviewsContextTitle
                    : "Reseñas de Tutores Caninos"}
                </h2>
              </div>
              <button
                ref={closeReviewsBtnRef}
                type="button"
                onClick={closeReviewsPanel}
                aria-label="Cerrar panel de reseñas"
                className="grid size-9 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white hover:text-[#192B46]"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#192B46]/10 bg-white px-5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                {averageRating !== null ? (
                  <span className="inline-flex items-center gap-1 font-bold text-[#192B46]">
                    <span className="text-[#E2A856]" aria-hidden>
                      ★
                    </span>
                    <span>
                      {averageRating.toFixed(1)} ({filteredReviews.length}{" "}
                      {filteredReviews.length === 1 ? "opinión" : "opiniones"})
                    </span>
                  </span>
                ) : (
                  <span className="font-semibold text-[#273447]">Sin calificaciones aún</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {currentRouteHandle && reviewsFilterHandle !== "all" && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewsFilterHandle("all");
                      setReviewsContextTitle(null);
                    }}
                    className="text-[11px] font-semibold text-[#B94417] underline"
                  >
                    Ver todos los alimentos
                  </button>
                )}
                {currentRouteHandle && reviewsFilterHandle === "all" && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewsFilterHandle(currentRouteHandle);
                      setReviewsContextTitle(currentRouteProduct?.title ?? currentRouteHandle);
                    }}
                    className="text-[11px] font-semibold text-[#B94417] underline"
                  >
                    Solo este alimento
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowWriteReview((v) => !v)}
                  className="rounded-full border border-[#192B46]/20 bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-bold text-[#192B46] hover:border-[#B94417]"
                >
                  {showWriteReview ? "Cerrar formulario" : "Escribir reseña"}
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-5">
              {showWriteReview && (
                <form
                  onSubmit={handleQuickReviewSubmit}
                  className="space-y-2.5 rounded-2xl border border-[#192B46]/15 bg-white p-4 text-xs shadow-2xs"
                >
                  <p className="font-bold text-[#192B46]">
                    Registrar opinión vinculada a tu pedido entregado
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={reviewName}
                      onChange={(e) => setReviewName(e.target.value)}
                      placeholder="Tu nombre *"
                      className="rounded-lg border border-line bg-[#FFF8F0] px-3 py-2 text-xs text-[#192B46]"
                    />
                    <input
                      type="email"
                      required
                      value={reviewEmail}
                      onChange={(e) => setReviewEmail(e.target.value)}
                      placeholder="Correo de compra *"
                      className="rounded-lg border border-line bg-[#FFF8F0] px-3 py-2 text-xs text-[#192B46]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={reviewOrderNumber}
                      onChange={(e) => setReviewOrderNumber(e.target.value)}
                      placeholder="N.° pedido (ORD-2026-...)"
                      className="rounded-lg border border-line bg-[#FFF8F0] px-3 py-2 font-mono text-xs text-[#192B46]"
                    />
                    <input
                      type="text"
                      value={reviewCity}
                      onChange={(e) => setReviewCity(e.target.value)}
                      placeholder="Ciudad"
                      className="rounded-lg border border-line bg-[#FFF8F0] px-3 py-2 text-xs text-[#192B46]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#273447]">Calificación:</span>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRating(star)}
                        aria-label={`${star} estrellas`}
                        className="p-0.5 text-[#E2A856]"
                      >
                        <StarIcon size={16} filled={star <= reviewRating} />
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    required
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="Título breve *"
                    className="w-full rounded-lg border border-line bg-[#FFF8F0] px-3 py-2 text-xs text-[#192B46]"
                  />
                  <textarea
                    rows={2}
                    required
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Cuéntanos cómo le fue a tu perro con esta presentación *"
                    className="w-full rounded-lg border border-line bg-[#FFF8F0] px-3 py-2 text-xs text-[#192B46]"
                  />
                  <button
                    type="submit"
                    disabled={reviewSubmitting}
                    className="btn btn-primary min-h-9 w-full text-xs"
                  >
                    {reviewSubmitting ? "Enviando…" : "Enviar opinión"}
                  </button>
                </form>
              )}

              {reviewFeedback && (
                <div
                  role="status"
                  className={cn(
                    "rounded-xl border p-3 text-xs",
                    reviewFeedback.type === "ok"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-red-300 bg-red-50 text-red-900",
                  )}
                >
                  {reviewFeedback.text}
                </div>
              )}

              {loadingLiveReviews && filteredReviews.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#273447]">
                  Consultando reseñas…
                </p>
              ) : filteredReviews.length === 0 ? (
                <div
                  data-testid="reviews-empty-state"
                  className="rounded-2xl border border-[#192B46]/15 bg-white p-6 text-center"
                >
                  <p className="text-sm font-bold text-[#192B46]">
                    Aún no hay reseñas de este producto
                  </p>
                  <p className="mt-1 text-xs text-[#273447]">
                    Solo publicamos opiniones reales y marcamos como verificadas las vinculadas a una compra entregada de Samba Pet.
                  </p>
                </div>
              ) : (
                filteredReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-2xl border border-[#192B46]/12 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1 text-[#E2A856]">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <StarIcon key={n} size={12} filled={n <= rev.rating} />
                        ))}
                      </div>
                      {rev.verifiedPurchase ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[10px] font-bold text-[#192B46] ring-1 ring-[#192B46]/15">
                          <VerifiedBadgeIcon size={12} />
                          <span>Compra entregada verificada</span>
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-[#273447]">
                          Opinión registrada
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-xs font-bold text-[#192B46] sm:text-sm">
                      {rev.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#273447]">
                      {rev.comment}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[11px] text-[#273447]">
                      <span className="font-semibold text-[#192B46]">
                        {rev.customerDisplayName} · {rev.city}
                      </span>
                      <span className="truncate font-mono text-[10px] text-[#B94417]">
                        {rev.productTitle}
                      </span>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </SambaPetExperienceContext.Provider>
  );
}
