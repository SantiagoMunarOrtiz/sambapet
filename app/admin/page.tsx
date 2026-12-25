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

async function AdminPageContent({
  searchParams,
}: {
  searchParams?: Promise<{ section?: string; returnTo?: string }>;
}) {
  await connection();
  const resolvedParams = searchParams ? await searchParams : undefined;
  const requestedSection =
    resolvedParams?.section === "notifications"
      ? ("notifications" as const)
      : ("dashboard" as const);
  const returnToPath =
    resolvedParams?.returnTo &&
    resolvedParams.returnTo.startsWith("/admin") &&
    !resolvedParams.returnTo.startsWith("//")
      ? resolvedParams.returnTo
      : null;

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
        initialSection={requestedSection}
        returnToPath={returnToPath}
      />
    );
  }
  return (
    <EnterpriseAdminClient
      initialSnapshot={portal.snapshot}
      initialSection={requestedSection}
    />
  );
}

export default function AdminPage({
  searchParams,
}: {
  searchParams?: Promise<{ section?: string; returnTo?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#192B46] pt-28 text-center text-sm text-[#FFF8F0]">
          Verificando seguridad Zero-Trust del Centro de Operaciones Samba Pet...
        </div>
      }
    >
      <AdminPageContent searchParams={searchParams} />
    </Suspense>
  );
}
