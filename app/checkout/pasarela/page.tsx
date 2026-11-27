"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { executeSandboxWompiTransactionAction } from "@/app/actions/commerce";
import { site } from "@/lib/utils/site";

const COLOMBIAN_BANKS = [
  "Bancolombia",
  "Nequi",
  "Davivienda / DaviPlata",
  "Banco de Bogotá",
  "BBVA Colombia",
  "Scotiabank Colpatria",
  "Banco de Occidente",
  "Nu Colombia",
  "Lulo Bank",
];

function PasarelaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const orderId = searchParams.get("orderId") ?? "";
  const orderNumber = searchParams.get("orderNumber") ?? "ORD-2026-000001";
  const provider = (searchParams.get("provider") ?? "WOMPI") as
    | "WOMPI"
    | "MERCADO_PAGO"
    | "MANUAL_TRANSFER";
  const amountCop = Number(searchParams.get("amount") ?? "0");
  const reference = searchParams.get("reference") ?? "WMP-REF-001";
  const sig = searchParams.get("sig") ?? "";
  const token = searchParams.get("token") ?? "";

  const [method, setMethod] = useState<"PSE" | "CARD" | "NEQUI" | "BANCOLOMBIA">("PSE");
  const [selectedBank, setSelectedBank] = useState(COLOMBIAN_BANKS[0]);
  const [personType, setPersonType] = useState<"NATURAL" | "JURIDICA">("NATURAL");
  const [nequiPhone, setNequiPhone] = useState("3155894782");
  const [cardHolder, setCardHolder] = useState("TITULAR SAMBA PET");
  const [cardLast4, setCardLast4] = useState("4242");
  const [installments, setInstallments] = useState("1");

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const executePaymentWebhook = async (
    status: "APPROVED" | "DECLINED" | "EXPIRED",
  ) => {
    setProcessing(true);
    setError(null);
    try {
      const data = await executeSandboxWompiTransactionAction({
        orderId,
        reference,
        method,
        status,
      });

      if (!data.ok) {
        setError(data.error ?? "No se pudo procesar la confirmación de pago.");
        setProcessing(false);
        return;
      }

      if (status === "DECLINED" || status === "EXPIRED") {
        setError(
          status === "EXPIRED"
            ? "La transacción ha expirado. La reserva de inventario de Samba Pet ha sido liberada automáticamente de regreso a Disponible."
            : "La transacción fue rechazada por la entidad financiera. La reserva de inventario de Samba Pet ha sido liberada automáticamente de regreso a Disponible.",
        );
        setProcessing(false);
        return;
      }

      router.push(
        `/rastrear?orden=${encodeURIComponent(orderNumber)}&token=${encodeURIComponent(token)}`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error de red al conectar con el webhook de pagos.",
      );
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#192B46] pb-24 pt-[calc(var(--header-h)+2.5rem)] text-white">
      <div className="container-x max-w-3xl">
        <div className="overflow-hidden rounded-3xl border border-white/15 bg-[#111E33] shadow-2xl">
          {/* Cabecera Oficial de Pasarela Sandbox de Samba Pet */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 bg-[#192B46] px-6 py-5 sm:px-8">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-1">
                <Image
                  src={site.logo}
                  alt="Logo Samba Pet"
                  width={40}
                  height={40}
                  className="h-full w-full object-contain"
                />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#E2A856]/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#E2A856]">
                    PASARELA SANDBOX · BENEFICIARIO: {site.legalName}
                  </span>
                  <span className="font-mono text-xs text-slate-300">
                    {provider === "MERCADO_PAGO"
                      ? "Mercado Pago Checkout Pro"
                      : "Wompi Bancolombia · Web Checkout"}
                  </span>
                </div>
                <h1 className="mt-1 text-lg font-bold text-white sm:text-xl">
                  Pago Seguro Samba Pet · Pedido {orderNumber}
                </h1>
              </div>
            </div>

            <div className="text-right">
              <span className="block text-[10px] uppercase tracking-wider text-slate-300">
                Total a Pagar (COP)
              </span>
              <span className="font-mono text-2xl font-extrabold text-[#E2A856]">
                ${amountCop.toLocaleString("es-CO")} COP
              </span>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            <div className="rounded-xl border border-white/15 bg-[#192B46]/60 p-3.5 font-mono text-[11px] text-slate-300">
              <div>
                Comercio Beneficiario: <strong className="text-white">{site.legalName} (NIT {site.nit})</strong>
              </div>
              <div className="mt-0.5">
                Referencia de Pago: <strong className="text-white">{reference}</strong>
              </div>
              <div className="mt-0.5 truncate">
                Firma SHA-256 Integridad: <span className="text-[#E2A856]">{sig || "verificada"}</span>
              </div>
            </div>

            {/* Selector de medio de pago colombiano */}
            <div className="mt-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Selecciona tu medio de pago en Colombia
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(
                  [
                    { id: "PSE", label: "PSE · Bancos", sub: "Débito inmediato ACH" },
                    { id: "NEQUI", label: "Nequi", sub: "Notificación Push" },
                    { id: "BANCOLOMBIA", label: "Botón Bancolombia", sub: "App / Sucursal Virtual" },
                    { id: "CARD", label: "Tarjeta Crédito/Débito", sub: "Visa, Mastercard, Amex" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMethod(m.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      method === m.id
                        ? "border-[#E2A856] bg-[#B94417] text-white"
                        : "border-white/15 bg-[#192B46]/50 text-slate-300 hover:border-white/35"
                    }`}
                  >
                    <div className="text-xs font-bold text-white">{m.label}</div>
                    <div className="mt-0.5 text-[10px] text-white/80">{m.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Formulario específico según el medio elegido */}
            <div className="mt-6 rounded-2xl border border-white/15 bg-[#192B46]/40 p-5">
              {method === "PSE" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-200">
                      Selecciona tu Entidad Financiera (ACH Colombia)
                    </label>
                    <select
                      value={selectedBank}
                      onChange={(e) => setSelectedBank(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2.5 text-xs text-white"
                    >
                      {COLOMBIAN_BANKS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-200">
                      Tipo de Persona
                    </label>
                    <select
                      value={personType}
                      onChange={(e) => setPersonType(e.target.value as "NATURAL" | "JURIDICA")}
                      className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2.5 text-xs text-white"
                    >
                      <option value="NATURAL">Persona Natural (Cédula)</option>
                      <option value="JURIDICA">Persona Jurídica / Empresa (NIT)</option>
                    </select>
                  </div>
                </div>
              )}

              {method === "NEQUI" && (
                <div>
                  <label className="block text-xs font-medium text-slate-200">
                    Número de Celular Nequi (10 dígitos)
                  </label>
                  <input
                    value={nequiPhone}
                    onChange={(e) => setNequiPhone(e.target.value)}
                    placeholder="3155894782"
                    className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2.5 font-mono text-xs text-white"
                  />
                  <p className="mt-2 text-[11px] text-slate-300">
                    Se enviará confirmación inmediata al webhook criptográfico de {site.legalName}.
                  </p>
                </div>
              )}

              {method === "BANCOLOMBIA" && (
                <div className="text-xs text-slate-200">
                  <p className="font-semibold text-white">
                    Transferencia Directa Botón Bancolombia / QR Bancolombia
                  </p>
                  <p className="mt-1 text-slate-300">
                    Convenio recaudador verificado: <strong>{site.legalName} (NIT {site.nit})</strong>. Sin costo adicional para cuentas de ahorro o corriente.
                  </p>
                </div>
              )}

              {method === "CARD" && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-200">
                      Nombre en la Tarjeta
                    </label>
                    <input
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-200">
                      Últimos 4 dígitos (Tokenizado PCI-DSS)
                    </label>
                    <input
                      maxLength={4}
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-200">
                      Número de Cuotas
                    </label>
                    <select
                      value={installments}
                      onChange={(e) => setInstallments(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2 text-xs text-white"
                    >
                      <option value="1">1 cuota (Sin intereses)</option>
                      <option value="3">3 cuotas</option>
                      <option value="6">6 cuotas</option>
                      <option value="12">12 cuotas</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-500/40 bg-red-950/60 p-4 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            {/* Botones de Acción de la Pasarela Sandbox */}
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                disabled={processing || !orderId}
                onClick={() => executePaymentWebhook("APPROVED")}
                className="rounded-xl bg-[#B94417] px-5 py-3.5 text-xs font-bold text-white shadow-lg transition-colors hover:bg-[#963510] disabled:opacity-50 sm:text-sm"
              >
                {processing
                  ? "Verificando Webhook..."
                  : `✓ Aprobar Pago ($${amountCop.toLocaleString("es-CO")})`}
              </button>

              <button
                type="button"
                disabled={processing || !orderId}
                onClick={() => executePaymentWebhook("DECLINED")}
                className="rounded-xl border border-red-500/40 bg-red-950/40 px-5 py-3.5 text-xs font-bold text-red-200 transition-colors hover:bg-red-900/50 disabled:opacity-50"
              >
                ✕ Rechazar Pago (DECLINED)
              </button>

              <button
                type="button"
                disabled={processing || !orderId}
                onClick={() => executePaymentWebhook("EXPIRED")}
                className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-5 py-3.5 text-xs font-bold text-amber-200 transition-colors hover:bg-amber-900/50 disabled:opacity-50"
              >
                ⏱ Expirar Sesión (EXPIRED)
              </button>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-white/15 pt-4 text-[11px] text-slate-300">
              <span>
                Webhook destino: <code className="font-mono">POST /api/v1/webhooks/payments</code>
              </span>
              <Link href="/checkout" className="text-[#E2A856] hover:underline">
                ← Volver al Checkout Samba Pet
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PasarelaPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#192B46] pt-32 text-center text-sm text-slate-200">
          Conectando con pasarela de pagos segura de Samba Pet...
        </div>
      }
    >
      <PasarelaContent />
    </Suspense>
  );
}
