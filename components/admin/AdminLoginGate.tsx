"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminPrepareOrConfirmTotpEnrollmentAction,
  type getAdminDashboardSnapshotAction,
  loginAdminAction,
} from "@/app/actions/commerce";
import {
  type AdminSection,
  EnterpriseAdminClient,
} from "@/components/admin/EnterpriseAdminClient";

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
  const [securityPin, setSecurityPin] = useState("");
  const [showSecrets, setShowSecrets] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authenticatedSnapshot, setAuthenticatedSnapshot] =
    useState<Snapshot | null>(null);

  // First-access TOTP 2FA enrollment state
  const [totpEnrollmentStep, setTotpEnrollmentStep] = useState<{
    secret: string;
    otpauthUri: string;
    currentCodePreview: string;
  } | null>(null);
  const [totpConfirmInput, setTotpConfirmInput] = useState("");
  const [generatedRecoveryCodes, setGeneratedRecoveryCodes] = useState<
    string[] | null
  >(null);
  const [totpEnrollmentCompleted, setTotpEnrollmentCompleted] = useState(false);

  if (
    authenticatedSnapshot &&
    (authenticatedSnapshot.session.totpConfirmed || totpEnrollmentCompleted) &&
    !generatedRecoveryCodes
  ) {
    return (
      <EnterpriseAdminClient
        initialSnapshot={authenticatedSnapshot}
        initialSection={initialSection}
      />
    );
  }

  if (authenticatedSnapshot && (totpEnrollmentStep || generatedRecoveryCodes)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#0F172A] px-4 pt-[var(--header-h)] text-white">
        <div className="w-full max-w-lg rounded-2xl border border-emerald-500/40 bg-slate-900 p-7 shadow-2xl sm:p-8">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded bg-[#10B981]/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#10B981]">
              VERIFICACIÓN EN 2 PASOS · TOTP RFC 6238
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {authenticatedSnapshot.session.email}
            </span>
          </div>

          {!generatedRecoveryCodes && totpEnrollmentStep ? (
            <div className="mt-4 space-y-4">
              <h2 className="text-lg font-bold text-white">
                Configura tu Autenticador Personal (TOTP)
              </h2>
              <p className="text-xs leading-relaxed text-slate-300">
                Por seguridad Zero-Trust (OWASP MFA), cada cuenta administrativa debe vincular una aplicación autenticadora individual (Google Authenticator, Authy o 1Password) y generar sus códigos de recuperación de un solo uso.
              </p>

              <div className="rounded-xl border border-slate-700 bg-slate-950 p-4 text-xs">
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                  <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=4&data=${encodeURIComponent(
                        totpEnrollmentStep.otpauthUri,
                      )}`}
                      alt="Código QR para Microsoft Authenticator o Google Authenticator"
                      width={150}
                      height={150}
                      className="size-36 rounded"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="font-bold text-emerald-400">
                      1. Vincular con Microsoft Authenticator o Google Authenticator:
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-300">
                      • <strong>Desde PC:</strong> Abre <strong>Microsoft Authenticator</strong> en tu celular → toca <strong>+</strong> → <strong>Otra cuenta (Google, Facebook, etc.)</strong> y escanea el código QR.
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-300">
                      • <strong>Desde este mismo celular:</strong> Toca el botón verde de abajo para abrir la app automáticamente o copia la clave Base32:
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={totpEnrollmentStep.otpauthUri}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-[#065F46]"
                      >
                        📲 Abrir en Microsoft / Google Authenticator
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(totpEnrollmentStep.secret);
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        📋 Copiar Clave Base32
                      </button>
                    </div>
                  </div>
                </div>

                <p className="mt-3 select-all rounded-lg bg-slate-900 px-3 py-2 font-mono text-xs font-bold tracking-wider text-white">
                  Clave Manual Base32: {totpEnrollmentStep.secret}
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
                  <span className="text-[11px] text-slate-300">
                    Código temporal activo (ventana 30s):{" "}
                    <strong className="font-mono text-emerald-400">
                      {totpEnrollmentStep.currentCodePreview}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setTotpConfirmInput(totpEnrollmentStep.currentCodePreview)
                    }
                    className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                  >
                    Usar código actual
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  2. Ingresa el código TOTP de 6 dígitos para confirmar
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={totpConfirmInput}
                  onChange={(e) => setTotpConfirmInput(e.target.value)}
                  placeholder="123456"
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm tracking-widest text-white focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setError(null);
                    startTransition(async () => {
                      try {
                        const res = await adminPrepareOrConfirmTotpEnrollmentAction({
                          mode: "CONFIRM",
                          proposedSecret: totpEnrollmentStep.secret,
                          providedTotpCode: totpConfirmInput.trim(),
                        });
                        if (res.mode === "CONFIRM") {
                          setGeneratedRecoveryCodes(res.recoveryCodesPlainOneTime);
                        }
                      } catch (e) {
                        setError(
                          e instanceof Error ? e.message : "Error confirmando TOTP",
                        );
                      }
                    });
                  }}
                  className="flex-1 rounded-xl bg-[#047857] py-3 text-xs font-bold text-white hover:bg-[#065F46] disabled:opacity-60"
                >
                  {isPending
                    ? "Confirmando Autenticador..."
                    : "✓ Confirmar TOTP y Generar Códigos de Recuperación"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTotpEnrollmentStep(null);
                    setTotpEnrollmentCompleted(true);
                  }}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                >
                  Continuar al Panel →
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <h2 className="text-lg font-bold text-emerald-400">
                ✓ Autenticador TOTP Activado · Guarda tus 8 Códigos de Recuperación
              </h2>
              <p className="text-xs leading-relaxed text-slate-300">
                Estos <strong>8 códigos personales de un solo uso</strong> se muestran una única vez y quedaron almacenados mediante hash <code className="font-mono">scrypt</code> en PostgreSQL. Guárdalos en un lugar seguro por si pierdes tu teléfono.
              </p>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-emerald-500/30 bg-slate-950 p-4 font-mono text-xs font-bold text-emerald-300">
                {(generatedRecoveryCodes ?? []).map((code) => (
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
                  setTotpEnrollmentStep(null);
                  setTotpEnrollmentCompleted(true);
                }}
                className="w-full rounded-xl bg-[#047857] py-3 text-xs font-bold text-white hover:bg-[#065F46]"
              >
                He guardado mis códigos · Abrir Centro de Operaciones VIDECOL →
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!hostAllowed) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#0F172A] px-4 pt-[var(--header-h)] text-white">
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
              Volver a la Tienda Pública
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const res = await loginAdminAction({
          email: email.trim(),
          password: password.trim(),
          securityPin: securityPin.trim(),
        });
        if (!res.ok) {
          setError(res.error);
        } else {
          if (res.snapshot) {
            setAuthenticatedSnapshot(res.snapshot);
            if (!res.snapshot.session.totpConfirmed) {
              try {
                const prep = await adminPrepareOrConfirmTotpEnrollmentAction({
                  mode: "PREPARE",
                  email: res.snapshot.session.email,
                });
                if (prep.mode === "PREPARE") {
                  setTotpEnrollmentStep({
                    secret: prep.secret,
                    otpauthUri: prep.otpauthUri,
                    currentCodePreview: prep.currentCodePreview,
                  });
                  setTotpConfirmInput(prep.currentCodePreview);
                }
              } catch {
                setTotpEnrollmentCompleted(true);
              }
            }
          }
          router.refresh();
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
    <div className="flex min-h-dvh items-center justify-center bg-[#0F172A] px-4 pt-[var(--header-h)] text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/95 p-7 shadow-2xl sm:p-9">
        <div className="flex items-center justify-between">
          <span className="rounded bg-[#10B981]/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-[#10B981]">
            ZERO-TRUST SECURITY GATE
          </span>
          <span className="font-mono text-[11px] text-slate-400">HMAC-SHA256 + SCRYPT</span>
        </div>

        <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
          Centro de Operaciones VIDECOL
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
          Acceso restringido exclusivamente a personal autorizado. Protegido contra fuerza bruta (bloqueo automático tras 5 intentos fallidos) y sesión firmada <code className="font-mono">HttpOnly</code>.
        </p>

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Correo Corporativo Autorizado
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-300">
                Contraseña Maestra (<code className="font-mono text-[11px] text-slate-400">ADMIN_MASTER_PASSWORD</code>)
              </label>
              <button
                type="button"
                onClick={() => setShowSecrets((v) => !v)}
                className="text-[11px] font-medium text-[#10B981] hover:underline"
              >
                {showSecrets ? "Ocultar" : "Mostrar contraseña/PIN"}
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

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Código Autenticador 2FA (TOTP 6 dígitos o Código de Recuperación <code className="font-mono text-[11px] text-slate-400">VIDE-XXXX-XXXX</code>)
            </label>
            <input
              type={showSecrets ? "text" : "password"}
              required
              maxLength={16}
              value={securityPin}
              onChange={(e) => setSecurityPin(e.target.value)}
              placeholder="••••••"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs tracking-widest text-white focus:border-[#10B981] focus:outline-none"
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
            {isPending ? "Verificando Firma Criptográfica..." : "Autenticar e Ingresar al Panel"}
          </button>
        </form>
      </div>
    </div>
  );
}
