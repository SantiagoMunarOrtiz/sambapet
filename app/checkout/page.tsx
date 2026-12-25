"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  calculateCheckoutPreviewAction,
  saveCheckoutCartSessionAction,
  submitCheckoutOrderAction,
} from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { CheckIcon, VerifiedBadgeIcon } from "@/components/ui/Icons";
import {
  COLOMBIAN_DEPARTMENTS_CATALOG,
  quoteColombianShipping,
} from "@/lib/commerce/carriers";
import type { CodPaymentMode } from "@/lib/commerce/types";
import {
  calculateSambaPetBonusPrice,
  formatCop,
  getSambaPetPromoCycleState,
  SAMBA_PET_CAMPAIGN_CODES,
} from "@/lib/utils";
import { site } from "@/lib/utils/site";

const CHECKOUT_DRAFT_STORAGE_KEY = "sambapet_checkout_prefs_v2";
const LEGACY_PII_DRAFT_KEY = "sambapet_checkout_draft_v1";
const CUSTOM_CITY_OPTION = "__CUSTOM_MUNICIPALITY__";

/**
 * Non-PII preferences stored in browser sessionStorage.
 * Strictly excludes documentNumber, phone, addressLine1, email, names, and neighborhood.
 */
type NonPiiCheckoutPreferences = {
  department: string;
  citySelect: string;
  paymentChoice: "ONLINE_WOMPI" | "ONLINE_MP" | "COD_SHIPPING_PREPAID";
  codAdvanceGateway: "WOMPI" | "MERCADO_PAGO";
};

export default function CheckoutPage() {
  const { cart } = useCart();
  const [isPending, startTransition] = useTransition();
  const submittingLockRef = useRef(false);

  // Customer PII lives exclusively in volatile React memory (NEVER persisted to web storage)
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [documentType, setDocumentType] = useState<"CC" | "NIT" | "CE" | "Pasaporte">("CC");
  const [documentNumber, setDocumentNumber] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [notes, setNotes] = useState("");

  // 32 Colombian Departments + Bogotá D.C. + Custom Municipality option
  const [department, setDepartment] = useState<string>("Bogotá D.C.");
  const [citySelect, setCitySelect] = useState<string>("Bogotá D.C.");
  const [customCityInput, setCustomCityInput] = useState<string>("");

  const effectiveCity =
    citySelect === CUSTOM_CITY_OPTION
      ? customCityInput.trim() || (COLOMBIAN_DEPARTMENTS_CATALOG[department]?.[0] ?? "Bogotá D.C.")
      : citySelect;

  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  const [discountInput, setDiscountInput] = useState("");
  const [appliedDiscountCode, setAppliedDiscountCode] = useState("");
  const [serverCustomDiscountCop, setServerCustomDiscountCop] = useState<number | null>(null);
  const [serverDiscountTitle, setServerDiscountTitle] = useState<string | null>(null);
  const [serverDiscountError, setServerDiscountError] = useState<string | null>(null);

  const [selectedCarrier] = useState<
    "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO"
  >("COORDINADORA");

  const [paymentChoice, setPaymentChoice] = useState<
    "ONLINE_WOMPI" | "ONLINE_MP" | "COD_SHIPPING_PREPAID"
  >("ONLINE_WOMPI");
  // Default gateway for Contra Entrega with prepaid shipping is strictly WOMPI Bancolombia
  const [codAdvanceGateway, setCodAdvanceGateway] = useState<"WOMPI" | "MERCADO_PAGO">(
    "WOMPI",
  );
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [cartridgeReplenishmentReminderDays, setCartridgeReplenishmentReminderDays] =
    useState<90 | 180 | 365 | null>(90);
  const idempotencyNonceRef = useRef<string>("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  type CompletedCheckoutOrderView = {
    orderNumber: string;
    totalCop: number;
    shippingCostCop: number;
    amountDueNowCop: number;
    remainingBalanceOnDeliveryCop: number;
    codPaymentMode: CodPaymentMode;
    paymentStatus: string;
    paymentProvider?: string;
    reservationExpiresAt?: string | null;
    trackingPath: string;
    gatewayUrl?: string | null;
  };

  const [completedOrder, setCompletedOrder] = useState<CompletedCheckoutOrderView | null>(
    null,
  );

  // Purge any legacy PII draft and load strictly non-PII delivery/payment preferences + active Samba Pet coupon
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      try {
        window.sessionStorage.removeItem(LEGACY_PII_DRAFT_KEY);
        window.localStorage.removeItem(LEGACY_PII_DRAFT_KEY);

        const rawPrefs = window.sessionStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
        if (rawPrefs) {
          const prefs = JSON.parse(rawPrefs) as Partial<NonPiiCheckoutPreferences>;
          if (prefs.department && COLOMBIAN_DEPARTMENTS_CATALOG[prefs.department]) {
            setDepartment(prefs.department);
            const deptCities = COLOMBIAN_DEPARTMENTS_CATALOG[prefs.department] ?? [];
            if (
              prefs.citySelect &&
              (prefs.citySelect === CUSTOM_CITY_OPTION ||
                deptCities.includes(prefs.citySelect))
            ) {
              setCitySelect(prefs.citySelect);
            } else if (deptCities[0]) {
              setCitySelect(deptCities[0]);
            }
          }
          if (
            prefs.paymentChoice === "ONLINE_WOMPI" ||
            prefs.paymentChoice === "ONLINE_MP" ||
            prefs.paymentChoice === "COD_SHIPPING_PREPAID"
          ) {
            setPaymentChoice(prefs.paymentChoice);
          }
          if (
            prefs.codAdvanceGateway === "WOMPI" ||
            prefs.codAdvanceGateway === "MERCADO_PAGO"
          ) {
            setCodAdvanceGateway(prefs.codAdvanceGateway);
          }
        }

        const cycle = getSambaPetPromoCycleState(Date.now());
        const savedCoupon = window.sessionStorage
          .getItem("sambapet_active_coupon_v1")
          ?.trim()
          .toUpperCase();
        const initialCoupon =
          savedCoupon || (cycle.isActive ? cycle.campaign.code : "");
        if (initialCoupon) {
          setAppliedDiscountCode(initialCoupon);
          setDiscountInput(initialCoupon);
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Persist strictly non-PII preferences
  useEffect(() => {
    try {
      const prefs: NonPiiCheckoutPreferences = {
        department,
        citySelect,
        paymentChoice,
        codAdvanceGateway,
      };
      window.sessionStorage.setItem(CHECKOUT_DRAFT_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }, [department, citySelect, paymentChoice, codAdvanceGateway]);

  const subtotalCop = Number(cart.cost.subtotalAmount.amount) || 0;
  const isWholesaleOrder =
    documentType === "NIT" || Boolean(companyName.trim().length > 0);
  const estimatedWeightGrams = Math.max(500, cart.totalQuantity * 480);
  const normalizedDepartment =
    department === "Bogotá D.C." ? "Cundinamarca" : department;

  // Synchronous deterministic shipping calculation BEFORE rendering totals so selector, summary & button match at 0 ms!
  const deterministicQuotes = useMemo(
    () =>
      quoteColombianShipping({
        originCity: "Bogotá D.C.",
        destinationCity: effectiveCity,
        destinationDepartment: normalizedDepartment,
        weightGrams: estimatedWeightGrams,
        declaredValueCop: subtotalCop,
      }),
    [effectiveCity, normalizedDepartment, estimatedWeightGrams, subtotalCop],
  );

  const selectedQuote =
    deterministicQuotes.find((q) => q.carrierCode === selectedCarrier) ??
    deterministicQuotes[0];
  const carrierQuotedShippingCop = Math.max(
    9800,
    selectedQuote?.shippingCostCop ?? 12500,
  );

  // Synchronous deterministic -5% rotating campaign evaluation (with graceful wholesale/box ignore!)
  const synchronousCampaignEval = useMemo(() => {
    const code = appliedDiscountCode.trim().toUpperCase();
    if (!code) {
      return { isRotatingCampaign: false, discountCop: 0, title: null };
    }
    if (!SAMBA_PET_CAMPAIGN_CODES.has(code)) {
      return { isRotatingCampaign: false, discountCop: 0, title: null };
    }
    const cycle = getSambaPetPromoCycleState();
    if (!cycle.isActive || isWholesaleOrder) {
      return { isRotatingCampaign: true, discountCop: 0, title: null };
    }
    let totalDisc = 0;
    let matchedTitle: string | null = null;
    for (const line of cart.lines) {
      const unitBase = Number(line.merchandise.price.amount) || 0;
      const lineBonus = calculateSambaPetBonusPrice({
        basePriceCop: unitBase,
        sku: line.merchandise.sku,
        variantTitle: line.merchandise.title,
        unitsPerPack: line.merchandise.unitsPerPack,
        isWholesaleCustomer: isWholesaleOrder,
        couponCode: code,
      });
      if (lineBonus.eligible) {
        totalDisc += lineBonus.discountAmountCop * line.quantity;
        matchedTitle = lineBonus.campaignTitle;
      }
    }
    return {
      isRotatingCampaign: true,
      discountCop: totalDisc,
      title: totalDisc > 0 ? matchedTitle : null,
    };
  }, [appliedDiscountCode, isWholesaleOrder, cart.lines]);

  // Server validation for non-campaign custom admin discount codes (e.g. MAYORISTA15, SAMBAPET10)
  useEffect(() => {
    const cleanCode = appliedDiscountCode.trim().toUpperCase();
    if (!cleanCode || SAMBA_PET_CAMPAIGN_CODES.has(cleanCode)) {
      return;
    }

    let active = true;
    calculateCheckoutPreviewAction({
      destinationCity: effectiveCity,
      destinationDepartment: normalizedDepartment,
      discountCode: cleanCode,
      subtotalCop,
      totalQuantity: cart.totalQuantity,
      weightGrams: estimatedWeightGrams,
      isWholesale: isWholesaleOrder,
      items: cart.lines.map((l) => ({
        variantId: l.merchandise.id,
        quantity: l.quantity,
        lineTotal: Number(l.cost.totalAmount.amount) || 0,
      })),
    })
      .then((res) => {
        if (!active) return;
        setServerCustomDiscountCop(res.discountAmountCop);
        setServerDiscountTitle(res.discountTitle);
        // Gracefully ignore session coupon on wholesale/excluded orders without scary red errors
        setServerDiscountError(
          isWholesaleOrder && res.discountAmountCop === 0 ? null : res.discountError,
        );
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [
    appliedDiscountCode,
    effectiveCity,
    normalizedDepartment,
    subtotalCop,
    cart.totalQuantity,
    estimatedWeightGrams,
    isWholesaleOrder,
    cart.lines,
  ]);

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
    }, 650);
    return () => window.clearTimeout(timer);
  }, [email, firstName, lastName, phone, marketingConsent, cart.lines]);

  const hasCustomDiscountCode =
    appliedDiscountCode.trim().length > 0 && !synchronousCampaignEval.isRotatingCampaign;
  const discountAmountCop = synchronousCampaignEval.isRotatingCampaign
    ? synchronousCampaignEval.discountCop
    : hasCustomDiscountCode
      ? (serverCustomDiscountCop ?? 0)
      : 0;
  const discountTitle = synchronousCampaignEval.isRotatingCampaign
    ? synchronousCampaignEval.title
    : hasCustomDiscountCode
      ? serverDiscountTitle
      : null;
  const discountError = synchronousCampaignEval.isRotatingCampaign
    ? null
    : hasCustomDiscountCode
      ? serverDiscountError
      : null;

  const isFullPrepaidOnline =
    paymentChoice === "ONLINE_WOMPI" || paymentChoice === "ONLINE_MP";
  const isCodShippingPrepaid = paymentChoice === "COD_SHIPPING_PREPAID";

  const netMerchandise = Math.max(0, subtotalCop - discountAmountCop);
  const customerShippingChargeCop = isFullPrepaidOnline ? 0 : carrierQuotedShippingCop;
  const totalCop = netMerchandise + customerShippingChargeCop;
  const includedIvaCop = Math.round(netMerchandise - netMerchandise / 1.19);

  const amountDueNowCop = isFullPrepaidOnline ? totalCop : customerShippingChargeCop;
  const remainingBalanceOnDeliveryCop = isFullPrepaidOnline ? 0 : netMerchandise;

  const validateFields = (): boolean => {
    const errs: Record<string, string> = {};
    if (firstName.trim().length < 2) {
      errs.firstName = "Ingresa tu nombre.";
    }
    if (lastName.trim().length < 2) {
      errs.lastName = "Ingresa tus apellidos.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = "Ingresa un correo electrónico válido.";
    }
    const cleanPhoneDigits = phone.replace(/\D+/g, "");
    const localPhone = cleanPhoneDigits.startsWith("57")
      ? cleanPhoneDigits.slice(2)
      : cleanPhoneDigits;
    if (localPhone.length < 10) {
      errs.phone = "Ingresa un número de celular colombiano válido de 10 dígitos.";
    }
    if (documentNumber.trim().replace(/\D+/g, "").length < 5) {
      errs.documentNumber = "Ingresa un número de documento o NIT válido.";
    }
    if (citySelect === CUSTOM_CITY_OPTION && customCityInput.trim().length < 2) {
      errs.customCity = "Escribe el nombre de tu municipio en Colombia.";
    }
    if (addressLine1.trim().length < 7) {
      errs.addressLine1 =
        "Ingresa tu dirección completa (Calle/Carrera, número y apto/casa).";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingLockRef.current || isPending) return;
    setFormError(null);

    if (!validateFields()) {
      setFormError(
        "Revisa los campos resaltados en rojo en el bloque 1. Entrega para continuar.",
      );
      return;
    }

    const resolvedProvider: "WOMPI" | "MERCADO_PAGO" =
      paymentChoice === "ONLINE_WOMPI"
        ? "WOMPI"
        : paymentChoice === "ONLINE_MP"
          ? "MERCADO_PAGO"
          : codAdvanceGateway;

    const resolvedCodMode: CodPaymentMode = isFullPrepaidOnline
      ? "FULL_PREPAID"
      : "COD_SHIPPING_PREPAID";

    const resolvedMethodLabel =
      paymentChoice === "ONLINE_WOMPI"
        ? "Pago 100% Online Wompi Bancolombia · Samba Pet (Envío Gratis)"
        : paymentChoice === "ONLINE_MP"
          ? "Pago 100% Online Mercado Pago · Samba Pet (Envío Gratis)"
          : `Contra Entrega Coordinadora · Anticipo de Flete (${codAdvanceGateway === "WOMPI" ? "Wompi Bancolombia" : "Mercado Pago"}) y Productos al Recibir`;

    if (!idempotencyNonceRef.current) {
      idempotencyNonceRef.current = `chk-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;
    }
    const cartFingerprint = cart.lines
      .map((l) => `${l.merchandise.id}:${l.quantity}`)
      .sort()
      .join("|");
    const checkoutIdempotencyKey = `${idempotencyNonceRef.current}:${email
      .trim()
      .toLowerCase()}:${paymentChoice}:${resolvedProvider}:STD:${cartFingerprint}`;

    submittingLockRef.current = true;
    startTransition(async () => {
      try {
        const result = await submitCheckoutOrderAction({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim().startsWith("+57")
            ? phone.trim()
            : `+57 ${phone.trim()}`,
          documentType,
          documentNumber: documentNumber.trim(),
          companyName: companyName.trim() || undefined,
          addressLine1: addressLine1.trim(),
          neighborhood: neighborhood.trim() || undefined,
          city: effectiveCity,
          department: normalizedDepartment,
          notes: notes.trim() || undefined,
          items: cart.lines.map((l) => ({
            variantId: l.merchandise.id,
            quantity: l.quantity,
          })),
          discountCode:
            discountAmountCop > 0 && appliedDiscountCode
              ? appliedDiscountCode
              : undefined,
          carrierCode: isFullPrepaidOnline ? selectedCarrier : "COORDINADORA",
          shippingCostCop: customerShippingChargeCop,
          paymentProvider: resolvedProvider,
          codPaymentMode: resolvedCodMode,
          paymentMethodLabel: resolvedMethodLabel,
          checkoutIdempotencyKey,
          cartridgeReplenishmentReminderDays,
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
            : "No fue posible procesar tu pedido. Verifica tus datos e intenta nuevamente.",
        );
      } finally {
        submittingLockRef.current = false;
      }
    });
  };

  if (completedOrder) {
    return (
      <div className="bg-[#FFF8F0] pb-24 pt-[calc(var(--header-h)+2.5rem)] text-[#192B46]">
        <div className="container-x max-w-3xl">
          <div className="rounded-3xl border border-[#192B46]/15 bg-white p-6 shadow-lg sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#192B46] px-3.5 py-1.5 text-xs font-bold text-white">
                <CheckIcon size={15} />
                <span>
                  {completedOrder.paymentStatus === "paid"
                    ? "Pago 100% Confirmado · Envío Gratis"
                    : completedOrder.paymentStatus === "partially_paid"
                      ? "Flete Prepagado Confirmado · Saldo Contra Entrega"
                      : "Pedido Registrado · En Confirmación"}
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-[#273447]">
                {site.legalName} · NIT {site.nit}
              </span>
            </div>

            <h1 className="display-m mt-5 text-[#192B46]">
              ¡Gracias por tu compra en Samba Pet{firstName ? `, ${firstName}` : ""}!
            </h1>
            <p className="mt-2 text-sm text-[#273447] sm:text-base">
              Tu pedido para tu perro quedó registrado con el número{" "}
              <strong className="font-mono text-[#192B46]">
                {completedOrder.orderNumber}
              </strong>
              .
            </p>

            <div className="mt-6 rounded-2xl border border-line bg-[#FFF8F0] p-5 text-xs sm:text-sm">
              <div className="flex justify-between py-1 text-[#273447]">
                <span>Flete / Envío a {effectiveCity}</span>
                <span className="font-semibold text-[#192B46]">
                  {completedOrder.shippingCostCop === 0
                    ? "Envío gratis ($0 COP)"
                    : formatCop(completedOrder.shippingCostCop)}
                </span>
              </div>
              <div className="flex justify-between py-1 text-[#273447]">
                <span>Total del pedido</span>
                <span className="font-bold text-[#192B46]">
                  {formatCop(completedOrder.totalCop)}
                </span>
              </div>
              <div className="mt-2 flex justify-between border-t border-line pt-2.5 font-bold text-[#192B46]">
                <span>Pagas hoy</span>
                <span className="font-mono text-base text-[#B94417]">
                  {formatCop(completedOrder.amountDueNowCop)}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between font-semibold text-[#192B46]">
                <span>Pagas al recibir</span>
                <span className="font-mono text-base">
                  {formatCop(completedOrder.remainingBalanceOnDeliveryCop)}
                </span>
              </div>
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href={completedOrder.trackingPath} className="btn btn-primary">
                Rastrear mi Pedido ({completedOrder.orderNumber})
              </Link>
              <Link href="/products" className="btn btn-secondary">
                Ver productos para perros
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <div className="bg-[#FFF8F0] pb-24 pt-[calc(var(--header-h)+3rem)] text-[#192B46]">
        <div className="container-x max-w-xl text-center">
          <div className="rounded-3xl border border-line bg-white p-8 shadow-xs sm:p-10">
            <div className="mx-auto grid size-16 place-items-center overflow-hidden rounded-full border border-line bg-[#FFF8F0] p-1.5">
              <Image
                src={site.logo}
                alt="Logo Samba Pet"
                width={56}
                height={56}
                className="h-full w-full object-contain"
              />
            </div>
            <h1 className="display-m mt-4 text-[#192B46]">Tu carrito está vacío</h1>
            <p className="mt-3 text-sm text-[#273447]">
              Explora nuestros snacks 100 % naturales libres de carnaza, galletas de hígado horneadas y alimento seco balanceado.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/products" className="btn btn-primary">
                Ver productos para perros
              </Link>
              <Link href="/rastrear" className="btn btn-secondary">
                Rastrear un Pedido
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const departmentCities = COLOMBIAN_DEPARTMENTS_CATALOG[department] ?? ["Bogotá D.C."];

  return (
    <div className="bg-[#FFF8F0] pb-32 pt-[calc(var(--header-h)+1.25rem)] text-[#192B46] sm:pb-28 sm:pt-[calc(var(--header-h)+2rem)]">
      <div className="container-x max-w-6xl">
        {/* Cabecera Compacta SAMBA PET S.A.S. */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 sm:mb-6">
          <div className="flex items-center gap-3">
            <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-1 shadow-2xs ring-1 ring-[#192B46]/15">
              <Image
                src={site.logo}
                alt="Logo oficial Samba Pet"
                width={40}
                height={40}
                className="h-full w-full object-contain"
              />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#B94417]">
                Checkout Seguro en 2 Pasos · {site.legalName} (NIT {site.nit})
              </p>
              <h1 className="text-xl font-bold text-[#192B46] sm:text-2xl">
                Finalizar Compra en Samba Pet
              </h1>
            </div>
          </div>
          <Link
            href="/cart"
            className="text-xs font-semibold text-[#B94417] underline hover:text-[#192B46]"
          >
            Editar carrito ({cart.totalQuantity})
          </Link>
        </div>

        {/* Resumen Desplegable Móvil (< 1024px) */}
        <div className="mb-5 rounded-2xl border border-[#192B46]/15 bg-white shadow-xs lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSummaryOpen((v) => !v)}
            aria-expanded={mobileSummaryOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
          >
            <div className="flex items-center gap-2">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#FFF8F0] text-xs font-bold text-[#B94417]">
                {cart.totalQuantity}
              </span>
              <span className="text-xs font-bold text-[#192B46]">
                {mobileSummaryOpen ? "Ocultar resumen del pedido" : "Ver resumen, flete y bono"}
              </span>
            </div>
            <div className="text-right">
              <span className="block font-mono text-sm font-bold text-[#192B46]">
                {formatCop(totalCop)}
              </span>
              <span className="block text-[10px] font-semibold text-[#B94417]">
                {isFullPrepaidOnline
                  ? "Envío gratis ($0 COP)"
                  : `Flete COD: ${formatCop(customerShippingChargeCop)}`}
              </span>
            </div>
          </button>

          {mobileSummaryOpen && (
            <div className="border-t border-line px-4 pb-4 pt-3 text-xs">
              <div className="space-y-1.5">
                <div className="flex justify-between text-[#273447]">
                  <span>Subtotal ({cart.totalQuantity})</span>
                  <span className="font-mono">{formatCop(subtotalCop)}</span>
                </div>
                {discountAmountCop > 0 && (
                  <div className="flex justify-between font-bold text-[#B94417]">
                    <span>Bono ({appliedDiscountCode})</span>
                    <span className="font-mono">-{formatCop(discountAmountCop)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#273447]">
                  <span>Flete a {effectiveCity}</span>
                  <span className="font-semibold text-[#192B46]">
                    {customerShippingChargeCop === 0
                      ? "Gratis ($0 COP)"
                      : formatCop(customerShippingChargeCop)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 font-bold text-[#192B46]">
                  <span>Pagas hoy</span>
                  <span className="font-mono text-[#B94417]">
                    {formatCop(amountDueNowCop)}
                  </span>
                </div>
                {remainingBalanceOnDeliveryCop > 0 && (
                  <div className="flex justify-between font-semibold text-[#192B46]">
                    <span>Pagas al recibir</span>
                    <span className="font-mono">
                      {formatCop(remainingBalanceOnDeliveryCop)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="grid items-start gap-7 lg:grid-cols-12 lg:gap-10"
        >
          {/* Columna Principal: Estructurada en 2 Bloques Breves ("1. Entrega" y "2. Pago") */}
          <div className="space-y-6 lg:col-span-7">
            {/* ==============================================================
                BLOQUE 1: ENTREGA (32 Departamentos + Municipio Personalizado + Contacto)
               ============================================================== */}
            <section
              data-testid="checkout-block-1-entrega"
              className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#192B46] sm:text-lg">
                  1. Entrega
                </h2>
                <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#B94417]">
                  Cobertura Nacional · 32 Departamentos
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#273447]">
                Datos del destinatario y municipio de entrega en Colombia (tus datos personales no se guardan en el navegador).
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="co-firstName"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Nombre *
                  </label>
                  <input
                    id="co-firstName"
                    type="text"
                    required
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      clearFieldError("firstName");
                    }}
                    placeholder="Ej. Carolina"
                    className={`mt-1.5 h-11 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none sm:text-sm ${
                      fieldErrors.firstName
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-[#FFF8F0] focus:border-[#B94417] focus:bg-white"
                    }`}
                  />
                  {fieldErrors.firstName && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.firstName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="co-lastName"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Apellidos *
                  </label>
                  <input
                    id="co-lastName"
                    type="text"
                    required
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      clearFieldError("lastName");
                    }}
                    placeholder="Ej. Gómez Restrepo"
                    className={`mt-1.5 h-11 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none sm:text-sm ${
                      fieldErrors.lastName
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-[#FFF8F0] focus:border-[#B94417] focus:bg-white"
                    }`}
                  />
                  {fieldErrors.lastName && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.lastName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="co-phone"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Celular / WhatsApp en Colombia *
                  </label>
                  <input
                    id="co-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      clearFieldError("phone");
                    }}
                    placeholder="310 123 4567"
                    className={`mt-1.5 h-11 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none sm:text-sm ${
                      fieldErrors.phone
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-[#FFF8F0] focus:border-[#B94417] focus:bg-white"
                    }`}
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="co-email"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Correo electrónico *
                  </label>
                  <input
                    id="co-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError("email");
                    }}
                    placeholder="tucorreo@ejemplo.com"
                    className={`mt-1.5 h-11 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none sm:text-sm ${
                      fieldErrors.email
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-[#FFF8F0] focus:border-[#B94417] focus:bg-white"
                    }`}
                  />
                  {fieldErrors.email && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="co-docType"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Tipo de documento *
                  </label>
                  <select
                    id="co-docType"
                    value={documentType}
                    onChange={(e) =>
                      setDocumentType(
                        e.target.value as "CC" | "NIT" | "CE" | "Pasaporte",
                      )
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none sm:text-sm"
                  >
                    <option value="CC">Cédula de Ciudadanía (CC)</option>
                    <option value="NIT">NIT Empresarial / Veterinaria</option>
                    <option value="CE">Cédula de Extranjería (CE)</option>
                    <option value="Pasaporte">Pasaporte</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="co-docNumber"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Número de documento / NIT *
                  </label>
                  <input
                    id="co-docNumber"
                    type="text"
                    inputMode="numeric"
                    required
                    value={documentNumber}
                    onChange={(e) => {
                      setDocumentNumber(e.target.value);
                      clearFieldError("documentNumber");
                    }}
                    placeholder="Ej. 1020765432"
                    className={`mt-1.5 h-11 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none sm:text-sm ${
                      fieldErrors.documentNumber
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-[#FFF8F0] focus:border-[#B94417] focus:bg-white"
                    }`}
                  />
                  {fieldErrors.documentNumber && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.documentNumber}
                    </p>
                  )}
                </div>

                {documentType === "NIT" && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="co-company"
                      className="block text-xs font-semibold text-[#192B46]"
                    >
                      Razón social del comercio o veterinaria
                    </label>
                    <input
                      id="co-company"
                      type="text"
                      autoComplete="organization"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Ej. Clínica Veterinaria & Pet Shop S.A.S."
                      className="mt-1.5 h-11 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none sm:text-sm"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="co-department"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Departamento (32 Departamentos + Bogotá D.C.) *
                  </label>
                  <select
                    id="co-department"
                    value={department}
                    onChange={(e) => {
                      const dep = e.target.value;
                      setDepartment(dep);
                      const firstCity =
                        COLOMBIAN_DEPARTMENTS_CATALOG[dep]?.[0] ?? "Bogotá D.C.";
                      setCitySelect(firstCity);
                      setCustomCityInput("");
                    }}
                    className="mt-1.5 h-11 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none sm:text-sm"
                  >
                    {Object.keys(COLOMBIAN_DEPARTMENTS_CATALOG).map((dep) => (
                      <option key={dep} value={dep}>
                        {dep}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="co-city"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Municipio / Ciudad *
                  </label>
                  <select
                    id="co-city"
                    value={citySelect}
                    onChange={(e) => {
                      setCitySelect(e.target.value);
                      clearFieldError("customCity");
                    }}
                    className="mt-1.5 h-11 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none sm:text-sm"
                  >
                    {departmentCities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value={CUSTOM_CITY_OPTION}>
                      Otro municipio (escribir manualmente)…
                    </option>
                  </select>
                </div>

                {citySelect === CUSTOM_CITY_OPTION && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="co-custom-city"
                      className="block text-xs font-semibold text-[#B94417]"
                    >
                      Escribe tu municipio en {department} *
                    </label>
                    <input
                      id="co-custom-city"
                      type="text"
                      required
                      value={customCityInput}
                      onChange={(e) => {
                        setCustomCityInput(e.target.value);
                        clearFieldError("customCity");
                      }}
                      placeholder={`Ej. Municipio o corregimiento en ${department}`}
                      className={`mt-1.5 h-11 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none sm:text-sm ${
                        fieldErrors.customCity
                          ? "border-red-500 bg-red-50/40"
                          : "border-[#B94417]/40 bg-[#FFF8F0] focus:border-[#B94417] focus:bg-white"
                      }`}
                    />
                    {fieldErrors.customCity && (
                      <p className="mt-1 text-xs font-medium text-red-600">
                        {fieldErrors.customCity}
                      </p>
                    )}
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label
                    htmlFor="co-address"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Dirección exacta (Calle/Carrera, Número, Apto/Casa/Conjunto) *
                  </label>
                  <input
                    id="co-address"
                    type="text"
                    required
                    autoComplete="street-address"
                    value={addressLine1}
                    onChange={(e) => {
                      setAddressLine1(e.target.value);
                      clearFieldError("addressLine1");
                    }}
                    placeholder="Ej. Carrera 15 # 93-40 Apto 502"
                    className={`mt-1.5 h-11 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none sm:text-sm ${
                      fieldErrors.addressLine1
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-[#FFF8F0] focus:border-[#B94417] focus:bg-white"
                    }`}
                  />
                  {fieldErrors.addressLine1 && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      {fieldErrors.addressLine1}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="co-neighborhood"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Barrio / Sector
                  </label>
                  <input
                    id="co-neighborhood"
                    type="text"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="Ej. Chicó / El Poblado"
                    className="mt-1.5 h-11 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none sm:text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="co-notes"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Referencia de entrega (opcional)
                  </label>
                  <input
                    id="co-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Dejar en portería"
                    className="mt-1.5 h-11 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              {/* Cotización Determinística Síncrona para el Municipio Seleccionado */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#192B46]/15 bg-[#FFF8F0] px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-bold text-[#192B46]">
                    {isFullPrepaidOnline
                      ? `✓ Envío Gratis a ${effectiveCity} (${department})`
                      : `🚚 Coordinadora Contra Entrega a ${effectiveCity} (${department})`}
                  </p>
                  <p className="text-[11px] text-[#273447]">
                    Entrega estimada {selectedQuote?.estimatedDaysMin ?? 1}–
                    {selectedQuote?.estimatedDaysMax ?? 3} días hábiles · Tarifa transportadora:{" "}
                    {formatCop(carrierQuotedShippingCop)}
                  </p>
                </div>
                <span className="rounded-full bg-[#192B46] px-2.5 py-1 font-mono text-xs font-bold text-white">
                  {isFullPrepaidOnline
                    ? "$0 COP"
                    : formatCop(customerShippingChargeCop)}
                </span>
              </div>
            </section>

            {/* ==============================================================
                BLOQUE 2: PAGO (Wompi Online, Mercado Pago Online y Contra Entrega con Wompi Predeterminado)
               ============================================================== */}
            <section
              data-testid="checkout-block-2-pago"
              className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#192B46] sm:text-lg">
                  2. Pago
                </h2>
                <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#B94417]">
                  Beneficiario: {site.legalName}
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {/* Opción A: Pago 100% Online con Wompi Bancolombia -> FLETE GRATIS */}
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                    paymentChoice === "ONLINE_WOMPI"
                      ? "border-[#192B46] bg-[#FFF8F0] shadow-xs"
                      : "border-line bg-white hover:border-[#B94417]/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentChoice"
                    checked={paymentChoice === "ONLINE_WOMPI"}
                    onChange={() => setPaymentChoice("ONLINE_WOMPI")}
                    className="mt-1 size-4 accent-[#B94417]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#192B46]">
                        Pago en Línea con Wompi Bancolombia
                      </span>
                      <span className="rounded-full bg-[#B94417] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        ENVÍO GRATIS ($0 COP)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#273447]">
                      PSE, Nequi, Botón Bancolombia o Tarjetas Débito/Crédito. Pagas hoy{" "}
                      <strong>{formatCop(netMerchandise)}</strong> y ahorras{" "}
                      <strong>{formatCop(carrierQuotedShippingCop)}</strong> de flete.
                    </p>
                  </div>
                </label>

                {/* Opción B: Pago 100% Online con Mercado Pago -> FLETE GRATIS */}
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                    paymentChoice === "ONLINE_MP"
                      ? "border-[#192B46] bg-[#FFF8F0] shadow-xs"
                      : "border-line bg-white hover:border-[#B94417]/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentChoice"
                    checked={paymentChoice === "ONLINE_MP"}
                    onChange={() => setPaymentChoice("ONLINE_MP")}
                    className="mt-1 size-4 accent-[#B94417]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#192B46]">
                        Pago en Línea con Mercado Pago
                      </span>
                      <span className="rounded-full bg-[#B94417] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        ENVÍO GRATIS ($0 COP)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#273447]">
                      Cuenta Mercado Pago, PSE, Tarjetas o Efecty. Pagas hoy{" "}
                      <strong>{formatCop(netMerchandise)}</strong> con envío gratis.
                    </p>
                  </div>
                </label>

                {/* Opción C: Contra Entrega con Anticipo de Flete (Wompi Bancolombia Predeterminado) */}
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                    paymentChoice === "COD_SHIPPING_PREPAID"
                      ? "border-[#192B46] bg-[#FFF8F0] shadow-xs"
                      : "border-line bg-white hover:border-[#B94417]/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentChoice"
                    checked={paymentChoice === "COD_SHIPPING_PREPAID"}
                    onChange={() => setPaymentChoice("COD_SHIPPING_PREPAID")}
                    className="mt-1 size-4 accent-[#B94417]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#192B46]">
                        📦 Contra Entrega · Paga el flete hoy y los productos al recibir
                      </span>
                      <span className="rounded-full bg-[#192B46] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        Flete: {formatCop(carrierQuotedShippingCop)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#273447]">
                      Pagas hoy únicamente el flete a {effectiveCity} (
                      <strong>{formatCop(carrierQuotedShippingCop)}</strong>) y pagas los productos (
                      <strong>{formatCop(netMerchandise)}</strong>) en efectivo al recibir con Coordinadora (Total pedido:{" "}
                      <strong>{formatCop(netMerchandise + carrierQuotedShippingCop)}</strong>).
                    </p>

                    {paymentChoice === "COD_SHIPPING_PREPAID" && (
                      <div className="mt-3 rounded-xl border border-[#192B46]/15 bg-white p-2.5">
                        <p className="text-[11px] font-bold text-[#192B46]">
                          Pasarela para pagar el anticipo del flete ({formatCop(carrierQuotedShippingCop)}):
                        </p>
                        <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setCodAdvanceGateway("WOMPI");
                            }}
                            className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-all ${
                              codAdvanceGateway === "WOMPI"
                                ? "border-[#192B46] bg-[#192B46] text-white shadow-2xs"
                                : "border-line bg-[#FFF8F0] text-[#192B46]"
                            }`}
                          >
                            ✓ Wompi Bancolombia (Predeterminada · Nequi, PSE, Tarjetas)
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setCodAdvanceGateway("MERCADO_PAGO");
                            }}
                            className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-all ${
                              codAdvanceGateway === "MERCADO_PAGO"
                                ? "border-[#192B46] bg-[#192B46] text-white shadow-2xs"
                                : "border-line bg-[#FFF8F0] text-[#192B46]"
                            }`}
                          >
                            ✓ Mercado Pago (PSE, Tarjetas, Efecty)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </label>
              </div>

              <div className="mt-4 space-y-2.5 rounded-xl border border-line bg-[#FFF8F0]/60 p-3.5 text-xs text-[#273447]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="co-replenishment"
                    className="text-xs font-bold text-[#192B46]"
                  >
                    🐾 Recordatorio opcional de reabastecimiento:
                  </label>
                  <select
                    id="co-replenishment"
                    value={cartridgeReplenishmentReminderDays ?? "NONE"}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCartridgeReplenishmentReminderDays(
                        val === "90" ? 90 : val === "180" ? 180 : val === "365" ? 365 : null,
                      );
                    }}
                    className="h-9 rounded-xl border border-line bg-white px-3 text-xs font-semibold text-[#192B46] focus:border-[#B94417] focus:outline-none"
                  >
                    <option value="90">En 90 días</option>
                    <option value="180">En 180 días</option>
                    <option value="365">En 365 días</option>
                    <option value="NONE">Sin recordatorio</option>
                  </select>
                </div>

                <div className="flex items-start gap-2.5 pt-1">
                  <input
                    id="marketing-consent"
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-[#B94417]"
                  />
                  <label htmlFor="marketing-consent" className="leading-snug text-[#192B46]">
                    Autorizo a {site.legalName} a enviarme notificaciones de mi carrito y pedido conforme a la Ley 1581 y Ley 2300.
                  </label>
                </div>
              </div>
            </section>
          </div>

          {/* Columna Lateral de Resumen del Pedido (Coincidencia Exacta al Peso con Selector y Botón) */}
          <aside className="rounded-2xl border border-line bg-white p-5 shadow-xs sm:p-7 lg:sticky lg:top-24 lg:col-span-5">
            <h2 className="text-base font-bold text-[#192B46] sm:text-lg">
              Resumen de tu Pedido · Samba Pet
            </h2>

            <ul className="mt-3 divide-y divide-line border-y border-line">
              {cart.lines.map((line) => (
                <li key={line.id} className="flex items-center gap-3 py-3">
                  <div className="relative aspect-square size-14 shrink-0 overflow-hidden rounded-xl border border-line bg-[#FFF8F0] p-1">
                    {line.merchandise.image && (
                      <Image
                        src={line.merchandise.image.url}
                        alt={line.merchandise.product.title}
                        width={112}
                        height={112}
                        sizes="56px"
                        className="h-full w-full object-contain"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-bold text-[#192B46]">
                      {line.merchandise.product.title}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold text-[#B94417]">
                      {line.merchandise.title} × {line.quantity}
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#192B46]">
                    {formatCop((Number(line.merchandise.price.amount) || 0) * line.quantity)}
                  </p>
                </li>
              ))}
            </ul>

            <div className="mt-4">
              <label
                htmlFor="co-discount-code"
                className="block text-xs font-semibold text-[#192B46]"
              >
                Código promocional Samba Pet
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="co-discount-code"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="Ej. NAVIDADPET5"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-[#FFF8F0] px-3 text-base uppercase text-[#192B46] focus:border-[#B94417] focus:outline-none sm:text-xs"
                />
                <button
                  type="button"
                  onClick={() => setAppliedDiscountCode(discountInput.trim().toUpperCase())}
                  className="btn btn-ghost min-h-10 shrink-0 px-4 text-xs"
                >
                  Aplicar
                </button>
              </div>
              {discountError && (
                <p className="mt-1 text-xs text-red-600">{discountError}</p>
              )}
              {discountTitle && discountAmountCop > 0 && (
                <p className="mt-1 text-xs font-semibold text-[#B94417]">
                  ✓ {discountTitle} (-{formatCop(discountAmountCop)})
                </p>
              )}
            </div>

            <div className="mt-4 space-y-2 border-t border-line pt-4 text-xs sm:text-sm">
              <div className="flex justify-between text-[#273447]">
                <span>Subtotal productos ({cart.totalQuantity})</span>
                <span className="font-mono tabular-nums text-[#192B46]">
                  {formatCop(subtotalCop)}
                </span>
              </div>

              {discountAmountCop > 0 && (
                <div className="flex justify-between font-bold text-[#B94417]">
                  <span>Bono activo ({appliedDiscountCode})</span>
                  <span className="font-mono tabular-nums">
                    -{formatCop(discountAmountCop)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-[11px] text-[#273447]">
                <span>IVA incluido</span>
                <span className="font-mono tabular-nums">{formatCop(includedIvaCop)}</span>
              </div>

              <div className="flex justify-between text-[#273447]">
                <span>
                  Flete a {effectiveCity} ({isFullPrepaidOnline ? "En línea" : "Coordinadora COD"})
                </span>
                <span className="font-mono font-bold tabular-nums text-[#192B46]">
                  {customerShippingChargeCop === 0
                    ? "Gratis ($0 COP)"
                    : formatCop(customerShippingChargeCop)}
                </span>
              </div>

              <div className="flex items-baseline justify-between border-t border-line pt-2.5 text-base font-bold text-[#192B46]">
                <span>Total del pedido</span>
                <span
                  data-testid="checkout-summary-total"
                  className="font-mono tabular-nums text-[#B94417]"
                >
                  {formatCop(totalCop)}
                </span>
              </div>

              <div className="mt-2.5 space-y-1.5 rounded-xl border border-[#192B46]/15 bg-[#FFF8F0] p-3 text-xs">
                <div className="flex items-center justify-between font-bold text-[#192B46]">
                  <span>Pagas hoy</span>
                  <span
                    data-testid="checkout-due-now"
                    className="font-mono text-sm text-[#B94417]"
                  >
                    {formatCop(amountDueNowCop)}
                  </span>
                </div>
                <div className="flex items-center justify-between font-semibold text-[#273447]">
                  <span>Pagas al recibir</span>
                  <span className="font-mono text-sm text-[#192B46]">
                    {formatCop(remainingBalanceOnDeliveryCop)}
                  </span>
                </div>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-800"
              >
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={isPending}
              data-testid="checkout-submit-button"
              className="btn btn-primary mt-5 h-auto min-h-12 w-full whitespace-normal px-4 py-3 text-center text-xs font-extrabold leading-snug shadow-md disabled:opacity-50 sm:text-sm"
            >
              {isPending
                ? "Procesando tu pedido de forma segura…"
                : isFullPrepaidOnline
                  ? `Pagar Ahora con Envío Gratis · ${formatCop(amountDueNowCop)}`
                  : `Pagar Flete Hoy (${formatCop(amountDueNowCop)}) · Total Pedido ${formatCop(totalCop)}`}
            </button>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] text-[#273447]">
              <VerifiedBadgeIcon size={13} className="text-[#B94417]" />
              <span>
                Beneficiario oficial · {site.legalName} (NIT {site.nit})
              </span>
            </div>
          </aside>

          {/* Barra Inferior Fija para Móvil con whitespace-normal sin recortes */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/98 px-3.5 pb-[max(0.8rem,env(safe-area-inset-bottom))] pt-2.5 shadow-2xl lg:hidden">
            <div className="mx-auto flex max-w-lg items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#B94417]">
                  {isFullPrepaidOnline
                    ? "Pagas hoy · Envío gratis ($0)"
                    : `Flete hoy · Al recibir ${formatCop(remainingBalanceOnDeliveryCop)}`}
                </span>
                <span className="font-mono text-sm font-extrabold text-[#192B46]">
                  {formatCop(amountDueNowCop)}
                </span>
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="btn btn-primary h-auto min-h-11 shrink-0 whitespace-normal px-4 py-2 text-center text-xs font-extrabold leading-tight disabled:opacity-50"
              >
                {isPending
                  ? "Procesando…"
                  : isCodShippingPrepaid
                    ? `Pagar Flete · ${formatCop(amountDueNowCop)}`
                    : `Pagar · ${formatCop(amountDueNowCop)}`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
