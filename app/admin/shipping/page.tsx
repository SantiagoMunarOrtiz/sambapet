import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAdminPortalStateAction } from "@/app/actions/commerce";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { EnterpriseAdminClient } from "@/components/admin/EnterpriseAdminClient";

export const metadata: Metadata = {
  title: "Envíos y Logística · Panel Admin Samba Pet",
  description:
    "Gestión de despachos, generación de rótulos 10x15cm en blanco y negro y seguimiento de transportadoras de Samba Pet en Colombia.",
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
        <div className="min-h-dvh bg-[#192B46] pt-28 text-center text-sm text-[#FFF8F0]">
          Verificando seguridad Zero-Trust del Módulo Logístico Samba Pet...
        </div>
      }
    >
      <AdminShippingContent />
    </Suspense>
  );
}
