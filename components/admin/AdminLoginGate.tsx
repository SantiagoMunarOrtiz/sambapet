"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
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
              PIN de Seguridad Operativa (6 dígitos · <code className="font-mono text-[11px] text-slate-400">ADMIN_SECURITY_PIN</code>)
            </label>
            <input
              type={showSecrets ? "text" : "password"}
              required
              maxLength={8}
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
