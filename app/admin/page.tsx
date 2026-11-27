import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAdminPortalStateAction } from "@/app/actions/commerce";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { EnterpriseAdminClient } from "@/components/admin/EnterpriseAdminClient";

export const metadata: Metadata = {
  title: "Panel de Administración Empresarial · Samba Pet Colombia",
  description:
    "Centro de operaciones, catálogo canino, inventario unificado unidad/caja, pedidos, cotizaciones por volumen, logística y posventa de Samba Pet.",
  robots: { index: false, follow: false },
};

async function AdminPageContent() {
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
  return <EnterpriseAdminClient initialSnapshot={portal.snapshot} initialSection="dashboard" />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#192B46] pt-28 text-center text-sm text-[#FFF8F0]">
          Verificando seguridad Zero-Trust del Centro de Operaciones Samba Pet...
        </div>
      }
    >
      <AdminPageContent />
    </Suspense>
  );
}
