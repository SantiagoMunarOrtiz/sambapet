import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAdminPortalStateAction } from "@/app/actions/commerce";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { EnterpriseAdminClient } from "@/components/admin/EnterpriseAdminClient";

export const metadata: Metadata = {
  title: "Envíos y Logística · Panel Admin Quavite",
  description:
    "Gestión de despachos, generación de rótulos 10x15cm y seguimiento de transportadoras en Colombia.",
  robots: { index: false, follow: false },
};

async function AdminShippingContent() {
  await connection();
  const portal = await getAdminPortalStateAction();
  if (
    !portal.hostAllowed ||
    !portal.authenticated ||
    !portal.snapshot ||
    !portal.snapshot.session.totpConfirmed
  ) {
    return (
      <AdminLoginGate
        hostAllowed={portal.hostAllowed}
        hostBlockedReason={portal.hostBlockedReason}
      />
    );
  }
  return <EnterpriseAdminClient initialSnapshot={portal.snapshot} initialSection="shipping" />;
}

export default function AdminShippingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#0F172A] pt-28 text-center text-sm text-slate-300">
          Verificando seguridad Zero-Trust del Módulo Logístico...
        </div>
      }
    >
      <AdminShippingContent />
    </Suspense>
  );
}
