"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  completeAdminStep2TotpLoginAction,
  confirmAdminMfaReenrollmentAction,
  type getAdminDashboardSnapshotAction,
  prepareAdminTotpQrWithPinAction,
  verifyAdminPasswordStep1Action,
} from "@/app/actions/commerce";
import {
  type AdminSection,
  EnterpriseAdminClient,
} from "@/components/admin/EnterpriseAdminClient";
import { site } from "@/lib/utils/site";

type Snapshot = Awaited<ReturnType<typeof getAdminDashboardSnapshotAction>>;

export function AdminLoginGate({
  hostAllowed,
  hostBlockedReason,
  initialSection = "dashboard",
  returnToPath,
}: {
  hostAllowed: boolean;
  hostBlockedReason: string | null;
  initialSection?: AdminSection;
  returnToPath?: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showSecrets, setShowSecrets] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [step2State, setStep2State] = useState<null | {
    mode: "VERIFY_TOTP";
    email: string;
    name: string;
    role: string;
    totpEnrolled: boolean;
  }>(null);

  const [reenrollState, setReenrollState] = useState<null | {
    email: string;
    name: string;
    qrSvgDataUri: string;
    otpauthUri: string;
    manualSecret: string;
    notice: string;
  }>(null);

  const [oneTimeRecoveryCodes, setOneTimeRecoveryCodes] = useState<string[] | null>(null);
  const [pendingSnapshotAfterCodes, setPendingSnapshotAfterCodes] =
    useState<Snapshot | null>(null);

  const [secondFactorInput, setSecondFactorInput] = useState("");
  const [onboardingPinInput, setOnboardingPinInput] = useState("");
  const [newTotpConfirmInput, setNewTotpConfirmInput] = useState("");
  const [authenticatedSnapshot, setAuthenticatedSnapshot] =
    useState<Snapshot | null>(null);

  const completeNavigationAfterAuth = (snap: Snapshot) => {
    const safeInternalReturn =
      returnToPath &&
      returnToPath.startsWith("/admin") &&
      !returnToPath.startsWith("//")
        ? returnToPath
        : null;
    if (safeInternalReturn) {
      router.push(safeInternalReturn);
      router.refresh();
      return;
    }
    setAuthenticatedSnapshot(snap);
    router.refresh();
  };

  if (authenticatedSnapshot) {
    return (
      <EnterpriseAdminClient
        initialSnapshot={authenticatedSnapshot}
        initialSection={initialSection}
      />
    );
  }

  if (!hostAllowed) {
    return (
      <div
        data-admin-view="true"
        className="flex min-h-dvh items-center justify-center bg-[#192B46] px-4 text-white"
      >
        <div className="max-w-lg rounded-2xl border border-red-500/40 bg-[#111E33] p-8 text-center shadow-2xl">
          <div className="mx-auto inline-flex rounded-full bg-red-500/20 px-3.5 py-1 font-mono text-xs font-bold text-red-300">
            403 · AISLAMIENTO DE INSTANCIA ACTIVO
          </div>
          <h1 className="mt-4 text-xl font-bold !text-white">
            Panel Administrativo de Samba Pet Aislado en este Dominio Público
          </h1>
          <p className="mt-3 text-xs leading-relaxed text-slate-300 sm:text-sm">
            {hostBlockedReason}
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="inline-block rounded-xl bg-[#B94417] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#963510]"
            >
              ← Volver a la tienda Samba Pet
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // One-time display of 8 personal SPET-XXXXX-XXXXX recovery codes right after initial enrollment or recovery re-enrollment
  if (oneTimeRecoveryCodes && pendingSnapshotAfterCodes) {
    return (
      <div
        data-admin-view="true"
        className="flex min-h-dvh items-center justify-center bg-[#192B46] px-4 py-8 text-white"
      >
        <div className="w-full max-w-lg rounded-2xl border border-[#E2A856]/40 bg-[#111E33] p-7 shadow-2xl sm:p-8">
          <span className="rounded bg-[#E2A856]/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#E2A856]">
            MICROSOFT AUTHENTICATOR ACTIVADO · GUARDA TUS 8 CÓDIGOS SPET-
          </span>
          <h2 className="mt-3 text-lg font-bold !text-white">
            Tus 8 Códigos Personales de Recuperación (Se muestran una sola vez)
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Guárdalos en un lugar seguro. Cada código es de un solo uso, invalida los códigos anteriores y solo permite revincular un nuevo Microsoft Authenticator si cambias o pierdes tu teléfono.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-white/15 bg-[#192B46] p-3.5 font-mono text-xs font-bold text-[#E2A856]">
            {oneTimeRecoveryCodes.map((c) => (
              <div key={c} className="rounded bg-[#111E33] px-2.5 py-1.5 text-center">
                {c}
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              const snap = pendingSnapshotAfterCodes;
              setOneTimeRecoveryCodes(null);
              setPendingSnapshotAfterCodes(null);
              completeNavigationAfterAuth(snap);
            }}
            className="mt-5 w-full rounded-xl bg-[#B94417] px-4 py-3 text-xs font-bold text-white hover:bg-[#963510]"
          >
            ✓ Ya guardé mis 8 códigos SPET- · Entrar a Samba Pet Admin
          </button>
        </div>
      </div>
    );
  }

  // Restricted QR Linking / Re-enrollment step (after onboarding PIN on un-enrolled account, or after SPET- recovery code)
  if (reenrollState) {
    const handleConfirmNewTotp = (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      startTransition(async () => {
        try {
          const res = await confirmAdminMfaReenrollmentAction({
            email: reenrollState.email,
            password: password.trim(),
            totpCode: newTotpConfirmInput.trim(),
          });
          if (!res.ok) {
            setError(res.error);
          } else {
            setReenrollState(null);
            setOneTimeRecoveryCodes(res.recoveryCodesPlainOneTime);
            setPendingSnapshotAfterCodes(res.snapshot);
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Error confirmando el nuevo código de Microsoft Authenticator.",
          );
        }
      });
    };

    return (
      <div
        data-admin-view="true"
        className="flex min-h-dvh items-center justify-center bg-[#192B46] px-4 py-8 text-white"
      >
        <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#111E33] p-7 shadow-2xl sm:p-8">
          <span className="rounded bg-[#E2A856]/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#E2A856]">
            VINCULACIÓN INDIVIDUAL · MICROSOFT AUTHENTICATOR SAMBA PET
          </span>
          <h2 className="mt-3 text-lg font-bold !text-white">
            Escanea tu Código QR Personal en Microsoft Authenticator
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            {reenrollState.notice}
          </p>

          <div className="mt-4 flex flex-col items-center gap-3 rounded-xl border border-white/15 bg-[#192B46] p-4">
            {/* Local SVG QR generated in memory without external network calls */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={reenrollState.qrSvgDataUri}
              alt="Código QR local Microsoft Authenticator Samba Pet"
              width={184}
              height={184}
              className="rounded-xl bg-white p-2"
            />
            <a
              href={reenrollState.otpauthUri}
              className="inline-flex items-center justify-center rounded-xl bg-[#B94417] px-4 py-2 text-xs font-bold text-white hover:bg-[#963510]"
            >
              📲 Abrir en Microsoft Authenticator
            </a>
            <div className="w-full rounded-lg bg-[#111E33] p-2.5 text-center">
              <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                Clave manual Base32 (Emisor: Samba Pet)
              </span>
              <code className="mt-1 block break-all font-mono text-xs font-bold text-[#E2A856]">
                {reenrollState.manualSecret}
              </code>
            </div>
          </div>

          <form onSubmit={handleConfirmNewTotp} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="admin-confirm-new-totp"
                className="block text-xs font-semibold text-[#E2A856]"
              >
                Ingresa el código de 6 dígitos que muestra Microsoft Authenticator *
              </label>
              <input
                id="admin-confirm-new-totp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                autoFocus
                maxLength={6}
                value={newTotpConfirmInput}
                onChange={(e) => setNewTotpConfirmInput(e.target.value.replace(/\D+/g, ""))}
                className="mt-1.5 w-full rounded-xl border border-[#E2A856]/50 bg-[#192B46] px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.25em] text-white focus:border-[#B94417] focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setReenrollState(null);
                  setNewTotpConfirmInput("");
                  setError(null);
                }}
                className="rounded-xl border border-white/20 bg-[#192B46] px-4 py-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="flex-1 rounded-xl bg-[#B94417] px-4 py-3 text-xs font-bold text-white hover:bg-[#963510] disabled:opacity-60"
              >
                {isPending ? "Activando Factor..." : "✓ Confirmar Código y Activar Authenticator"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (step2State) {
    const handleStep2Submit = (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      startTransition(async () => {
        try {
          const res = await completeAdminStep2TotpLoginAction({
            email: step2State.email,
            password: password.trim(),
            totpCode: secondFactorInput.trim(),
            proposedSecret: undefined,
            isFirstEnrollment: false,
          });
          if (!res.ok) {
            setError(res.error);
          } else if ("qrSvgDataUri" in res && res.requiresTotpReenrollment) {
            setReenrollState({
              email: step2State.email,
              name: step2State.name,
              qrSvgDataUri: res.qrSvgDataUri,
              otpauthUri: res.otpauthUri,
              manualSecret: res.manualSecret,
              notice: res.message,
            });
          } else if ("snapshot" in res) {
            completeNavigationAfterAuth(res.snapshot);
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Error verificando el segundo factor de seguridad.",
          );
        }
      });
    };

    const handlePrepareInitialQr = (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      startTransition(async () => {
        try {
          const res = await prepareAdminTotpQrWithPinAction({
            email: step2State.email,
            password: password.trim(),
            securityPin: onboardingPinInput.trim(),
          });
          if (!res.ok) {
            setError(res.error);
          } else {
            setReenrollState({
              email: step2State.email,
              name: step2State.name,
              qrSvgDataUri: res.qrSvgDataUri,
              otpauthUri: res.otpauthUri,
              manualSecret: res.manualSecret,
              notice:
                "Escanea este código QR personal en tu Microsoft Authenticator (o ábrelo directo en tu teléfono) y confirma el código de 6 dígitos para activar tu acceso individual.",
            });
          }
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Error preparando vinculación inicial.",
          );
        }
      });
    };

    return (
      <div
        data-admin-view="true"
        className="flex min-h-dvh items-center justify-center bg-[#192B46] px-4 text-white"
      >
        <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#111E33] p-7 shadow-2xl sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded bg-[#E2A856]/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#E2A856]">
              PASO 2 DE 2 · VERIFICACIÓN 2FA MICROSOFT AUTHENTICATOR
            </span>
            <span className="font-mono text-[11px] text-slate-300">
              {step2State.email} ({step2State.role})
            </span>
          </div>

          {step2State.totpEnrolled ? (
            <>
              <div className="mt-4">
                <h2 className="text-lg font-bold !text-white">
                  Ingresa tu Código de Microsoft Authenticator
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Para entrar a <strong>{site.legalName}</strong> como{" "}
                  <strong>{step2State.name}</strong>, escribe el{" "}
                  <strong>código TOTP de 6 dígitos</strong> de tu Microsoft Authenticator (o un{" "}
                  <strong>código personal de recuperación SPET-XXXXX-XXXXX</strong> para revincular tu teléfono).
                </p>
              </div>

              <form onSubmit={handleStep2Submit} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="admin-step2-factor"
                    className="block text-xs font-semibold text-[#E2A856]"
                  >
                    Código TOTP (6 dígitos) o Código de Recuperación (SPET-...) *
                  </label>
                  <input
                    id="admin-step2-factor"
                    type="text"
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    maxLength={24}
                    value={secondFactorInput}
                    onChange={(e) => setSecondFactorInput(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#E2A856]/50 bg-[#192B46] px-4 py-3 text-center font-mono text-base font-bold tracking-[0.16em] text-white focus:border-[#B94417] focus:outline-none"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200"
                  >
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep2State(null);
                      setSecondFactorInput("");
                      setError(null);
                    }}
                    className="rounded-xl border border-white/20 bg-[#192B46] px-4 py-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    ← Volver al Paso 1
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="flex-1 rounded-xl bg-[#B94417] px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-[#963510] disabled:opacity-60"
                  >
                    {isPending
                      ? "Verificando Authenticator..."
                      : "✓ Verificar y Entrar a Samba Pet Admin"}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="mt-4">
                <h2 className="text-lg font-bold !text-white">
                  Activa tu Microsoft Authenticator Personal
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Tu cuenta <strong>{step2State.email}</strong> aún no tiene vinculado su propio Microsoft Authenticator. Ingresa el PIN de activación inicial únicamente para generar tu código QR individual (el acceso al panel exige confirmar primero tu Authenticator).
                </p>
              </div>

              <form onSubmit={handlePrepareInitialQr} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="admin-step2-onboarding-pin"
                    className="block text-xs font-semibold text-[#E2A856]"
                  >
                    PIN de Vinculación Inicial *
                  </label>
                  <input
                    id="admin-step2-onboarding-pin"
                    type="password"
                    required
                    autoFocus
                    maxLength={16}
                    value={onboardingPinInput}
                    onChange={(e) => setOnboardingPinInput(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#E2A856]/50 bg-[#192B46] px-4 py-3 text-center font-mono text-base font-bold tracking-[0.18em] text-white focus:border-[#B94417] focus:outline-none"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200"
                  >
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep2State(null);
                      setOnboardingPinInput("");
                      setError(null);
                    }}
                    className="rounded-xl border border-white/20 bg-[#192B46] px-4 py-3 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    ← Volver al Paso 1
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="flex-1 rounded-xl bg-[#B94417] px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-[#963510] disabled:opacity-60"
                  >
                    {isPending
                      ? "Generando QR Seguro..."
                      : "📲 Vincular Microsoft Authenticator →"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  const handleStep1Submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await verifyAdminPasswordStep1Action({
          email: email.trim(),
          password: password.trim(),
        });
        if (!res.ok) {
          setError(res.error);
        } else {
          setStep2State({
            mode: "VERIFY_TOTP",
            email: res.email,
            name: res.name,
            role: res.role,
            totpEnrolled: res.totpEnrolled,
          });
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Error conectando con el servidor de autenticación.",
        );
      }
    });
  };

  return (
    <div
      data-admin-view="true"
      className="flex min-h-dvh items-center justify-center bg-[#192B46] px-4 text-white"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#111E33] p-7 shadow-2xl sm:p-9">
        <div className="mb-4 flex items-center justify-between border-b border-white/15 pb-3.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#192B46] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            ← Volver a la tienda Samba Pet
          </Link>
          <span className="font-mono text-[11px] text-[#E2A856]">
            ZERO-TRUST 2FA
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-white p-1">
            <Image
              src={site.logo}
              alt="Logo oficial Samba Pet"
              width={44}
              height={44}
              className="h-full w-full object-contain"
            />
          </span>
          <div>
            <span className="rounded bg-[#E2A856]/20 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#E2A856]">
              PASO 1 DE 2 · ZERO-TRUST 2FA
            </span>
            <h1 className="mt-1 text-xl font-bold tracking-tight !text-white">
              Samba Pet Admin
            </h1>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-300">
          Gestión de alimentos para perros, inventario unificado (unidad/caja), pedidos, distribuidores y notificaciones de{" "}
          <strong>{site.legalName}</strong> (NIT {site.nit}).
        </p>

        <form onSubmit={handleStep1Submit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="admin-step1-email"
              className="block text-xs font-medium text-slate-200"
            >
              1. Correo Corporativo Autorizado
            </label>
            <input
              id="admin-step1-email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2.5 text-xs text-white focus:border-[#B94417] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="admin-step1-password"
                className="block text-xs font-medium text-slate-200"
              >
                2. Contraseña Personal
              </label>
              <button
                type="button"
                onClick={() => setShowSecrets((v) => !v)}
                className="text-[11px] font-medium text-[#E2A856] hover:underline"
              >
                {showSecrets ? "Ocultar" : "Mostrar contraseña"}
              </button>
            </div>
            <input
              id="admin-step1-password"
              type={showSecrets ? "text" : "password"}
              required
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#192B46] px-3.5 py-2.5 text-xs text-white focus:border-[#B94417] focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="w-full rounded-xl bg-[#B94417] py-3 text-xs font-bold text-white transition-colors hover:bg-[#963510] disabled:opacity-60"
          >
            {isPending
              ? "Verificando Credenciales..."
              : "Continuar al Paso 2 (Microsoft Authenticator) →"}
          </button>
        </form>
      </div>
    </div>
  );
}
