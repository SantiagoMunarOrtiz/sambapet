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
import type { CodPaymentMode, CodWorkflowSettings } from "@/lib/commerce/types";
import { formatMoney } from "@/lib/utils";
import { site } from "@/lib/utils/site";

const CHECKOUT_DRAFT_STORAGE_KEY = "videcol_checkout_draft_v2";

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
    | "ONLINE_TRANSFER"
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

  // Mobile expandable summary toggle
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  // Discount state
  const [discountInput, setDiscountInput] = useState("");
  const [appliedDiscountCode, setAppliedDiscountCode] = useState("");
  const [discountAmountCop, setDiscountAmountCop] = useState(0);
  const [discountTitle, setDiscountTitle] = useState<string | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);

  // Carrier quotes & COD settings
  const [quotes, setQuotes] = useState<CarrierQuoteResult[]>([]);
  const [selectedCarrier, setSelectedCarrier] = useState<
    "COORDINADORA" | "ENVIA" | "SERVIENTREGA" | "INTERRAPIDISIMO"
  >("COORDINADORA");
  const [codSettings, setCodSettings] = useState<CodWorkflowSettings | null>(null);

  // Unified Payment Choice:
  // - ONLINE_WOMPI: 100% Online via Wompi -> Free Shipping ($0 COP)
  // - ONLINE_MP: 100% Online via Mercado Pago -> Free Shipping ($0 COP)
  // - ONLINE_TRANSFER: Transferencia Bancaria Anticipada -> Free Shipping ($0 COP)
  // - COD_SHIPPING_PREPAID: "Paga el envío ahora y los productos al recibir" (Coordinadora)
  // - COD_FULL_ON_DELIVERY: "Pago total Contra Entrega al recibir" (Coordinadora)
  const [paymentChoice, setPaymentChoice] = useState<
    | "ONLINE_WOMPI"
    | "ONLINE_MP"
    | "ONLINE_TRANSFER"
    | "COD_SHIPPING_PREPAID"
    | "COD_FULL_ON_DELIVERY"
  >("ONLINE_WOMPI");
  const [transferWalletChoice, setTransferWalletChoice] = useState<
    "NEQUI" | "LLAVE_BREB" | "DAVIPLATA" | "BANCOLOMBIA"
  >("NEQUI");
  const [marketingConsent, setMarketingConsent] = useState(true);

  // Inline field errors
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const [completedOrder, setCompletedOrder] = useState<{
    orderNumber: string;
    totalCop: number;
    shippingCostCop: number;
    amountDueNowCop: number;
    remainingBalanceOnDeliveryCop: number;
    codPaymentMode: CodPaymentMode;
    paymentStatus: string;
    paymentProvider?: string;
    trackingPath: string;
    gatewayUrl?: string | null;
  } | null>(null);

  // Restore saved draft from sessionStorage so customer never loses progress after errors/redirects
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      try {
        const raw = window.sessionStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw) as Partial<CheckoutDraft>;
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
          setPaymentChoice(
            draft.paymentChoice === "COD_FULL_ON_DELIVERY"
              ? "ONLINE_WOMPI"
              : draft.paymentChoice,
          );
        }
      } catch {
        // Ignore storage error
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Save draft to sessionStorage whenever fields change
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
      window.sessionStorage.setItem(CHECKOUT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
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
    })
      .then((res) => {
        if (!active) return;
        setQuotes(res.quotes);
        setDiscountAmountCop(res.discountAmountCop);
        setDiscountTitle(res.discountTitle);
        setDiscountError(res.discountError);
        if (res.codSettings) {
          setCodSettings(res.codSettings);
          if (
            !res.codSettings.allowFullCodWithoutAdvance &&
            paymentChoice === "COD_FULL_ON_DELIVERY"
          ) {
            setPaymentChoice("COD_SHIPPING_PREPAID");
          }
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
    documentType,
    companyName,
    paymentChoice,
  ]);

  // Persist checkout cart session for abandoned-cart recovery when email is valid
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

  // Financial & Shipping Calculations:
  // - Every order that is NOT Cash on Delivery (ONLINE_WOMPI | ONLINE_MP | ONLINE_TRANSFER): FREE SHIPPING ($0 COP) always!
  // - Cash on Delivery Orders (COD_SHIPPING_PREPAID | COD_FULL_ON_DELIVERY): Disclosed carrier rate (Coordinadora preferred).
  const isFullPrepaidOnline =
    paymentChoice === "ONLINE_WOMPI" ||
    paymentChoice === "ONLINE_MP" ||
    paymentChoice === "ONLINE_TRANSFER";
  const isCodShippingPrepaid = paymentChoice === "COD_SHIPPING_PREPAID";
  const isCodFullOnDelivery = paymentChoice === "COD_FULL_ON_DELIVERY";

  const netMerchandise = Math.max(0, subtotalCop - discountAmountCop);
  const selectedQuote =
    quotes.find((q) => q.carrierCode === selectedCarrier) ?? quotes[0];
  const carrierQuotedShippingCop = Math.max(9800, selectedQuote?.shippingCostCop ?? 12500);

  // Requirement 5: Free shipping ($0 COP) for orders paid fully online
  const customerShippingChargeCop = isFullPrepaidOnline ? 0 : carrierQuotedShippingCop;
  const totalCop = netMerchandise + customerShippingChargeCop;
  const includedIvaCop = Math.round(netMerchandise - netMerchandise / 1.19);

  // Requirement 4 & 6: Amount due now vs. Remaining balance on delivery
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

    if (!validateFields()) {
      setFormError(
        "Revisa los campos resaltados en rojo para continuar con tu pedido.",
      );
      return;
    }

    const resolvedProvider: "WOMPI" | "MERCADO_PAGO" | "MANUAL_TRANSFER" | "CASH_ON_DELIVERY" =
      paymentChoice === "ONLINE_WOMPI" || paymentChoice === "COD_SHIPPING_PREPAID"
        ? "WOMPI"
        : paymentChoice === "ONLINE_MP"
          ? "MERCADO_PAGO"
          : paymentChoice === "ONLINE_TRANSFER"
            ? "MANUAL_TRANSFER"
            : "CASH_ON_DELIVERY";

    const resolvedCodMode: CodPaymentMode = isFullPrepaidOnline
      ? "FULL_PREPAID"
      : isCodShippingPrepaid
        ? "COD_SHIPPING_PREPAID"
        : "COD_FULL_ON_DELIVERY";

    const transferWalletLabel =
      transferWalletChoice === "NEQUI"
        ? "Nequi"
        : transferWalletChoice === "LLAVE_BREB"
          ? "Llave (Bre-B / Transfiya)"
          : transferWalletChoice === "DAVIPLATA"
            ? "DaviPlata"
            : "Bancolombia";

    const resolvedMethodLabel =
      paymentChoice === "ONLINE_WOMPI"
        ? "Pago 100% Online Wompi (Envío Gratis)"
        : paymentChoice === "ONLINE_MP"
          ? "Pago 100% Online Mercado Pago (Envío Gratis)"
          : paymentChoice === "ONLINE_TRANSFER"
            ? `Pagar con Nequi, Llave o DaviPlata (${transferWalletLabel} · Envío Gratis)`
            : paymentChoice === "COD_SHIPPING_PREPAID"
              ? "Contra Entrega Coordinadora · Paga el envío ahora y los productos al recibir"
              : "Contra Entrega Coordinadora · Pago total al recibir";

    const normalizedDepartment =
      department === "Bogotá D.C. / Cundinamarca" ? "Cundinamarca" : department;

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
          discountCode: appliedDiscountCode || undefined,
          carrierCode: isFullPrepaidOnline ? selectedCarrier : "COORDINADORA",
          shippingCostCop: customerShippingChargeCop,
          paymentProvider: resolvedProvider,
          codPaymentMode: resolvedCodMode,
          paymentMethodLabel: resolvedMethodLabel,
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
      <div className="bg-bone pb-24 pt-[calc(var(--header-h)+2.5rem)] text-ink">
        <div className="container-x max-w-3xl">
          <div className="rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-lg sm:p-10">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-[#047857]">
                <CheckIcon size={15} />
                <span>
                  {completedOrder.paymentStatus === "paid"
                    ? "Pago 100% Confirmado · Envío Gratis"
                    : completedOrder.paymentStatus === "partially_paid"
                      ? "Envío Prepagado Confirmado · Saldo Contra Entrega"
                      : "Pedido Contra Entrega Registrado · En Confirmación"}
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-mute">
                {site.legalName}
              </span>
            </div>

            <h1 className="display-m mt-5 text-ink">
              ¡Gracias por tu compra en VIDECOL, {firstName}!
            </h1>
            <p className="mt-2 text-sm text-mute sm:text-base">
              Tu pedido ha quedado registrado con el número{" "}
              <strong className="font-mono text-ink">
                {completedOrder.orderNumber}
              </strong>
              .
            </p>

            {/* Desglose Financiero Transparente en Confirmación */}
            <div className="mt-6 rounded-2xl border border-line bg-bone/60 p-5 text-xs sm:text-sm">
              <div className="flex justify-between py-1 text-mute">
                <span>Envío a {city}</span>
                <span className="font-semibold text-ink">
                  {completedOrder.shippingCostCop === 0
                    ? "Envío gratis ($0 COP)"
                    : `$${completedOrder.shippingCostCop.toLocaleString("es-CO")} COP`}
                </span>
              </div>
              <div className="flex justify-between py-1 text-mute">
                <span>Total del pedido</span>
                <span className="font-bold text-ink">
                  ${completedOrder.totalCop.toLocaleString("es-CO")} COP
                </span>
              </div>
              <div className="mt-2 flex justify-between border-t border-line pt-2.5 font-semibold text-[#047857]">
                <span>Saldo a pagar al recibir en {addressLine1}</span>
                <span className="font-mono text-base">
                  ${completedOrder.remainingBalanceOnDeliveryCop.toLocaleString("es-CO")} COP
                </span>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-emerald-700/25 bg-emerald-50/70 p-5 text-xs leading-relaxed text-emerald-950 sm:text-sm">
              {completedOrder.paymentProvider === "MANUAL_TRANSFER" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[#047857]">
                      ✓ Pedido Registrado para Pago por Nequi, Llave (Bre-B), DaviPlata o Bancolombia
                    </p>
                    <span className="rounded-full bg-[#047857] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                      Envío Gratis ($0 COP)
                    </span>
                  </div>
                  <p>
                    Tu pedido <strong>{completedOrder.orderNumber}</strong> por{" "}
                    <strong>${completedOrder.totalCop.toLocaleString("es-CO")} COP</strong> ya quedó
                    registrado en el panel de <strong>VIDECOL</strong> con tus unidades reservadas.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#200020]/15 bg-[#200020] px-2.5 py-1 text-[11px] font-extrabold text-white">
                      <span className="size-2 rounded-full bg-[#DA0081]" />
                      Nequi
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/25 bg-teal-900 px-2.5 py-1 text-[11px] font-extrabold text-white">
                      🔑 Llave Bre-B / Transfiya
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E30613]/25 bg-[#E30613] px-2.5 py-1 text-[11px] font-extrabold text-white">
                      DaviPlata
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/15 bg-[#002C76] px-2.5 py-1 text-[11px] font-extrabold text-white">
                      <span className="size-2 rounded-full bg-[#FDDA24]" />
                      Bancolombia
                    </span>
                  </div>
                  <p className="text-xs text-emerald-900">
                    Haz clic en el botón de WhatsApp abajo para recibir los datos de transferencia o
                    enviar tu comprobante y activar tu despacho inmediato:
                  </p>
                  <div className="pt-1">
                    <a
                      href={`https://wa.me/${(process.env.NEXT_PUBLIC_WHATSAPP_PHONE ?? "573000000000").replace(/\D/g, "")}?text=${encodeURIComponent(
                        `Hola VIDECOL, acabo de registrar mi pedido ${completedOrder.orderNumber} por $${completedOrder.totalCop.toLocaleString("es-CO")} COP para pagar por ${
                          transferWalletChoice === "NEQUI"
                            ? "Nequi"
                            : transferWalletChoice === "LLAVE_BREB"
                              ? "Llave (Bre-B / Transfiya)"
                              : transferWalletChoice === "DAVIPLATA"
                                ? "DaviPlata"
                                : "Bancolombia"
                        }. Quedo atento para enviar el comprobante de pago.`,
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#1ebe5d] sm:text-sm"
                    >
                      <span>📲 Enviar Comprobante por WhatsApp (Confirmación Inmediata)</span>
                    </a>
                  </div>
                </div>
              ) : (
                <>
                  <p className="font-bold">Estado de Confirmación y Despacho:</p>
                  <p className="mt-1">
                    Tu pedido ya cuenta con stock reservado en nuestra bodega asignada y puedes consultar su guía y trazabilidad en tiempo real.
                  </p>
                </>
              )}
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                href={completedOrder.trackingPath}
                className="btn bg-[#047857] text-white hover:bg-[#065f46]"
              >
                Rastrear mi Pedido ({completedOrder.orderNumber})
              </Link>
              <Link href="/products" className="btn btn-ghost">
                Volver al Catálogo VIDECOL
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <div className="bg-bone pb-24 pt-[calc(var(--header-h)+3rem)] text-ink">
        <div className="container-x max-w-xl text-center">
          <div className="rounded-3xl border border-line bg-white p-8 shadow-xs sm:p-10">
            <h1 className="display-m text-ink">Tu carrito está vacío</h1>
            <p className="mt-3 text-sm text-mute">
              Explora nuestras líneas de Filtros de agua Geyser Aragon y Productos ecológicos 100% compostables VIDECOL.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/products"
                className="btn bg-[#047857] text-white hover:bg-[#065f46]"
              >
                Ver Catálogo VIDECOL
              </Link>
              <Link href="/rastrear" className="btn btn-ghost">
                Rastrear un Pedido
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const allowFullCod = codSettings?.allowFullCodWithoutAdvance ?? true;

  return (
    <div className="bg-bone pb-32 pt-[calc(var(--header-h)+1.5rem)] text-ink sm:pb-28 sm:pt-[calc(var(--header-h)+2.25rem)]">
      <div className="container-x max-w-6xl">
        {/* Cabecera Compacta VIDECOL */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 sm:mb-7">
          <div className="flex items-center gap-3">
            <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-0.5 shadow-2xs ring-1 ring-emerald-700/20">
              <Image
                src={site.logo}
                alt={site.name}
                width={38}
                height={38}
                className="h-full w-full object-contain"
              />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                Checkout Rápido y Seguro · {site.name}
              </p>
              <h1 className="text-xl font-bold text-ink sm:text-2xl">
                Finalizar Compra en Colombia
              </h1>
            </div>
          </div>
          <Link
            href="/cart"
            className="text-xs font-semibold text-[#047857] underline hover:text-ink"
          >
            Editar carrito ({cart.totalQuantity})
          </Link>
        </div>

        {/* Resumen Desplegable Móvil (< 1024px) */}
        <div className="mb-5 rounded-2xl border border-emerald-800/20 bg-white shadow-xs lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSummaryOpen((v) => !v)}
            aria-expanded={mobileSummaryOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
          >
            <div className="flex items-center gap-2">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-[#047857]">
                {cart.totalQuantity}
              </span>
              <span className="text-xs font-semibold text-ink">
                {mobileSummaryOpen
                  ? "Ocultar resumen del pedido"
                  : "Ver resumen del pedido y código de descuento"}
              </span>
            </div>
            <div className="text-right">
              <span className="block font-mono text-sm font-bold text-ink">
                ${totalCop.toLocaleString("es-CO")} COP
              </span>
              <span className="block text-[10px] font-semibold text-[#047857]">
                {isFullPrepaidOnline ? "Envío gratis" : "Contra Entrega"}
              </span>
            </div>
          </button>

          {mobileSummaryOpen && (
            <div className="border-t border-line px-4 pb-4 pt-3">
              <ul className="divide-y divide-line">
                {cart.lines.map((line) => (
                  <li key={line.id} className="flex items-center gap-3 py-2.5">
                    <div className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-line bg-bone/50">
                      {line.merchandise.image && (
                        <Image
                          src={line.merchandise.image.url}
                          alt={line.merchandise.product.title}
                          fill
                          sizes="48px"
                          className="object-contain p-1"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-xs font-semibold text-ink">
                        {line.merchandise.product.title}
                      </p>
                      <p className="text-[11px] text-mute">
                        {line.merchandise.title} × {line.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 font-mono text-xs font-semibold text-ink">
                      {formatMoney(line.cost.totalAmount)}
                    </p>
                  </li>
                ))}
              </ul>

              {/* Código promocional en móvil */}
              <div className="mt-3 flex gap-2 border-t border-line pt-3">
                <input
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="Código de descuento"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-bone/40 px-3 text-base uppercase text-ink focus:border-[#047857] focus:outline-none sm:text-xs"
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
                <p className="mt-1 text-xs font-semibold text-[#047857]">
                  ✓ {discountTitle} (-${discountAmountCop.toLocaleString("es-CO")} COP)
                </p>
              )}

              <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
                <div className="flex justify-between text-mute">
                  <span>Productos ({cart.totalQuantity})</span>
                  <span>${subtotalCop.toLocaleString("es-CO")} COP</span>
                </div>
                {discountAmountCop > 0 && (
                  <div className="flex justify-between text-[#047857]">
                    <span>Descuento</span>
                    <span>-${discountAmountCop.toLocaleString("es-CO")} COP</span>
                  </div>
                )}
                <div className="flex justify-between text-mute">
                  <span>IVA incluido (19%)</span>
                  <span>${includedIvaCop.toLocaleString("es-CO")} COP</span>
                </div>
                <div className="flex justify-between text-mute">
                  <span>Envío a {city}</span>
                  <span className="font-semibold text-[#047857]">
                    {customerShippingChargeCop === 0
                      ? "Envío gratis ($0 COP)"
                      : `$${customerShippingChargeCop.toLocaleString("es-CO")} COP`}
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 font-bold text-ink">
                  <span>Pagar ahora</span>
                  <span>${amountDueNowCop.toLocaleString("es-CO")} COP</span>
                </div>
                <div className="flex justify-between font-semibold text-[#047857]">
                  <span>Saldo al recibir</span>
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
          {/* Columna Principal del Checkout (1 Columna en Móvil) */}
          <div className="space-y-6 lg:col-span-7">
            {/* Paso 1: Método de Pago (Con Envío Gratis destacado en Pagos Online y Control Contra Entrega) */}
            <section className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink sm:text-lg">
                  1. Elige tu Método de Pago y Envío
                </h2>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
                  🚚 Todo envío que no sea Contra Entrega es GRATIS ($0 COP)
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {/* Opción A: Pago 100% Online con Wompi -> ENVÍO GRATIS */}
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                    paymentChoice === "ONLINE_WOMPI"
                      ? "border-[#047857] bg-emerald-50/60 shadow-xs"
                      : "border-line bg-white hover:border-emerald-700/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentChoice"
                    checked={paymentChoice === "ONLINE_WOMPI"}
                    onChange={() => setPaymentChoice("ONLINE_WOMPI")}
                    className="mt-1 size-4 accent-[#047857]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">
                        Pago en Línea con Wompi Bancolombia
                      </span>
                      <span className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        ENVÍO GRATIS ($0 COP)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-mute">
                      PSE, Nequi, Botón Bancolombia o Tarjetas Débito/Crédito. Ahorras{" "}
                      <strong>
                        ${carrierQuotedShippingCop.toLocaleString("es-CO")} COP
                      </strong>{" "}
                      de envío.
                    </p>
                  </div>
                </label>

                {/* Opción B: Pago 100% Online con Mercado Pago -> ENVÍO GRATIS */}
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                    paymentChoice === "ONLINE_MP"
                      ? "border-[#047857] bg-emerald-50/60 shadow-xs"
                      : "border-line bg-white hover:border-emerald-700/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentChoice"
                    checked={paymentChoice === "ONLINE_MP"}
                    onChange={() => setPaymentChoice("ONLINE_MP")}
                    className="mt-1 size-4 accent-[#047857]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">
                        Pago en Línea con Mercado Pago
                      </span>
                      <span className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        ENVÍO GRATIS ($0 COP)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-mute">
                      Cuenta Mercado Pago, Tarjetas hasta 12 cuotas, PSE o Efecty con envío 100% gratis.
                    </p>
                  </div>
                </label>

                {/* Opción B2: Pagar con Nequi, Llave, DaviPlata o Bancolombia -> ENVÍO GRATIS */}
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                    paymentChoice === "ONLINE_TRANSFER"
                      ? "border-[#047857] bg-emerald-50/60 shadow-xs"
                      : "border-line bg-white hover:border-emerald-700/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentChoice"
                    checked={paymentChoice === "ONLINE_TRANSFER"}
                    onChange={() => setPaymentChoice("ONLINE_TRANSFER")}
                    className="mt-1 size-4 accent-[#047857]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">
                        Pagar con Nequi, Llave, DaviPlata o Bancolombia
                      </span>
                      <span className="rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        ENVÍO GRATIS ($0 COP)
                      </span>
                    </div>

                    {/* Iconos Profesionales de Bancos y Billeteras Colombianas */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {(
                        [
                          {
                            id: "NEQUI",
                            label: "Nequi",
                            pillBg: "bg-[#200020] text-white border-[#DA0081]",
                            icon: (
                              <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none">
                                <rect x="2" y="2" width="20" height="20" rx="5" fill="#DA0081" />
                                <path
                                  d="M7 16V8L12.5 14.5V8M16.5 8V16"
                                  stroke="#FFFFFF"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            ),
                          },
                          {
                            id: "LLAVE_BREB",
                            label: "Llave Bre-B",
                            pillBg: "bg-[#0F172A] text-white border-[#14B8A6]",
                            icon: (
                              <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none">
                                <circle cx="8.5" cy="12" r="4.5" stroke="#2DD4BF" strokeWidth="2.2" />
                                <path
                                  d="M13 12H21M18 12V15.5M20.5 12V14.5"
                                  stroke="#2DD4BF"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                />
                              </svg>
                            ),
                          },
                          {
                            id: "DAVIPLATA",
                            label: "DaviPlata",
                            pillBg: "bg-[#E30613] text-white border-[#B91C1C]",
                            icon: (
                              <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none">
                                <path
                                  d="M12 3L4 9.5V20H20V9.5L12 3Z"
                                  fill="#FFFFFF"
                                  fillOpacity="0.22"
                                  stroke="#FFFFFF"
                                  strokeWidth="2"
                                  strokeLinejoin="round"
                                />
                                <path
                                  d="M9 14.5C9.8 15.8 11 16.5 12.5 16.5C14.2 16.5 15.5 15.2 15.5 13.5C15.5 11.8 14.2 10.5 12.5 10.5H9.5V16.5"
                                  stroke="#FFFFFF"
                                  strokeWidth="1.9"
                                  strokeLinecap="round"
                                />
                              </svg>
                            ),
                          },
                          {
                            id: "BANCOLOMBIA",
                            label: "Bancolombia",
                            pillBg: "bg-[#002C76] text-white border-[#FDDA24]",
                            icon: (
                              <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="none">
                                <rect x="2" y="5" width="20" height="4.5" rx="1.5" fill="#FDDA24" />
                                <rect x="2" y="10.5" width="20" height="4" rx="1.5" fill="#0038A8" />
                                <rect x="2" y="15.5" width="20" height="3.5" rx="1.5" fill="#CE1126" />
                              </svg>
                            ),
                          },
                        ] as const
                      ).map((w) => {
                        const isSelectedWallet =
                          paymentChoice === "ONLINE_TRANSFER" &&
                          transferWalletChoice === w.id;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={(ev) => {
                              ev.preventDefault();
                              setPaymentChoice("ONLINE_TRANSFER");
                              setTransferWalletChoice(w.id);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition-all ${
                              w.pillBg
                            } ${
                              isSelectedWallet
                                ? "ring-2 ring-[#047857] ring-offset-1 scale-[1.03]"
                                : "opacity-90 hover:opacity-100"
                            }`}
                          >
                            {w.icon}
                            <span>{w.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <p className="mt-2 text-xs text-mute">
                      Transfiere al instante por <strong>Nequi</strong>,{" "}
                      <strong>Llave (Bre-B / Transfiya)</strong>, <strong>DaviPlata</strong> o{" "}
                      <strong>Bancolombia</strong> con reserva inmediata de stock y envío 100% gratis.
                    </p>
                  </div>
                </label>

                {/* Opción C: Contra Entrega con Anticipo de Envío ("Paga el envío ahora y los productos al recibir") */}
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                    paymentChoice === "COD_SHIPPING_PREPAID"
                      ? "border-[#047857] bg-emerald-50/60 shadow-xs"
                      : "border-line bg-white hover:border-emerald-700/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentChoice"
                    checked={paymentChoice === "COD_SHIPPING_PREPAID"}
                    onChange={() => {
                      setPaymentChoice("COD_SHIPPING_PREPAID");
                      setSelectedCarrier("COORDINADORA");
                    }}
                    className="mt-1 size-4 accent-[#047857]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-ink">
                        📦 Paga el envío ahora y los productos al recibir
                      </span>
                      <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                        Despacho Prioritario · Coordinadora
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-mute">
                      Pagas ahora solo el envío (
                      <strong>
                        ${carrierQuotedShippingCop.toLocaleString("es-CO")} COP
                      </strong>
                      ) para confirmar tu despacho inmediato y pagas los productos (
                      <strong>${netMerchandise.toLocaleString("es-CO")} COP</strong>) en efectivo al recibir.
                    </p>
                  </div>
                </label>
              </div>
            </section>

            {/* Paso 2: Datos Esenciales de Contacto */}
            <section className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7">
              <h2 className="text-base font-bold text-ink sm:text-lg">
                2. Tus Datos de Contacto
              </h2>
              <p className="mt-0.5 text-xs text-mute">
                Compra rápida como invitado sin necesidad de crear contraseña.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="co-firstName"
                    className="block text-xs font-semibold text-ink"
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-ink focus:outline-none ${
                      fieldErrors.firstName
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-bone/30 focus:border-[#047857] focus:bg-white"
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
                    className="block text-xs font-semibold text-ink"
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-ink focus:outline-none ${
                      fieldErrors.lastName
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-bone/30 focus:border-[#047857] focus:bg-white"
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
                    className="block text-xs font-semibold text-ink"
                  >
                    Celular / WhatsApp en Colombia *
                  </label>
                  <input
                    id="co-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      clearFieldError("phone");
                    }}
                    placeholder="310 123 4567"
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-ink focus:outline-none ${
                      fieldErrors.phone
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-bone/30 focus:border-[#047857] focus:bg-white"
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
                    className="block text-xs font-semibold text-ink"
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-ink focus:outline-none ${
                      fieldErrors.email
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-bone/30 focus:border-[#047857] focus:bg-white"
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
                    className="block text-xs font-semibold text-ink"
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
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/30 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none"
                  >
                    <option value="CC">Cédula de Ciudadanía (CC)</option>
                    <option value="NIT">NIT Empresarial</option>
                    <option value="CE">Cédula de Extranjería (CE)</option>
                    <option value="Pasaporte">Pasaporte</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="co-docNumber"
                    className="block text-xs font-semibold text-ink"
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-ink focus:outline-none ${
                      fieldErrors.documentNumber
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-bone/30 focus:border-[#047857] focus:bg-white"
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
                      className="block text-xs font-semibold text-ink"
                    >
                      Razón social de la empresa
                    </label>
                    <input
                      id="co-company"
                      type="text"
                      autoComplete="organization"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Ej. Inversiones Gastronómicas S.A.S."
                      className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/30 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </section>

            {/* Paso 3: Dirección de Entrega en Colombia */}
            <section className="rounded-2xl border border-line bg-white p-5 shadow-2xs sm:p-7">
              <h2 className="text-base font-bold text-ink sm:text-lg">
                3. Dirección de Entrega en Colombia
              </h2>
              <p className="mt-0.5 text-xs text-mute">
                Selecciona tu departamento y municipio para calcular el tiempo de entrega desde nuestra bodega más cercana.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="co-department"
                    className="block text-xs font-semibold text-ink"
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
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/30 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none"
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
                    className="block text-xs font-semibold text-ink"
                  >
                    Municipio / Ciudad *
                  </label>
                  <select
                    id="co-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/30 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none"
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
                    className="block text-xs font-semibold text-ink"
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
                    className={`mt-1.5 h-12 w-full rounded-xl border px-3.5 text-base text-ink focus:outline-none ${
                      fieldErrors.addressLine1
                        ? "border-red-500 bg-red-50/40"
                        : "border-line bg-bone/30 focus:border-[#047857] focus:bg-white"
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
                    className="block text-xs font-semibold text-ink"
                  >
                    Barrio / Sector
                  </label>
                  <input
                    id="co-neighborhood"
                    type="text"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="Ej. Chicó / El Poblado"
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/30 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="co-notes"
                    className="block text-xs font-semibold text-ink"
                  >
                    Referencia o indicación de entrega
                  </label>
                  <input
                    id="co-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Dejar en portería / Casa portón blanco"
                    className="mt-1.5 h-12 w-full rounded-xl border border-line bg-bone/30 px-3.5 text-base text-ink focus:border-[#047857] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Resumen del Método de Envío Aplicado (Sin opciones de envío cobradas en Pago Online) */}
              <div className="mt-5 rounded-2xl border border-emerald-700/20 bg-emerald-50/60 p-4 text-xs">
                {isFullPrepaidOnline ? (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#047857]">
                        ✓ Envío Gratis Aplicado Automáticamente ($0 COP)
                      </p>
                      <p className="mt-0.5 text-mute">
                        Por elegir pago 100% en línea, tu envío asegurado a {city} (
                        {selectedQuote?.estimatedDaysMin ?? 1}–
                        {selectedQuote?.estimatedDaysMax ?? 3} días hábiles) es totalmente gratis.
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#047857] px-3 py-1 font-mono text-xs font-bold text-white">
                      Envío gratis
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-ink">
                        🚚 Transportadora Contra Entrega: Coordinadora Mercantil
                      </p>
                      <p className="mt-0.5 text-mute">
                        Tarifa oficial de envío y recaudo a {city}:{" "}
                        <strong>
                          ${customerShippingChargeCop.toLocaleString("es-CO")} COP
                        </strong>{" "}
                        (Entrega estimada {selectedQuote?.estimatedDaysMin ?? 1}–
                        {selectedQuote?.estimatedDaysMax ?? 3} días hábiles).
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-ink">
                      ${customerShippingChargeCop.toLocaleString("es-CO")} COP
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center gap-2.5 text-xs text-mute">
                <input
                  id="marketing-consent"
                  type="checkbox"
                  checked={marketingConsent}
                  onChange={(e) => setMarketingConsent(e.target.checked)}
                  className="size-4 accent-[#047857]"
                />
                <label htmlFor="marketing-consent">
                  Enviarme notificaciones del estado de mi pedido y guía de rastreo por correo electrónico.
                </label>
              </div>
            </section>
          </div>

          {/* Columna Lateral de Resumen del Pedido y Desglose Financiero */}
          <aside className="rounded-2xl border border-line bg-white p-5 shadow-xs sm:p-7 lg:sticky lg:top-24 lg:col-span-5">
            <h2 className="text-base font-bold text-ink sm:text-lg">
              Resumen de tu Pedido
            </h2>

            <ul className="mt-4 divide-y divide-line border-y border-line">
              {cart.lines.map((line) => (
                <li key={line.id} className="flex items-center gap-3 py-3">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-line bg-bone/50">
                    {line.merchandise.image && (
                      <Image
                        src={line.merchandise.image.url}
                        alt={line.merchandise.product.title}
                        fill
                        sizes="56px"
                        className="object-contain p-1.5"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-semibold text-ink">
                      {line.merchandise.product.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-mute">
                      {line.merchandise.title} · Cant: {line.quantity}
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-xs font-semibold tabular-nums text-ink">
                    {formatMoney(line.cost.totalAmount)}
                  </p>
                </li>
              ))}
            </ul>

            {/* Código de Descuento */}
            <div className="mt-4">
              <label className="block text-xs font-semibold text-ink">
                Código promocional
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="Ej. AGUAPURA10"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-bone/40 px-3 text-base uppercase text-ink focus:border-[#047857] focus:outline-none sm:text-xs"
                />
                <button
                  type="button"
                  onClick={() => setAppliedDiscountCode(discountInput.trim())}
                  className="btn btn-ghost min-h-10 shrink-0 px-4 text-xs"
                >
                  Aplicar
                </button>
              </div>
              {discountError && (
                <p className="mt-1 text-xs text-red-600">{discountError}</p>
              )}
              {discountTitle && !discountError && (
                <p className="mt-1 text-xs font-semibold text-[#047857]">
                  ✓ {discountTitle} (-${discountAmountCop.toLocaleString("es-CO")} COP)
                </p>
              )}
            </div>

            {/* Desglose Claro: Productos, Descuento, IVA, Envío, Valor a pagar ahora y Saldo al recibir */}
            <div className="mt-5 space-y-2.5 border-t border-line pt-4 text-xs sm:text-sm">
              <div className="flex justify-between text-mute">
                <span>Subtotal productos ({cart.totalQuantity})</span>
                <span className="font-mono tabular-nums text-ink">
                  ${subtotalCop.toLocaleString("es-CO")} COP
                </span>
              </div>

              {discountAmountCop > 0 && (
                <div className="flex justify-between font-medium text-[#047857]">
                  <span>Descuento ({appliedDiscountCode})</span>
                  <span className="font-mono tabular-nums">
                    -${discountAmountCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
              )}

              <div className="flex justify-between text-[11px] text-mute">
                <span>Impuestos aplicables (IVA 19% incluido)</span>
                <span className="font-mono tabular-nums">
                  ${includedIvaCop.toLocaleString("es-CO")} COP
                </span>
              </div>

              <div className="flex justify-between text-mute">
                <span>
                  Envío ({isFullPrepaidOnline ? "Pago en línea" : "Coordinadora COD"})
                </span>
                <span className="font-mono font-semibold tabular-nums text-[#047857]">
                  {customerShippingChargeCop === 0
                    ? "Envío gratis"
                    : `$${customerShippingChargeCop.toLocaleString("es-CO")} COP`}
                </span>
              </div>

              <div className="flex items-baseline justify-between border-t border-line pt-3 text-base font-bold text-ink">
                <span>Total del pedido</span>
                <span className="font-mono tabular-nums">
                  ${totalCop.toLocaleString("es-CO")} COP
                </span>
              </div>

              {/* Caja destacada de Pagar Ahora vs Saldo Pendiente al Recibir */}
              <div className="mt-3 space-y-1.5 rounded-xl border border-emerald-700/25 bg-emerald-50/70 p-3.5 text-xs">
                <div className="flex items-center justify-between font-bold text-ink">
                  <span>Valor a pagar ahora (Online)</span>
                  <span className="font-mono text-sm text-[#047857]">
                    ${amountDueNowCop.toLocaleString("es-CO")} COP
                  </span>
                </div>
                <div className="flex items-center justify-between font-semibold text-mute">
                  <span>Saldo pendiente al recibir en casa</span>
                  <span className="font-mono text-sm text-ink">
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

            <button
              type="submit"
              disabled={isPending}
              className="btn mt-5 w-full bg-[#047857] py-3.5 text-sm font-bold text-white shadow-md hover:bg-[#065f46] disabled:opacity-50"
            >
              {isPending
                ? "Procesando tu pedido de forma segura…"
                : isFullPrepaidOnline
                  ? `Pagar Ahora con Envío Gratis · $${amountDueNowCop.toLocaleString("es-CO")} COP`
                  : isCodShippingPrepaid
                    ? `Pagar Envío Ahora ($${amountDueNowCop.toLocaleString("es-CO")} COP) y Productos al Recibir`
                    : `Confirmar Pedido Contra Entrega · $${totalCop.toLocaleString("es-CO")} COP`}
            </button>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] text-mute">
              <VerifiedBadgeIcon size={13} className="text-[#047857]" />
              <span>
                Transacción protegida · {site.legalName} (NIT {site.nit})
              </span>
            </div>
          </aside>

          {/* Barra Inferior Fija para Móvil con Safe-Area y Sin Superposición de WhatsApp */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2.5 shadow-2xl backdrop-blur-md lg:hidden">
            <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                  {isFullPrepaidOnline
                    ? "Pagar ahora · Envío gratis"
                    : isCodShippingPrepaid
                      ? `Pagar envío ahora · Saldo $${remainingBalanceOnDeliveryCop.toLocaleString("es-CO")}`
                      : "Pagar al recibir en casa"}
                </span>
                <span className="font-mono text-base font-bold text-ink">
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
                className="btn min-h-11 shrink-0 bg-[#047857] px-5 text-xs font-bold text-white hover:bg-[#065f46] disabled:opacity-50"
              >
                {isPending
                  ? "Procesando…"
                  : isFullPrepaidOnline
                    ? "Pagar con Envío Gratis"
                    : isCodShippingPrepaid
                      ? "Pagar Envío Ahora"
                      : "Confirmar Pedido"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
