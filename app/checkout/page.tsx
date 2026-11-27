"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  calculateCheckoutPreviewAction,
  saveCheckoutCartSessionAction,
  submitCheckoutOrderAction,
} from "@/app/actions/commerce";
import { useCart } from "@/components/cart/CartProvider";
import { CheckIcon, VerifiedBadgeIcon } from "@/components/ui/Icons";
import type { CarrierQuoteResult } from "@/lib/commerce/carriers";
import type {
  CodPaymentMode,
  CodWorkflowSettings,
} from "@/lib/commerce/types";
import { formatMoney } from "@/lib/utils";
import { site } from "@/lib/utils/site";

const CHECKOUT_DRAFT_STORAGE_KEY = "sambapet_checkout_draft_v1";

const COLOMBIAN_DEPARTMENTS: Record<string, string[]> = {
  "Bogotá D.C. / Cundinamarca": [
    "Bogotá D.C.",
    "Chía",
    "Cajicá",
    "Zipaquirá",
    "Mosquera",
    "Funza",
    "Madrid",
    "Soacha",
    "Fusagasugá",
    "Facatativá",
  ],
  Antioquia: [
    "Medellín",
    "Envigado",
    "Sabaneta",
    "Itagüí",
    "Bello",
    "Rionegro",
    "La Ceja",
    "Marinilla",
    "Apartadó",
  ],
  "Valle del Cauca": [
    "Cali",
    "Palmira",
    "Yumbo",
    "Jamundí",
    "Tuluá",
    "Buga",
    "Cartago",
    "Buenaventura",
  ],
  Atlántico: ["Barranquilla", "Soledad", "Puerto Colombia", "Sabanalarga", "Malambo"],
  Santander: ["Bucaramanga", "Floridablanca", "Girón", "Piedecuesta", "Barrancabermeja"],
  Bolívar: ["Cartagena de Indias", "Turbaco", "Magangué"],
  Risaralda: ["Pereira", "Dosquebradas", "Santa Rosa de Cabal"],
  Caldas: ["Manizales", "Villamaría", "Chinchiná"],
  Quindío: ["Armenia", "Calarcá", "Montenegro"],
  Tolima: ["Ibagué", "Espinal", "Melgar"],
  Huila: ["Neiva", "Pitalito", "Garzón"],
  Meta: ["Villavicencio", "Acacías", "Granada"],
  Boyacá: ["Tunja", "Duitama", "Sogamoso", "Villa de Leyva"],
  Nariño: ["Pasto", "Ipiales", "Tumaco"],
  Cauca: ["Popayán", "Santander de Quilichao"],
  Magdalena: ["Santa Marta", "Ciénaga"],
  Cesar: ["Valledupar", "Aguachica"],
  Córdoba: ["Montería", "Cereté", "Lorica"],
  "Norte de Santander": ["Cúcuta", "Los Patios", "Villa del Rosario", "Ocaña"],
};

type CheckoutDraft = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  documentType: "CC" | "NIT" | "CE" | "Pasaporte";
  documentNumber: string;
  companyName: string;
  department: string;
  city: string;
  addressLine1: string;
  neighborhood: string;
  notes: string;
  paymentChoice:
    | "ONLINE_WOMPI"
    | "ONLINE_MP"
    | "COD_SHIPPING_PREPAID"
    | "COD_FULL_ON_DELIVERY";
};

export default function CheckoutPage() {
  const { cart } = useCart();
  const [isPending, startTransition] = useTransition();
  const submittingLockRef = useRef(false);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [documentType, setDocumentType] = useState<"CC" | "NIT" | "CE" | "Pasaporte">("CC");
  const [documentNumber, setDocumentNumber] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [department, setDepartment] = useState("Bogotá D.C. / Cundinamarca");
  const [city, setCity] = useState("Bogotá D.C.");
  const [addressLine1, setAddressLine1] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [notes, setNotes] = useState("");

  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  const [discountInput, setDiscountInput] = useState("");
  const [appliedDiscountCode, setAppliedDiscountCode] = useState("");
  const [discountAmountCop, setDiscountAmountCop] = useState(0);
  const [discountTitle, setDiscountTitle] = useState<string | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);

  const [quotes, setQuotes] = useState<CarrierQuoteResult[]>([]);
  const [selectedCarrier, setSelectedCarrier] = useState<
    "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO"
  >("COORDINADORA");
  const [, setCodSettings] = useState<CodWorkflowSettings | null>(null);

  const [paymentChoice, setPaymentChoice] = useState<
    | "ONLINE_WOMPI"
    | "ONLINE_MP"
    | "COD_SHIPPING_PREPAID"
    | "COD_FULL_ON_DELIVERY"
  >("ONLINE_WOMPI");
  const [codAdvanceGateway, setCodAdvanceGateway] = useState<"MERCADO_PAGO" | "WOMPI">(
    "MERCADO_PAGO",
  );
  const [legacyCodDraftDetected, setLegacyCodDraftDetected] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [cartridgeReplenishmentReminderDays, setCartridgeReplenishmentReminderDays] = useState<
    90 | 180 | 365 | null
  >(90);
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

  const [completedOrder, setCompletedOrder] = useState<CompletedCheckoutOrderView | null>(null);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      try {
        const raw = window.sessionStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw) as Partial<CheckoutDraft> & {
          paymentChoice?: string;
        };
        if (draft.firstName) setFirstName(draft.firstName);
        if (draft.lastName) setLastName(draft.lastName);
        if (draft.email) setEmail(draft.email);
        if (draft.phone) setPhone(draft.phone);
        if (draft.documentType) setDocumentType(draft.documentType);
        if (draft.documentNumber) setDocumentNumber(draft.documentNumber);
        if (draft.companyName) setCompanyName(draft.companyName);
        if (draft.department && COLOMBIAN_DEPARTMENTS[draft.department]) {
          setDepartment(draft.department);
        }
        if (draft.city) setCity(draft.city);
        if (draft.addressLine1) setAddressLine1(draft.addressLine1);
        if (draft.neighborhood) setNeighborhood(draft.neighborhood);
        if (draft.notes) setNotes(draft.notes);
        if (draft.paymentChoice) {
          if (draft.paymentChoice === "COD_FULL_ON_DELIVERY") {
            setLegacyCodDraftDetected(true);
            setPaymentChoice("COD_SHIPPING_PREPAID");
            setSelectedCarrier("COORDINADORA");
          } else if (
            draft.paymentChoice === "ONLINE_WOMPI" ||
            draft.paymentChoice === "ONLINE_MP" ||
            draft.paymentChoice === "COD_SHIPPING_PREPAID"
          ) {
            setPaymentChoice(draft.paymentChoice);
          }
        }
      } catch {
        // Ignore storage error
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    try {
      const draft: CheckoutDraft = {
        firstName,
        lastName,
        email,
        phone,
        documentType,
        documentNumber,
        companyName,
        department,
        city,
        addressLine1,
        neighborhood,
        notes,
        paymentChoice,
      };
      window.sessionStorage.setItem(
        CHECKOUT_DRAFT_STORAGE_KEY,
        JSON.stringify(draft),
      );
    } catch {
      // Ignore storage error
    }
  }, [
    firstName,
    lastName,
    email,
    phone,
    documentType,
    documentNumber,
    companyName,
    department,
    city,
    addressLine1,
    neighborhood,
    notes,
    paymentChoice,
  ]);

  const subtotalCop = Number(cart.cost.subtotalAmount.amount) || 0;

  useEffect(() => {
    let active = true;
    const normalizedDepartment =
      department === "Bogotá D.C. / Cundinamarca" ? "Cundinamarca" : department;
    calculateCheckoutPreviewAction({
      destinationCity: city,
      destinationDepartment: normalizedDepartment,
      discountCode: appliedDiscountCode || undefined,
      subtotalCop,
      totalQuantity: cart.totalQuantity,
      weightGrams: Math.max(500, cart.totalQuantity * 480),
      isWholesale: documentType === "NIT" || Boolean(companyName.trim()),
      items: cart.lines.map((l) => ({
        variantId: l.merchandise.id,
        quantity: l.quantity,
        lineTotal: Number(l.cost.totalAmount.amount) || 0,
      })),
    })
      .then((res) => {
        if (!active) return;
        setQuotes(res.quotes);
        setDiscountAmountCop(res.discountAmountCop);
        setDiscountTitle(res.discountTitle);
        setDiscountError(res.discountError);
        if (res.codSettings) {
          setCodSettings(res.codSettings);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [
    city,
    department,
    appliedDiscountCode,
    subtotalCop,
    cart.totalQuantity,
    cart.lines,
    documentType,
    companyName,
    paymentChoice,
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
    }, 600);
    return () => window.clearTimeout(timer);
  }, [email, firstName, lastName, phone, marketingConsent, cart.lines]);

  const isFullPrepaidOnline =
    paymentChoice === "ONLINE_WOMPI" ||
    paymentChoice === "ONLINE_MP";
  const isCodShippingPrepaid = paymentChoice === "COD_SHIPPING_PREPAID";
  const isCodFullOnDelivery = paymentChoice === "COD_FULL_ON_DELIVERY";

  const netMerchandise = Math.max(0, subtotalCop - discountAmountCop);
  const selectedQuote =
    quotes.find((q) => q.carrierCode === selectedCarrier) ?? quotes[0];
  const carrierQuotedShippingCop = Math.max(9800, selectedQuote?.shippingCostCop ?? 12500);

  const customerShippingChargeCop = isFullPrepaidOnline ? 0 : carrierQuotedShippingCop;
  const totalCop = netMerchandise + customerShippingChargeCop;
  const includedIvaCop = Math.round(netMerchandise - netMerchandise / 1.19);

  const amountDueNowCop = isFullPrepaidOnline
    ? totalCop
    : isCodShippingPrepaid
      ? customerShippingChargeCop
      : 0;
  const remainingBalanceOnDeliveryCop = isFullPrepaidOnline
    ? 0
    : isCodShippingPrepaid
      ? netMerchandise
      : totalCop;

  const validateFields = (): boolean => {
    const errs: Record<string, string> = {};
    if (firstName.trim().length < 2) {
      errs.firstName = "Ingresa tu nombre.";
    }
    if (lastName.trim().length < 2) {
      errs.lastName = "Ingresa tus apellidos.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = "Ingresa un correo electrónico válido (ej. nombre@correo.com).";
    }
    const cleanPhoneDigits = phone.replace(/\D+/g, "");
    const localPhone = cleanPhoneDigits.startsWith("57")
      ? cleanPhoneDigits.slice(2)
      : cleanPhoneDigits;
    if (localPhone.length < 10) {
      errs.phone = "Ingresa un número de celular colombiano válido de 10 dígitos (ej. 3101234567).";
    }
    if (documentNumber.trim().replace(/\D+/g, "").length < 5) {
      errs.documentNumber = "Ingresa un número de documento o NIT válido.";
    }
    if (addressLine1.trim().length < 7) {
      errs.addressLine1 = "Ingresa tu dirección completa (Calle/Carrera, número y apto/casa).";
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

    if (legacyCodDraftDetected || paymentChoice === "COD_FULL_ON_DELIVERY") {
      setFormError(
        "Por favor elige una de las opciones activas de pago antes de confirmar tu pedido en Samba Pet.",
      );
      return;
    }

    if (!validateFields()) {
      setFormError(
        "Revisa los campos resaltados en rojo para continuar con tu pedido.",
      );
      return;
    }

    const resolvedProvider: "WOMPI" | "MERCADO_PAGO" | "CASH_ON_DELIVERY" =
      paymentChoice === "ONLINE_WOMPI"
        ? "WOMPI"
        : paymentChoice === "ONLINE_MP"
          ? "MERCADO_PAGO"
          : paymentChoice === "COD_SHIPPING_PREPAID"
            ? codAdvanceGateway
            : "CASH_ON_DELIVERY";

    const resolvedCodMode: CodPaymentMode = isFullPrepaidOnline
      ? "FULL_PREPAID"
      : isCodShippingPrepaid
        ? "COD_SHIPPING_PREPAID"
        : "COD_FULL_ON_DELIVERY";

    const resolvedMethodLabel =
      paymentChoice === "ONLINE_WOMPI"
        ? "Pago 100% Online Wompi · Samba Pet (Envío Gratis)"
        : paymentChoice === "ONLINE_MP"
          ? "Pago 100% Online Mercado Pago · Samba Pet (Envío Gratis)"
          : paymentChoice === "COD_SHIPPING_PREPAID"
            ? `Contra Entrega Coordinadora · Anticipo de Flete (${codAdvanceGateway === "MERCADO_PAGO" ? "Mercado Pago" : "Wompi Bancolombia"}) y Productos al Recibir`
            : "Contra Entrega Coordinadora · Pago total al recibir";

    const normalizedDepartment =
      department === "Bogotá D.C. / Cundinamarca" ? "Cundinamarca" : department;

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
          city,
          department: normalizedDepartment,
          notes: notes.trim() || undefined,
          items: cart.lines.map((l) => ({
            variantId: l.merchandise.id,
            quantity: l.quantity,
          })),
          discountCode:
            !discountError && discountAmountCop > 0 && appliedDiscountCode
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
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-900">
                <CheckIcon size={15} />
                <span>
                  {completedOrder.paymentStatus === "paid"
                    ? "Pago 100% Confirmado · Envío Gratis"
                    : completedOrder.paymentStatus === "partially_paid"
                      ? "Flete Prepagado Confirmado · Saldo Contra Entrega"
                      : "Pedido Contra Entrega Registrado · En Confirmación"}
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
              Tu pedido para tu perro ha quedado registrado con el número{" "}
              <strong className="font-mono text-[#192B46]">
                {completedOrder.orderNumber}
              </strong>
              .
            </p>

            <div className="mt-6 rounded-2xl border border-line bg-[#FFF8F0] p-5 text-xs sm:text-sm">
              <div className="flex justify-between py-1 text-[#273447]">
                <span>Flete / Envío a {city}</span>
                <span className="font-semibold text-[#192B46]">
                  {completedOrder.shippingCostCop === 0
                    ? "Envío gratis ($0 COP)"
                    : `$${completedOrder.shippingCostCop.toLocaleString("es-CO")} COP`}
                </span>
              </div>
              <div className="flex justify-between py-1 text-[#273447]">
                <span>Total del pedido</span>
                <span className="font-bold text-[#192B46]">
                  ${completedOrder.totalCop.toLocaleString("es-CO")} COP
                </span>
              </div>
              <div className="mt-2 flex justify-between border-t border-line pt-2.5 font-bold text-[#192B46]">
                <span>Pagas hoy</span>
                <span className="font-mono text-base text-[#B94417]">
                  ${completedOrder.amountDueNowCop.toLocaleString("es-CO")} COP
                </span>
              </div>
              <div className="mt-1.5 flex justify-between font-semibold text-[#192B46]">
                <span>Pagas al recibir{addressLine1 ? ` en ${addressLine1}` : ""}</span>
                <span className="font-mono text-base">
                  ${completedOrder.remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP
                </span>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-[#192B46]/15 bg-[#FFF8F0] p-5 text-xs leading-relaxed text-[#192B46] sm:text-sm">
              <p className="font-bold text-[#B94417]">
                🐾 Garantía Oficial Activa en tu Pedido {completedOrder.orderNumber} ({site.legalName}):
              </p>
              <ul className="mt-2 space-y-1.5 text-[#273447]">
                <li>
                  • <strong>Garantía de Frescura y Sellado Hermético:</strong> Tus productos salen de nuestra planta con doble riel hermético y lote trazable.
                </li>
                <li>
                  • <strong>Despacho y Rastreo en Tiempo Real:</strong> Tu pedido ya cuenta con stock reservado en la bodega asignada de Samba Pet y puedes consultar su guía a continuación.
                </li>
              </ul>
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                href={completedOrder.trackingPath}
                className="btn btn-primary"
              >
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
              Explora nuestras galletas de hígado horneadas, alimento seco balanceado y accesorios dispensadores para perros en Samba Pet.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/products"
                className="btn btn-primary"
              >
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

  return (
    <div className="bg-[#FFF8F0] pb-32 pt-[calc(var(--header-h)+1.5rem)] text-[#192B46] sm:pb-28 sm:pt-[calc(var(--header-h)+2.25rem)]">
      <div className="container-x max-w-6xl">
        {/* Cabecera Compacta SAMBA PET */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 sm:mb-7">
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
                Checkout Rápido y Seguro · {site.legalName} (NIT {site.nit})
              </p>
              <h1 className="text-xl font-bold text-[#192B46] sm:text-2xl">
                Finalizar Compra en Samba Pet
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/cart"
              className="text-xs font-semibold text-[#B94417] underline hover:text-[#192B46]"
            >
              Editar carrito ({cart.totalQuantity})
            </Link>
          </div>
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
                {mobileSummaryOpen
                  ? "Ocultar presentación, flete y total"
                  : "Ver presentación elegida, flete y total"}
              </span>
            </div>
            <div className="text-right">
              <span className="block font-mono text-sm font-bold text-[#192B46]">
                ${totalCop.toLocaleString("es-CO")} COP
              </span>
              <span className="block text-[10px] font-semibold text-[#B94417]">
                {isFullPrepaidOnline ? "Flete: Envío gratis ($0)" : `Flete: $${customerShippingChargeCop.toLocaleString("es-CO")}`}
              </span>
            </div>
          </button>

          {mobileSummaryOpen && (
            <div className="border-t border-line px-4 pb-4 pt-3">
              <ul className="divide-y divide-line">
                {cart.lines.map((line) => (
                  <li key={line.id} className="flex items-center gap-3 py-2.5">
                    <div className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-line bg-[#FFF8F0]">
                      {line.merchandise.image && (
                        <Image
                          src={line.merchandise.image.url}
                          alt={line.merchandise.product.title}
                          fill
                          sizes="48px"
                          className="object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-xs font-bold text-[#192B46]">
                        {line.merchandise.product.title}
                      </p>
                      <p className="text-[11px] font-semibold text-[#B94417]">
                        Presentación: {line.merchandise.title} × {line.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 font-mono text-xs font-bold text-[#192B46]">
                      {formatMoney(line.cost.totalAmount)}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex gap-2 border-t border-line pt-3">
                <input
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="Código promocional (ej. SAMBAPET10)"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-[#FFF8F0] px-3 text-base uppercase text-[#192B46] focus:border-[#B94417] focus:outline-none sm:text-xs"
                />
                <button
                  type="button"
                  onClick={() => setAppliedDiscountCode(discountInput.trim())}
                  className="btn btn-ghost min-h-10 shrink-0 px-3.5 text-xs"
                >
                  Aplicar
                </button>
              </div>
              {discountError && (
                <p className="mt-1 text-xs text-red-600">{discountError}</p>
              )}
              {discountTitle && !discountError && (
                <p className="mt-1 text-xs font-semibold text-emerald-800">
                  ✓ {discountTitle} (-${discountAmountCop.toLocaleString("es-CO")} COP)
                </p>
              )}

              <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
                <div className="flex justify-between text-[#273447]">
                  <span>Subtotal productos ({cart.totalQuantity})</span>
                  <span>${subtotalCop.toLocaleString("es-CO")} COP</span>
                </div>
                {discountAmountCop > 0 && (
                  <div className="flex justify-between text-emerald-800">
                    <span>Descuento</span>
                    <span>-${discountAmountCop.toLocaleString("es-CO")} COP</span>
                  </div>
                )}
                <div className="flex justify-between text-[#273447]">
                  <span>Flete / Envío a {city}</span>
                  <span className="font-semibold text-[#192B46]">
                    {customerShippingChargeCop === 0
                      ? "Envío gratis ($0 COP)"
                      : `$${customerShippingChargeCop.toLocaleString("es-CO")} COP`}
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 font-bold text-[#192B46]">
                  <span>Total del pedido</span>
                  <span>${totalCop.toLocaleString("es-CO")} COP</span>
                </div>
                <div className="flex justify-between font-bold text-[#B94417]">
                  <span>Pagas hoy</span>
                  <span>${amountDueNowCop.toLocaleString("es-CO")} COP</span>
                </div>
                <div className="flex justify-between font-semibold text-[#192B46]">
                  <span>Pagas al recibir</span>
                  <span>
                    ${remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="grid items-start gap-7 lg:grid-cols-12 lg:gap-10"
        >
          {/* Columna Principal del Checkout */}
          <div className="space-y-6 lg:col-span-7">
            {/* Paso 1: Método de Pago */}
            <section className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#192B46] sm:text-lg">
                  1. Elige tu Método de Pago y Flete
                </h2>
                <span className="rounded-full bg-[#FFF8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#B94417]">
                  Beneficiario Oficial: {site.legalName}
                </span>
              </div>

              {legacyCodDraftDetected && (
                <div
                  role="alert"
                  className="mt-3 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs font-semibold text-amber-950"
                >
                  Por favor selecciona una de las opciones activas de pago abajo antes de confirmar tu pedido.
                </div>
              )}

              <div className="mt-4 space-y-3">
                {/* Opción A: Pago 100% Online con Wompi -> ENVÍO GRATIS */}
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
                    onChange={() => {
                      setPaymentChoice("ONLINE_WOMPI");
                      setLegacyCodDraftDetected(false);
                    }}
                    className="mt-1 size-4 accent-[#B94417]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#192B46]">
                        Pago en Línea con Wompi Bancolombia
                      </span>
                      <span className="rounded-full bg-[#B94417] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        FLETE GRATIS ($0 COP)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#273447]">
                      PSE, Nequi, Botón Bancolombia o Tarjetas Débito/Crédito a favor de <strong>{site.legalName}</strong>. Ahorras{" "}
                      <strong>
                        ${carrierQuotedShippingCop.toLocaleString("es-CO")} COP
                      </strong>{" "}
                      de flete.
                    </p>
                  </div>
                </label>

                {/* Opción B: Pago 100% Online con Mercado Pago -> ENVÍO GRATIS */}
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
                    onChange={() => {
                      setPaymentChoice("ONLINE_MP");
                      setLegacyCodDraftDetected(false);
                    }}
                    className="mt-1 size-4 accent-[#B94417]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#192B46]">
                        Pago en Línea con Mercado Pago
                      </span>
                      <span className="rounded-full bg-[#B94417] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        FLETE GRATIS ($0 COP)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#273447]">
                      Cuenta Mercado Pago, Tarjetas hasta 12 cuotas, PSE o Efecty con flete 100% gratis.
                    </p>
                  </div>
                </label>

                {/* Opción C: Contra Entrega con Anticipo de Flete */}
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
                    onChange={() => {
                      setPaymentChoice("COD_SHIPPING_PREPAID");
                      setSelectedCarrier("COORDINADORA");
                      setLegacyCodDraftDetected(false);
                    }}
                    className="mt-1 size-4 accent-[#B94417]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#192B46]">
                        📦 Contra Entrega · Paga el flete hoy y los productos al recibir
                      </span>
                      <span className="rounded-full bg-[#192B46] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        Coordinadora Mercantil
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#273447]">
                      Pagas hoy únicamente el flete (
                      <strong>
                        ${carrierQuotedShippingCop.toLocaleString("es-CO")} COP
                      </strong>
                      ) para confirmar el despacho y pagas los productos (
                      <strong>${netMerchandise.toLocaleString("es-CO")} COP</strong>) al recibir en casa.
                    </p>
                    {paymentChoice === "COD_SHIPPING_PREPAID" && (
                      <div className="mt-3 rounded-xl border border-[#192B46]/15 bg-white p-2.5">
                        <p className="text-[11px] font-bold text-[#192B46]">
                          ¿Con qué pasarela deseas pagar el anticipo del flete (${carrierQuotedShippingCop.toLocaleString("es-CO")} COP)?
                        </p>
                        <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                            ✓ Wompi Bancolombia (Nequi, PSE, Tarjetas)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </label>
              </div>
            </section>

            {/* Paso 2: Datos de Contacto */}
            <section className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7">
              <h2 className="text-base font-bold text-[#192B46] sm:text-lg">
                2. Tus Datos de Contacto
              </h2>
              <p className="mt-0.5 text-xs text-[#273447]">
                Compra rápida sin necesidad de crear contraseña. Teclado optimizado para móvil.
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none ${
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none ${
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none ${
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none ${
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
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none"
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none ${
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
                      className="mt-1.5 h-12 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </section>

            {/* Paso 3: Dirección de Entrega */}
            <section className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7">
              <h2 className="text-base font-bold text-[#192B46] sm:text-lg">
                3. Dirección de Entrega en Colombia
              </h2>
              <p className="mt-0.5 text-xs text-[#273447]">
                Selecciona tu departamento y municipio para calcular el flete y tiempo de entrega desde nuestra planta y CEDI.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="co-department"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Departamento *
                  </label>
                  <select
                    id="co-department"
                    value={department}
                    onChange={(e) => {
                      const dep = e.target.value;
                      setDepartment(dep);
                      const firstCity =
                        COLOMBIAN_DEPARTMENTS[dep]?.[0] ?? "Bogotá D.C.";
                      setCity(firstCity);
                    }}
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none"
                  >
                    {Object.keys(COLOMBIAN_DEPARTMENTS).map((dep) => (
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
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none"
                  >
                    {(COLOMBIAN_DEPARTMENTS[department] ?? ["Bogotá D.C."]).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ),
                    )}
                  </select>
                </div>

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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-[#192B46] focus:outline-none ${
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
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="co-notes"
                    className="block text-xs font-semibold text-[#192B46]"
                  >
                    Referencia o indicación de entrega
                  </label>
                  <input
                    id="co-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Dejar en portería / Casa portón blanco"
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-[#FFF8F0] px-3.5 text-base text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-5 rounded-2xl border border-[#192B46]/15 bg-[#FFF8F0] p-4 text-xs">
                {isFullPrepaidOnline ? (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#192B46]">
                        ✓ Flete Gratis Aplicado Automáticamente ($0 COP)
                      </p>
                      <p className="mt-0.5 text-[#273447]">
                        Por elegir pago 100% en línea, tu flete asegurado a {city} (
                        {selectedQuote?.estimatedDaysMin ?? 1}–
                        {selectedQuote?.estimatedDaysMax ?? 3} días hábiles) es totalmente gratis.
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#B94417] px-3 py-1 font-mono text-xs font-bold text-white">
                      Flete: $0 COP
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#192B46]">
                        🚚 Transportadora Contra Entrega: Coordinadora Mercantil
                      </p>
                      <p className="mt-0.5 text-[#273447]">
                        Tarifa oficial de flete y recaudo a {city}:{" "}
                        <strong>
                          ${customerShippingChargeCop.toLocaleString("es-CO")} COP
                        </strong>{" "}
                        (Entrega estimada {selectedQuote?.estimatedDaysMin ?? 1}–
                        {selectedQuote?.estimatedDaysMax ?? 3} días hábiles).
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-[#192B46]">
                      ${customerShippingChargeCop.toLocaleString("es-CO")} COP
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2.5 rounded-xl border border-line bg-[#FFF8F0]/60 p-3.5 text-xs text-[#273447]">
                <p className="text-[11px] font-medium text-[#192B46]">
                  ✓ Recibirás en tu correo la confirmación de {site.legalName} y el enlace de rastreo de tu guía.
                </p>

                <div className="rounded-xl border border-[#192B46]/15 bg-white p-3">
                  <label
                    htmlFor="co-replenishment"
                    className="block text-xs font-bold text-[#192B46]"
                  >
                    🐾 ¿Cuándo quieres que te recordemos reabastecer los snacks y alimento de tu perro?
                  </label>
                  <select
                    id="co-replenishment"
                    value={cartridgeReplenishmentReminderDays ?? "NONE"}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCartridgeReplenishmentReminderDays(
                        val === "90"
                          ? 90
                          : val === "180"
                            ? 180
                            : val === "365"
                              ? 365
                              : null,
                      );
                    }}
                    className="mt-1.5 h-10 w-full rounded-xl border border-line bg-[#FFF8F0] px-3 text-xs font-semibold text-[#192B46] focus:border-[#B94417] focus:bg-white focus:outline-none"
                  >
                    <option value="90">En 3 meses (90 días · reabastecimiento trimestral)</option>
                    <option value="180">En 6 meses (180 días · si compraste Pack o Caja)</option>
                    <option value="365">En 12 meses (365 días · plan anual)</option>
                    <option value="NONE">No deseo recordatorio de reabastecimiento</option>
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
                    Quiero que Samba Pet me recuerde por correo los productos para mi perro que deje en mi carrito. Puedo cancelar estos recordatorios cuando quiera.
                  </label>
                </div>
              </div>
            </section>
          </div>

          {/* Columna Lateral de Resumen del Pedido: Muestra Presentación, Flete y Total */}
          <aside className="rounded-2xl border border-line bg-white p-5 shadow-xs sm:p-7 lg:sticky lg:top-24 lg:col-span-5">
            <h2 className="text-base font-bold text-[#192B46] sm:text-lg">
              Resumen de tu Pedido · Samba Pet
            </h2>
            <p className="mt-0.5 text-xs text-[#273447]">
              Verifica la presentación elegida, el flete y el total antes de pagar:
            </p>

            <ul className="mt-4 divide-y divide-line border-y border-line">
              {cart.lines.map((line) => (
                <li key={line.id} className="flex items-center gap-3 py-3">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-line bg-[#FFF8F0]">
                    {line.merchandise.image && (
                      <Image
                        src={line.merchandise.image.url}
                        alt={line.merchandise.product.title}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-bold text-[#192B46]">
                      {line.merchandise.product.title}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold text-[#B94417]">
                      Presentación: {line.merchandise.title} · Cant: {line.quantity}
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#192B46]">
                    {formatMoney(line.cost.totalAmount)}
                  </p>
                </li>
              ))}
            </ul>

            {/* Código de Descuento */}
            <div className="mt-4">
              <label className="block text-xs font-semibold text-[#192B46]">
                Código promocional
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="Ej. SAMBAPET10"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-[#FFF8F0] px-3 text-base uppercase text-[#192B46] focus:border-[#B94417] focus:outline-none sm:text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const code = discountInput.trim().toUpperCase();
                    setAppliedDiscountCode(code);
                  }}
                  className="btn btn-ghost min-h-10 shrink-0 px-4 text-xs"
                >
                  Aplicar
                </button>
              </div>
              {discountError && (
                <p className="mt-1 text-xs text-red-600">{discountError}</p>
              )}
              {discountTitle && !discountError && (
                <p className="mt-1 text-xs font-semibold text-emerald-800">
                  ✓ {discountTitle} (-${discountAmountCop.toLocaleString("es-CO")} COP)
                </p>
              )}
            </div>

            {/* Desglose Claro: Subtotal, Flete y Total */}
            <div className="mt-5 space-y-2.5 border-t border-line pt-4 text-xs sm:text-sm">
              <div className="flex justify-between text-[#273447]">
                <span>Subtotal productos ({cart.totalQuantity})</span>
                <span className="font-mono tabular-nums text-[#192B46]">
                  ${subtotalCop.toLocaleString("es-CO")} COP
                </span>
              </div>

              {discountAmountCop > 0 && (
                <div className="flex justify-between font-medium text-emerald-800">
                  <span>Descuento ({appliedDiscountCode})</span>
                  <span className="font-mono tabular-nums">
                    -${discountAmountCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
              )}

              <div className="flex justify-between text-[11px] text-[#273447]">
                <span>Impuestos incluidos</span>
                <span className="font-mono tabular-nums">
                  ${includedIvaCop.toLocaleString("es-CO")} COP
                </span>
              </div>

              <div className="flex justify-between text-[#273447]">
                <span>
                  Flete / Envío a {city} ({isFullPrepaidOnline ? "Pago en línea" : "Coordinadora COD"})
                </span>
                <span className="font-mono font-bold tabular-nums text-[#192B46]">
                  {customerShippingChargeCop === 0
                    ? "Envío gratis ($0 COP)"
                    : `$${customerShippingChargeCop.toLocaleString("es-CO")} COP`}
                </span>
              </div>

              <div className="flex items-baseline justify-between border-t border-line pt-3 text-base font-bold text-[#192B46]">
                <span>Total del pedido</span>
                <span className="font-mono tabular-nums text-[#B94417]">
                  ${totalCop.toLocaleString("es-CO")} COP
                </span>
              </div>

              <div className="mt-3 space-y-1.5 rounded-xl border border-[#192B46]/15 bg-[#FFF8F0] p-3.5 text-xs">
                <div className="flex items-center justify-between font-bold text-[#192B46]">
                  <span>Pagas hoy</span>
                  <span className="font-mono text-sm text-[#B94417]">
                    ${amountDueNowCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
                <div className="flex items-center justify-between font-semibold text-[#273447]">
                  <span>Pagas al recibir</span>
                  <span className="font-mono text-sm text-[#192B46]">
                    ${remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP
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

            <div className="mt-4 rounded-xl border border-[#192B46]/15 bg-[#FFF8F0] p-3 text-xs leading-snug text-[#192B46]">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="font-bold text-[#B94417]">
                  🐾 Compra Protegida en Samba Pet:
                </p>
                <span className="rounded-full bg-[#192B46] px-2 py-0.5 text-[10px] font-extrabold text-white">
                  Planta Propia
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#273447]">
                Cobro procesado a favor de <strong>{site.legalName} (NIT {site.nit})</strong> con garantía de sellado hermético, inocuidad de lote y rastreo en tiempo real.
              </p>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="btn btn-primary mt-5 h-auto min-h-12 w-full whitespace-normal px-4 py-3 text-center text-xs font-bold leading-snug shadow-md disabled:opacity-50 sm:text-sm"
            >
              {isPending
                ? "Procesando tu pedido de forma segura…"
                : isFullPrepaidOnline
                  ? `Pagar Ahora con Flete Gratis · $${amountDueNowCop.toLocaleString("es-CO")} COP`
                  : isCodShippingPrepaid
                    ? `Pagar Flete Ahora · $${amountDueNowCop.toLocaleString("es-CO")} COP`
                    : `Confirmar Pedido Contra Entrega · $${totalCop.toLocaleString("es-CO")} COP`}
            </button>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] text-[#273447]">
              <VerifiedBadgeIcon size={13} className="text-[#B94417]" />
              <span>
                Beneficiario verificado · {site.legalName} (NIT {site.nit})
              </span>
            </div>
          </aside>

          {/* Barra Inferior Fija para Móvil */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2.5 shadow-2xl backdrop-blur-md lg:hidden">
            <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-[#B94417]">
                  {isFullPrepaidOnline
                    ? "Pagar ahora · Flete gratis ($0)"
                    : isCodShippingPrepaid
                      ? `Pagar flete hoy · Saldo $${remainingBalanceOnDeliveryCop.toLocaleString("es-CO")}`
                      : "Pagar al recibir en casa"}
                </span>
                <span className="font-mono text-base font-bold text-[#192B46]">
                  $
                  {(isCodFullOnDelivery
                    ? remainingBalanceOnDeliveryCop
                    : amountDueNowCop
                  ).toLocaleString("es-CO")}{" "}
                  COP
                </span>
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="btn btn-primary min-h-11 shrink-0 px-5 text-xs font-bold disabled:opacity-50"
              >
                {isPending
                  ? "Procesando…"
                  : isFullPrepaidOnline
                    ? "Pagar Ahora"
                    : isCodShippingPrepaid
                      ? "Pagar Flete Ahora"
                      : "Confirmar Pedido"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
