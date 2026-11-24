"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  completeAdminStep2TotpLoginAction,
  type getAdminDashboardSnapshotAction,
  verifyAdminPasswordStep1Action,
} from "@/app/actions/commerce";
import {
  type AdminSection,
  EnterpriseAdminClient,
} from "@/components/admin/EnterpriseAdminClient";
import { generateLocalQrSvgDataUri } from "@/lib/commerce/qr-svg";

type Snapshot = Awaited<ReturnType<typeof getAdminDashboardSnapshotAction>>;

export function AdminLoginGate({
  hostAllowed,
  hostBlockedReason,
  initialSection = "dashboard",
}: {
  hostAllowed: boolean;
  hostBlockedReason: string | null;
  initialSection?: AdminSection;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showSecrets, setShowSecrets] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // 2-Step Verification State
  const [step2State, setStep2State] = useState<
    | null
    | {
        mode: "ENROLL_TOTP";
        email: string;
        name: string;
        role: string;
        secret: string;
        otpauthUri: string;
      }
    | {
        mode: "VERIFY_TOTP";
        email: string;
        name: string;
        role: string;
      }
  >(null);

  const [totpCodeInput, setTotpCodeInput] = useState("");
  const [generatedRecoveryCodes, setGeneratedRecoveryCodes] = useState<
    string[] | null
  >(null);
  const [authenticatedSnapshot, setAuthenticatedSnapshot] =
    useState<Snapshot | null>(null);

  // Only open the Admin Dashboard AFTER Step 2 TOTP is verified and recovery codes (if any) are acknowledged
  if (authenticatedSnapshot && !generatedRecoveryCodes) {
    return (
      <EnterpriseAdminClient
        initialSnapshot={authenticatedSnapshot}
        initialSection={initialSection}
      />
    );
  }

  if (!hostAllowed) {
    return (
      <div data-admin-view="true" className="flex min-h-dvh items-center justify-center bg-[#0F172A] px-4 text-white">
        <div className="max-w-lg rounded-2xl border border-red-500/40 bg-slate-900 p-8 text-center shadow-2xl">
          <div className="mx-auto inline-flex rounded-full bg-red-500/20 px-3.5 py-1 font-mono text-xs font-bold text-red-300">
            403 · AISLAMIENTO DE INSTANCIA ACTIVO
          </div>
          <h1 className="mt-4 text-xl font-bold text-white">
            Panel Administrativo Aislado en este Dominio Público
          </h1>
          <p className="mt-3 text-xs leading-relaxed text-slate-300 sm:text-sm">
            {hostBlockedReason}
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="inline-block rounded-xl bg-[#047857] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#065F46]"
            >
              ← Volver a la tienda
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Screen after first-time TOTP confirmation: Display 8 single-use recovery codes once
  if (generatedRecoveryCodes && authenticatedSnapshot) {
    return (
      <div data-admin-view="true" className="flex min-h-dvh items-center justify-center bg-[#0F172A] px-4 text-white">
        <div className="w-full max-w-lg rounded-2xl border border-emerald-500/40 bg-slate-900 p-7 shadow-2xl sm:p-8">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded bg-[#10B981]/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#10B981]">
              ✓ PASO 2 COMPLETADO · MICROSOFT AUTHENTICATOR VINCULADO
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {authenticatedSnapshot.session.email}
            </span>
          </div>

          <h2 className="mt-4 text-lg font-bold text-emerald-400">
            Guarda tus 8 Códigos Personales de Recuperación
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            Tu cuenta ya quedó protegida con <strong>Microsoft Authenticator (TOTP RFC 6238)</strong>. Estos <strong>8 códigos de un solo uso</strong> se muestran una única vez y quedaron protegidos con hash <code className="font-mono">scrypt</code> en PostgreSQL por si algún día cambias o pierdes tu celular.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-emerald-500/30 bg-slate-950 p-4 font-mono text-xs font-bold text-emerald-300">
            {generatedRecoveryCodes.map((code) => (
              <div
                key={code}
                className="select-all rounded bg-slate-900 px-2.5 py-1.5 text-center"
              >
                {code}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setGeneratedRecoveryCodes(null);
              router.refresh();
            }}
            className="mt-5 w-full rounded-xl bg-[#047857] py-3 text-xs font-bold text-white hover:bg-[#065F46]"
          >
            He guardado mis códigos · Entrar al Panel Administrativo →
          </button>
        </div>
      </div>
    );
  }

  // STEP 2 SCREEN: Microsoft Authenticator QR Enrollment (first time) OR 6-Digit TOTP Code Entry
  if (step2State) {
    const handleStep2Submit = (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      startTransition(async () => {
        try {
          const res = await completeAdminStep2TotpLoginAction({
            email: step2State.email,
            password: password.trim(),
            totpCode: totpCodeInput.trim(),
            proposedSecret:
              step2State.mode === "ENROLL_TOTP" ? step2State.secret : undefined,
            isFirstEnrollment: step2State.mode === "ENROLL_TOTP",
          });
          if (!res.ok) {
            setError(res.error);
          } else {
            setAuthenticatedSnapshot(res.snapshot);
            if (res.recoveryCodesPlainOneTime?.length) {
              setGeneratedRecoveryCodes(res.recoveryCodesPlainOneTime);
            } else {
              router.refresh();
            }
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Error verificando el código de Microsoft Authenticator.",
          );
        }
      });
    };

    return (
      <div data-admin-view="true" className="flex min-h-dvh items-center justify-center bg-[#0F172A] px-4 text-white">
        <div className="w-full max-w-lg rounded-2xl border border-emerald-500/40 bg-slate-900 p-7 shadow-2xl sm:p-8">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded bg-[#10B981]/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#10B981]">
              PASO 2 DE 2 · VERIFICACIÓN MICROSOFT AUTHENTICATOR
            </span>
            <span className="font-mono text-[11px] text-slate-300">
              {step2State.email} ({step2State.role})
            </span>
          </div>

          {step2State.mode === "ENROLL_TOTP" ? (
            <div className="mt-4 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-white">
                  Vincula tu Celular con Microsoft Authenticator
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Para proteger tu cuenta <strong>{step2State.name}</strong>, escanea este código QR con <strong>Microsoft Authenticator</strong> (o Google Authenticator) e ingresa el código de <strong>6 dígitos</strong> que aparece en tu celular.
                </p>
              </div>

              <div className="rounded-xl border border-slate-700 bg-slate-950 p-4 text-xs">
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                  <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={generateLocalQrSvgDataUri(step2State.otpauthUri)}
                      alt="Código QR Local Zero-Trust para Microsoft Authenticator"
                      width={150}
                      height={150}
                      className="size-36 rounded"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="font-bold text-emerald-400">
                      ¿Cómo agregarlo en Microsoft Authenticator?
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-300">
                      1. Abre <strong>Microsoft Authenticator</strong> en tu celular.
                      <br />
                      2. Toca <strong>+</strong> arriba a la derecha → <strong>Otra cuenta (Google, Facebook, etc.)</strong>.
                      <br />
                      3. Escanea el código QR (o si estás en este mismo celular, toca el botón verde):
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={step2State.otpauthUri}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-[#065F46]"
                      >
                        📲 Abrir directo en Microsoft Authenticator
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(step2State.secret);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 2500);
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        {copiedSecret ? "✓ Clave Copiada" : "📋 Copiar Clave Manual"}
                      </button>
                    </div>
                  </div>
                </div>

                <p className="mt-3 select-all rounded-lg bg-slate-900 px-3 py-2 font-mono text-xs font-bold tracking-wider text-white">
                  Clave Manual Base32: {step2State.secret}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <h2 className="text-lg font-bold text-white">
                Ingresa el Código de tu Microsoft Authenticator
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Abre <strong>Microsoft Authenticator</strong> en tu celular e ingresa el código temporal de <strong>6 dígitos</strong> de la cuenta <strong>VIDECOL ({step2State.email})</strong>, o uno de tus códigos de recuperación <code className="font-mono">VIDE-XXXX-XXXX</code>.
              </p>
            </div>
          )}

          <form onSubmit={handleStep2Submit} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-emerald-300">
                Código de 6 dígitos de Microsoft Authenticator *
              </label>
              <input
                type="text"
                required
                autoFocus
                maxLength={16}
                value={totpCodeInput}
                onChange={(e) => setTotpCodeInput(e.target.value)}
                placeholder="Ej. 482910"
                className="mt-1.5 w-full rounded-xl border border-emerald-500/50 bg-slate-950 px-4 py-3 text-center font-mono text-base font-bold tracking-[0.25em] text-white focus:border-[#10B981] focus:outline-none"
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
                  setTotpCodeInput("");
                  setError(null);
                }}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                ← Volver al Paso 1
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="flex-1 rounded-xl bg-[#047857] py-3 text-xs font-bold text-white transition-colors hover:bg-[#065F46] disabled:opacity-60"
              >
                {isPending
                  ? "Verificando Código 2FA..."
                  : "✓ Verificar Código de 6 Dígitos y Entrar al Admin"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // STEP 1 SCREEN: Email + Password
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
        } else if (res.step === "ENROLL_TOTP") {
          setStep2State({
            mode: "ENROLL_TOTP",
            email: res.email,
            name: res.name,
            role: res.role,
            secret: res.secret,
            otpauthUri: res.otpauthUri,
          });
        } else {
          setStep2State({
            mode: "VERIFY_TOTP",
            email: res.email,
            name: res.name,
            role: res.role,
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
    <div data-admin-view="true" className="flex min-h-dvh items-center justify-center bg-[#0F172A] px-4 text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/95 p-7 shadow-2xl sm:p-9">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 hover:text-white"
          >
            ← Volver a la tienda
          </Link>
          <span className="font-mono text-[11px] text-slate-400">
            TOTP + SCRYPT
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="rounded bg-[#10B981]/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#10B981]">
            PASO 1 DE 2 · ZERO-TRUST 2FA GATE
          </span>
        </div>

        <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
          Centro de Operaciones VIDECOL
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
          Ingresa tu correo corporativo y contraseña personal. En el <strong>Paso 2</strong> se solicitará el código de <strong>6 dígitos de Microsoft Authenticator</strong>.
        </p>

        <form onSubmit={handleStep1Submit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">
              1. Correo Corporativo Autorizado
            </label>
            <input
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Ingresa tu correo autorizado"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-300">
                2. Contraseña Personal
              </label>
              <button
                type="button"
                onClick={() => setShowSecrets((v) => !v)}
                className="text-[11px] font-medium text-[#10B981] hover:underline"
              >
                {showSecrets ? "Ocultar" : "Mostrar contraseña"}
              </button>
            </div>
            <input
              type={showSecrets ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••••••"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:border-[#10B981] focus:outline-none"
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
            className="w-full rounded-xl bg-[#047857] py-3 text-xs font-bold text-white transition-colors hover:bg-[#065F46] disabled:opacity-60"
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
