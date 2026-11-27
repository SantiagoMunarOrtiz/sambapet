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
import {
  CheckIcon,
  CloseIcon,
  StarIcon,
  VerifiedBadgeIcon,
} from "@/components/ui/Icons";
import type { CustomerReview } from "@/lib/commerce/types";
import { cn } from "@/lib/utils";

export type DogLifeStageId = "PUPPY_SMALL" | "ADULT_MEDIUM_LARGE" | "ALL_STAGES";
export type DogFoodGoalId = "DAILY_FOOD" | "TREATS" | "BOTH";

export interface CatalogFoodFinderVariant {
  id: string;
  sku: string;
  title: string;
  shortLabel: string;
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
        weightGrams: 1000,
        weightLabel: "1 kg (1.000 g)",
        priceCop: 42900,
        compareAtCop: 48900,
        pricePerKiloCop: 42900,
      },
      {
        id: "var-car-001-anu",
        sku: "ALI-001-PACK3",
        title: "Pack Trimestral x 3 Bolsas (3 kg · Contiene 3 Unidades de 1 kg)",
        shortLabel: "Pack 3 kg (3 bolsas)",
        weightGrams: 3000,
        weightLabel: "3 kg (3 × 1 kg)",
        priceCop: 118900,
        compareAtCop: 128700,
        pricePerKiloCop: 39633,
      },
      {
        id: "var-ali-001-caja10",
        sku: "ALI-001-CAJA10",
        title: "Caja Mayorista x 10 Bolsas (10 kg · Contiene 10 Unidades de 1 kg)",
        shortLabel: "Caja 10 kg (10 bolsas)",
        weightGrams: 10000,
        weightLabel: "10 kg (10 × 1 kg)",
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
        sku: "ACC-001-SM",
        title: "Bolsa Doypack x 500 g · Croqueta Pequeña 9 mm (1 Unidad)",
        shortLabel: "Bolsa 500 g",
        weightGrams: 500,
        weightLabel: "500 g (0,5 kg)",
        priceCop: 23900,
        compareAtCop: 27900,
        pricePerKiloCop: 47800,
      },
      {
        id: "var-acc-001-lxl",
        sku: "ACC-001-LXL",
        title: "Bolsa Doypack x 1,5 kg · Ahorro Mensual (Contiene 3 Unidades equivalentes de 500 g)",
        shortLabel: "Pack 1,5 kg",
        weightGrams: 1500,
        weightLabel: "1,5 kg (1.500 g)",
        priceCop: 64900,
        compareAtCop: 71700,
        pricePerKiloCop: 43267,
      },
      {
        id: "var-eco-001-c500",
        sku: "ACC-001-CAJA20",
        title: "Caja Mayorista x 10 Bolsas de 500 g (5 kg · Contiene 10 Unidades)",
        shortLabel: "Caja 5 kg (10 bolsas)",
        weightGrams: 5000,
        weightLabel: "5 kg (10 × 500 g)",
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
    kibbleOrShapeNote: "100 % Natural · Libre de Carnaza · Apto para cachorros (> 3 meses), adultos y senior",
    imageUrl: "/images/products/IMG_7046.webp",
    variants: [
      {
        id: "var-fil-001-ind",
        sku: "SNK-001-UND",
        title: "Bolsa Doypack Resellable x 200 g (1 Unidad · ~45 Galletas)",
        shortLabel: "Bolsa 200 g (~45 galletas)",
        weightGrams: 200,
        weightLabel: "200 g (0,2 kg · ~45 galletas)",
        priceCop: 24900,
        compareAtCop: 28900,
        pricePerKiloCop: 124500,
      },
      {
        id: "var-snk-001-pack3",
        sku: "SNK-001-PACK3",
        title: "Pack Ahorro x 3 Bolsas (600 g · Contiene 3 Unidades de 200 g)",
        shortLabel: "Pack 600 g (3 bolsas)",
        weightGrams: 600,
        weightLabel: "600 g (3 × 200 g)",
        priceCop: 68900,
        compareAtCop: 74700,
        pricePerKiloCop: 114833,
      },
      {
        id: "var-snk-001-caja12",
        sku: "SNK-001-CAJA12",
        title: "Caja Mayorista x 12 Bolsas (2,4 kg · Contiene 12 Unidades de 200 g)",
        shortLabel: "Caja 2,4 kg (12 bolsas)",
        weightGrams: 2400,
        weightLabel: "2,4 kg (12 × 200 g)",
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
    lifeStages: ["ADULT_MEDIUM_LARGE", "ALL_STAGES"],
    foodGoals: ["BOTH"],
    summary:
      "Plan integral que combina 1 bolsa de Alimento Seco Horneado (1 kg) + 2 bolsas de Snacks de Hígado (400 g) con ahorro directo.",
    kibbleOrShapeNote: "1,4 kg netos totales · Comida diaria + premios 100 % naturales",
    imageUrl: "/images/products/IMG_7036.webp",
    variants: [
      {
        id: "var-fil-001-fam",
        sku: "KIT-001-SAMBA",
        title: "Combo Perro Feliz · 1,4 kg Totales (1x Alimento 1 kg + 2x Galletas Hígado 200 g)",
        shortLabel: "Combo 1,4 kg (3 bolsas)",
        weightGrams: 1400,
        weightLabel: "1,4 kg (1 kg Alimento + 400 g Galletas)",
        priceCop: 84900,
        compareAtCop: 92700,
        pricePerKiloCop: 60643,
      },
    ],
  },
];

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
      "Compré la bolsa Doypack de 200 g de Galletas de Hígado Horneadas para entrenar a Bruno. Huelen a hígado real, no dejan grasa en las manos y el cierre zipper mantiene las 45 estrellitas crocantes toda la semana.",
    verifiedPurchase: true,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 14,
    createdAt: "2026-11-18T14:20:00.000Z",
    updatedAt: "2026-11-18T14:20:00.000Z",
  },
  {
    id: "rev-samba-002",
    productId: "prod-fil-001",
    productHandle: "galletas-de-higado-samba-pet",
    productTitle: "Galletas de Hígado Horneadas para Perros · Samba Pet",
    variantTitle: "Pack Ahorro x 3 Bolsas (600 g · Contiene 3 Unidades de 200 g)",
    businessLine: "WATER_FILTERS",
    category: "Snacks y Galletas",
    customerDisplayName: "Andrés Felipe Gómez",
    customerEmail: "",
    city: "Bogotá D.C.",
    rating: 5,
    title: "Excelente relación peso y precio por kilo en el Pack x 3 bolsas",
    comment:
      "Tenemos dos perros mestizos medianos de 16 kg y el Pack Ahorro de 600 g nos rinde todo el mes para los paseos diarios. Se nota que son horneadas con ingredientes naturales sin conservantes químicos.",
    verifiedPurchase: true,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 9,
    createdAt: "2026-11-20T16:45:00.000Z",
    updatedAt: "2026-11-20T16:45:00.000Z",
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
    title: "Digestión perfecta y pelaje brillante desde la segunda semana",
    comment:
      "Hicimos la transición gradual de 7 días al Alimento Seco Balanceado Horneado de 1 kg para nuestro Labrador de 28 kg. La croqueta horneada de 14 mm tiene excelente palatabilidad y mejoró notablemente su digestión.",
    verifiedPurchase: true,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 18,
    createdAt: "2026-11-21T10:15:00.000Z",
    updatedAt: "2026-11-21T10:15:00.000Z",
  },
  {
    id: "rev-samba-004",
    productId: "prod-car-001",
    productHandle: "alimento-seco-horneado-perros-samba-pet",
    productTitle: "Alimento Seco Balanceado Horneado para Perros · Samba Pet",
    variantTitle: "Pack Trimestral x 3 Bolsas (3 kg · Contiene 3 Unidades de 1 kg)",
    businessLine: "WATER_FILTERS",
    category: "Alimento Seco",
    customerDisplayName: "Sebastián Duarte",
    customerEmail: "",
    city: "Bucaramanga",
    rating: 5,
    title: "Las bolsas individuales de 1 kg conservan el aroma como recién abierto",
    comment:
      "Pedí el Pack de 3 kg de Alimento Seco Horneado. A diferencia de los bultos grandes que pierden aroma al abrirlos, tener 3 bolsas Doypack de 1 kg con cierre hermético mantiene cada porción fresca.",
    verifiedPurchase: true,
    orderId: null,
    orderNumber: null,
    status: "PUBLISHED",
    helpfulCount: 11,
    createdAt: "2026-11-22T19:00:00.000Z",
    updatedAt: "2026-11-22T19:00:00.000Z",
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
    title: "El tamaño de croqueta de 9 mm es ideal para mi French Poodle",
    comment:
      "Usé el botón «Encuentra su alimento» y me recomendó esta referencia de 500 g para razas pequeñas y cachorros. La croqueta de 9 mm es fácil de masticar y le encanta el sabor a carne e hígado bovino.",
    verifiedPurchase: true,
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
    variantTitle: "Combo Perro Feliz · 1,4 kg Totales (1x Alimento 1 kg + 2x Galletas Hígado 200 g)",
    businessLine: "WATER_FILTERS",
    category: "Snacks y Galletas",
    customerDisplayName: "Jorge Eliécer Pardo",
    customerEmail: "",
    city: "Bogotá D.C.",
    rating: 5,
    title: "El combo más completo para cubrir comida diaria y premios de paseo",
    comment:
      "Con este combo de 1,4 kg cubrimos tanto las dos comidas diarias de alimento seco como las galletas de hígado para premiar a nuestro Border Collie en el parque. Llegó al día siguiente en Bogotá.",
    verifiedPurchase: true,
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
  const { addItem } = useCart();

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
  const [autoOpenedHandle, setAutoOpenedHandle] = useState<string | null>(null);

  // 2. Floating Reviews Window ("★ Reseñas") state
  const [isReviewsOpen, setIsReviewsOpen] = useState(false);
  const [reviewsFilterHandle, setReviewsFilterHandle] = useState<string | "all">("all");
  const [reviewsContextTitle, setReviewsContextTitle] = useState<string | null>(null);
  const [reviews, setReviews] = useState<CustomerReview[]>(INITIAL_SEEDED_REVIEWS);
  const savedScrollYRef = useRef<number>(0);

  // Quick review submission inside floating panel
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

  // Detect current product handle when browsing /products/[handle]
  const currentRouteProduct = useMemo(() => {
    if (!pathname?.startsWith("/products/")) return null;
    const rawHandle = pathname.replace("/products/", "").split("/")[0]?.trim();
    if (!rawHandle) return null;
    return (
      SAMBA_PET_FOOD_FINDER_CATALOG.find((p) => p.handle === rawHandle) ?? null
    );
  }, [pathname]);

  const refreshReviews = useCallback(async () => {
    try {
      const res = await getPublishedReviewsAction({});
      if (Array.isArray(res.reviews) && res.reviews.length > 0) {
        setReviews(res.reviews);
      }
    } catch {
      // Keep initial seeded reviews on transient error
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      getPublishedReviewsAction({})
        .then((res) => {
          if (active && Array.isArray(res.reviews) && res.reviews.length > 0) {
            setReviews(res.reviews);
          }
        })
        .catch(() => undefined);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const openFoodFinder = useCallback(() => {
    setIsReviewsOpen(false);
    setFinderStep(1);
    setSelectedLifeStage(null);
    setSelectedFoodGoal(null);
    setAutoOpenedHandle(null);
    setIsFoodFinderOpen(true);
  }, []);

  const closeFoodFinder = useCallback(() => {
    setIsFoodFinderOpen(false);
  }, []);

  const openReviewsPanel = useCallback(
    (_productHandle?: string | "all", _productTitle?: string | null) => {
      setIsFoodFinderOpen(false);
      setIsReviewsOpen(false);
      if (typeof window !== "undefined") {
        const reviewsEl = document.getElementById("reviews");
        if (reviewsEl) {
          reviewsEl.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
      }
      router.push("/#reviews");
    },
    [router],
  );

  const closeReviewsPanel = useCallback(() => {
    setIsReviewsOpen(false);
  }, []);

  const openDistributorForm = useCallback(() => {
    setIsFoodFinderOpen(false);
    setIsReviewsOpen(false);
    if (typeof window !== "undefined") {
      const formEl = document.getElementById("formulario-distribuidor");
      if (formEl) {
        formEl.scrollIntoView({ behavior: "smooth", block: "start" });
        const firstInput = formEl.querySelector<HTMLInputElement>("input[name='name'], input");
        if (firstInput) {
          window.setTimeout(() => firstInput.focus({ preventScroll: true }), 420);
        }
        return;
      }
    }
    router.push("/distribuidores#formulario-distribuidor");
  }, [router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isFoodFinderOpen) closeFoodFinder();
        if (isReviewsOpen) closeReviewsPanel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFoodFinderOpen, isReviewsOpen, closeFoodFinder, closeReviewsPanel]);

  // Matched items in 2-step Dog Food Finder
  const matchedFinderProducts = useMemo(() => {
    if (!selectedLifeStage || !selectedFoodGoal) return [];
    return SAMBA_PET_FOOD_FINDER_CATALOG.filter((item) => {
      const stageMatch =
        selectedLifeStage === "ALL_STAGES"
          ? true
          : item.lifeStages.includes(selectedLifeStage);
      if (!stageMatch) return false;
      if (selectedFoodGoal === "DAILY_FOOD") {
        return item.category === "Alimento Seco";
      }
      if (selectedFoodGoal === "TREATS") {
        return item.handle === "galletas-de-higado-samba-pet";
      }
      return true;
    });
  }, [selectedLifeStage, selectedFoodGoal]);

  const handleSelectFoodGoal = (goal: DogFoodGoalId) => {
    setSelectedFoodGoal(goal);
    const stage = selectedLifeStage ?? "ALL_STAGES";
    const matches = SAMBA_PET_FOOD_FINDER_CATALOG.filter((item) => {
      const stageMatch =
        stage === "ALL_STAGES" ? true : item.lifeStages.includes(stage);
      if (!stageMatch) return false;
      if (goal === "DAILY_FOOD") return item.category === "Alimento Seco";
      if (goal === "TREATS") return item.handle === "galletas-de-higado-samba-pet";
      return true;
    });

    // "Si solo hay una referencia, abre directamente su ficha."
    if (matches.length === 1 && matches[0]) {
      const single = matches[0];
      setAutoOpenedHandle(single.handle);
      if (pathname !== `/products/${single.handle}`) {
        router.push(`/products/${single.handle}`);
      }
    } else {
      setAutoOpenedHandle(null);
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
      }, 900);
    }
  };

  const filteredReviews = useMemo(() => {
    if (reviewsFilterHandle === "all") return reviews;
    return reviews.filter((r) => r.productHandle === reviewsFilterHandle);
  }, [reviews, reviewsFilterHandle]);

  const averageRating = useMemo(() => {
    const list = filteredReviews.length > 0 ? filteredReviews : reviews;
    if (list.length === 0) return 5.0;
    const sum = list.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / list.length).toFixed(1));
  }, [filteredReviews, reviews]);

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
        text: `¡Gracias! Tu opinión verificada sobre ${created.productTitle} fue registrada.`,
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
          MODAL INTERACTIVO DE MÁXIMO 2 PASOS: «ENCUENTRA SU ALIMENTO»
         ===================================================================== */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Encuentra su alimento para tu perro en 2 pasos"
        aria-hidden={!isFoodFinderOpen}
        data-testid="food-finder-modal"
        className={cn(
          "fixed inset-0 z-[75] flex items-end justify-center sm:items-center sm:p-4 transition-opacity duration-300",
          isFoodFinderOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0",
        )}
      >
        <div
          onClick={closeFoodFinder}
          className="fixed inset-0 bg-[#192B46]/65 backdrop-blur-xs"
          aria-hidden
        />

        <div
          className={cn(
            "relative z-10 flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-[#192B46]/15 bg-[#FFF8F0] text-[#192B46] shadow-2xl transition-transform duration-300 sm:rounded-3xl",
            isFoodFinderOpen ? "translate-y-0 scale-100" : "translate-y-8 scale-95",
          )}
        >
          {/* Encabezado del Selector */}
          <div className="flex items-center justify-between gap-3 border-b border-[#192B46]/12 bg-[#192B46] px-5 py-4 text-white sm:px-7">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B94417] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                🐾 Selector Nutricional en 2 Pasos · Samba Pet
              </span>
              <h2 className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold sm:text-xl">
                Encuentra su alimento ideal («¿Cuál elijo para mi perro?»)
              </h2>
            </div>
            <button
              type="button"
              onClick={closeFoodFinder}
              aria-label="Cerrar selector Encuentra su alimento"
              className="grid size-9 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white hover:text-[#192B46]"
            >
              <CloseIcon size={16} />
            </button>
          </div>

          {/* Indicador de Progreso (Máximo 2 Pasos) */}
          <div className="flex items-center justify-between border-b border-[#192B46]/10 bg-white px-5 py-3 text-xs sm:px-7">
            <div className="flex items-center gap-2 sm:gap-4">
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
                <span className="grid size-4 place-items-center rounded-full bg-[#B94417] text-[10px] text-white">
                  1
                </span>
                <span>Paso 1: Etapa de vida</span>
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
                <span className="grid size-4 place-items-center rounded-full bg-[#B94417] text-[10px] text-white">
                  2
                </span>
                <span>Paso 2: Comida diaria o premios</span>
              </button>
            </div>

            {selectedLifeStage && (
              <button
                type="button"
                onClick={() => {
                  setFinderStep(1);
                  setSelectedLifeStage(null);
                  setSelectedFoodGoal(null);
                  setAutoOpenedHandle(null);
                }}
                className="text-[11px] font-semibold text-[#B94417] underline hover:text-[#192B46]"
              >
                Reiniciar
              </button>
            )}
          </div>

          {/* Cuerpo del Selector */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-7">
            {finderStep === 1 ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                    Paso 1 de 2 · Etapa de vida y mordida
                  </p>
                  <h3 className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-[#192B46] sm:text-xl">
                    ¿En qué etapa de vida está tu perro?
                  </h3>
                  <p className="mt-1 text-xs text-[#273447] sm:text-sm">
                    Elige su etapa y tamaño de mordida para filtrar las referencias reales del catálogo de Samba Pet.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    {
                      id: "PUPPY_SMALL" as DogLifeStageId,
                      badge: "3–12 meses o 1,5–10 kg",
                      title: "Cachorro o Raza Pequeña",
                      desc: "Micro-croqueta horneada de 9 mm y premios suaves fáciles de masticar.",
                    },
                    {
                      id: "ADULT_MEDIUM_LARGE" as DogLifeStageId,
                      badge: "1 a 7+ años · 11 a 45+ kg",
                      title: "Perro Adulto o Senior",
                      desc: "Croqueta horneada de 14 mm y galletas de hígado para mantenimiento y vitalidad.",
                    },
                    {
                      id: "ALL_STAGES" as DogLifeStageId,
                      badge: "Varias edades en casa",
                      title: "Todas las etapas",
                      desc: "Ver todas las opciones de comida diaria y premios horneados del catálogo.",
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
                          setFinderStep(2);
                        }}
                        className={cn(
                          "flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5",
                          active
                            ? "border-[#192B46] bg-[#192B46] text-white shadow-md"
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
                          <h4 className="mt-2.5 font-[family-name:var(--font-display)] text-base font-bold">
                            {opt.title}
                          </h4>
                          <p
                            className={cn(
                              "mt-1.5 text-xs leading-relaxed",
                              active ? "text-white/85" : "text-[#273447]",
                            )}
                          >
                            {opt.desc}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "mt-4 inline-flex items-center gap-1 text-xs font-bold",
                            active ? "text-[#E2A856]" : "text-[#B94417]",
                          )}
                        >
                          Continuar al Paso 2 →
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B94417]">
                    Paso 2 de 2 · Tipo de alimentación
                  </p>
                  <h3 className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-[#192B46] sm:text-xl">
                    ¿Buscas comida diaria principal o premios horneados?
                  </h3>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    {
                      id: "DAILY_FOOD" as DogFoodGoalId,
                      title: "Comida diaria (Alimento Seco)",
                      desc: "Nutrición completa horneada con proteína bovina real.",
                    },
                    {
                      id: "TREATS" as DogFoodGoalId,
                      title: "Premios (Snacks y Galletas)",
                      desc: "Galletas de hígado horneadas para entrenamiento y paseo.",
                    },
                    {
                      id: "BOTH" as DogFoodGoalId,
                      title: "Comida diaria + Premios",
                      desc: "Ver plan completo de nutrición diaria y premios.",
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
                          "rounded-2xl border p-3.5 text-left transition-all duration-200",
                          active
                            ? "border-[#192B46] bg-[#192B46] text-white shadow-sm"
                            : "border-[#192B46]/15 bg-white text-[#192B46] hover:border-[#B94417]",
                        )}
                      >
                        <p className="text-sm font-bold">{goal.title}</p>
                        <p
                          className={cn(
                            "mt-1 text-xs",
                            active ? "text-white/80" : "text-[#273447]",
                          )}
                        >
                          {goal.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Resultados del Selector con Peso del Empaque, Precio por Kilo y Botón de Compra */}
                {selectedFoodGoal && (
                  <div
                    data-testid="food-finder-results"
                    className="space-y-4 border-t border-[#192B46]/12 pt-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-extrabold uppercase tracking-wider text-[#B94417]">
                          {matchedFinderProducts.length === 1
                            ? "✓ 1 Referencia Exacta Encontrada · Ficha Abierta Automáticamente"
                            : `✓ ${matchedFinderProducts.length} Alimentos Disponibles para tu Perro`}
                        </span>
                        {autoOpenedHandle && (
                          <p className="mt-0.5 text-xs text-[#273447]">
                            Como solo hay una referencia para esta combinación, abrimos directamente su ficha y te mostramos aquí su peso, precio por kilo y compra rápida:
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-4">
                      {matchedFinderProducts.map((item) => {
                        const activeVarId =
                          selectedVariantByProduct[item.id] ?? item.variants[0]!.id;
                        const activeVar =
                          item.variants.find((v) => v.id === activeVarId) ??
                          item.variants[0]!;
                        const isAdding = addingVariantId === activeVar.id;
                        const isAdded = addedVariantId === activeVar.id;

                        return (
                          <div
                            key={item.id}
                            data-testid={`finder-result-card-${item.handle}`}
                            className="rounded-2xl border border-[#192B46]/15 bg-white p-4 shadow-xs transition-all sm:p-5"
                          >
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                              <div className="relative aspect-square w-24 shrink-0 overflow-hidden rounded-xl border border-[#192B46]/10 bg-[#FFF8F0] sm:w-28">
                                <Image
                                  src={item.imageUrl}
                                  alt={item.title}
                                  fill
                                  sizes="112px"
                                  className="object-cover"
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-3">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-full bg-[#192B46] px-2.5 py-0.5 text-[10px] font-bold text-white">
                                      {item.category}
                                    </span>
                                    <span className="font-mono text-[11px] font-bold text-[#273447]">
                                      SKU: {activeVar.sku}
                                    </span>
                                  </div>
                                  <h4 className="mt-1.5 font-[family-name:var(--font-display)] text-base font-bold text-[#192B46] sm:text-lg">
                                    {item.title}
                                  </h4>
                                  <p className="mt-0.5 text-xs text-[#273447]">
                                    {item.kibbleOrShapeNote}
                                  </p>
                                </div>

                                {/* Selector de presentación / peso del empaque */}
                                {item.variants.length > 1 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {item.variants.map((v) => {
                                      const isSelected = v.id === activeVar.id;
                                      return (
                                        <button
                                          key={v.id}
                                          type="button"
                                          onClick={() =>
                                            setSelectedVariantByProduct((prev) => ({
                                              ...prev,
                                              [item.id]: v.id,
                                            }))
                                          }
                                          className={cn(
                                            "rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors",
                                            isSelected
                                              ? "border-[#192B46] bg-[#192B46] text-white"
                                              : "border-[#192B46]/20 bg-[#FFF8F0] text-[#192B46] hover:border-[#B94417]",
                                          )}
                                        >
                                          {v.shortLabel}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Indicadores obligatorios: Peso del empaque + Precio del empaque + Precio por kilo */}
                                <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#192B46]/10 bg-[#FFF8F0] p-3 text-xs">
                                  <div>
                                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#273447]">
                                      Peso del empaque
                                    </span>
                                    <strong
                                      data-testid={`finder-weight-${item.handle}`}
                                      className="font-mono text-xs font-extrabold text-[#192B46] sm:text-sm"
                                    >
                                      {activeVar.weightLabel}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#273447]">
                                      Precio por kilo
                                    </span>
                                    <strong
                                      data-testid={`finder-price-per-kilo-${item.handle}`}
                                      className="font-mono text-xs font-extrabold text-[#B94417] sm:text-sm"
                                    >
                                      ${activeVar.pricePerKiloCop.toLocaleString("es-CO")} COP/kg
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#273447]">
                                      Precio empaque
                                    </span>
                                    <strong className="font-mono text-xs font-extrabold text-[#192B46] sm:text-sm">
                                      ${activeVar.priceCop.toLocaleString("es-CO")} COP
                                    </strong>
                                  </div>
                                </div>

                                {/* Botón de compra + Enlace a ficha */}
                                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                  <button
                                    type="button"
                                    data-testid={`finder-buy-btn-${item.handle}`}
                                    disabled={Boolean(addingVariantId)}
                                    onClick={() => void handleFinderAddToCart(activeVar.id)}
                                    className="btn btn-primary min-h-10 flex-1 px-4 text-xs"
                                  >
                                    {isAdded ? (
                                      <>
                                        <CheckIcon size={14} />
                                        <span>¡Agregado al carrito!</span>
                                      </>
                                    ) : isAdding ? (
                                      "Agregando…"
                                    ) : (
                                      `Comprar · $${activeVar.priceCop.toLocaleString("es-CO")} COP`
                                    )}
                                  </button>

                                  <Link
                                    href={`/products/${item.handle}`}
                                    onClick={closeFoodFinder}
                                    className="btn btn-secondary min-h-10 px-4 text-xs"
                                  >
                                    {autoOpenedHandle === item.handle
                                      ? "Ver ficha abierta →"
                                      : "Abrir ficha →"}
                                  </Link>
                                </div>
                              </div>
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
    </SambaPetExperienceContext.Provider>
  );
}
