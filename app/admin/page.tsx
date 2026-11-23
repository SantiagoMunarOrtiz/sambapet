import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAdminPortalStateAction } from "@/app/actions/commerce";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { EnterpriseAdminClient } from "@/components/admin/EnterpriseAdminClient";

export const metadata: Metadata = {
  title: "Panel de Administración Empresarial · Quavite Colombia",
  description:
    "Centro de operaciones, inventario multi-bodega, pedidos, compras, logística y analítica de Quavite.",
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
        <div className="min-h-dvh bg-[#0F172A] pt-28 text-center text-sm text-slate-300">
          Verificando seguridad Zero-Trust del Centro de Operaciones...
        </div>
      }
    >
      <AdminPageContent />
    </Suspense>
  );
}
