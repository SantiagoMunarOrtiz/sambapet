import type { Metadata, Viewport } from "next";
import { AdminPwaRegistrar } from "@/components/admin/AdminPwaRegistrar";

export const metadata: Metadata = {
  title: "Samba Pet Admin · Centro de Operaciones",
  description:
    "Aplicación administrativa instalable de SAMBA PET S.A.S. para control de pedidos, inventario canino y alertas de ventas.",
  manifest: "/admin/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Samba Pet Admin",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: "/brand/icon-512.png",
    apple: "/brand/apple-icon.png",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#192B46",
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AdminPwaRegistrar />
      {children}
    </>
  );
}
