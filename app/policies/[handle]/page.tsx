import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

const POLICIES: Record<
  string,
  { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  privacy: {
    title: "Política de Privacidad · VIDECOL",
    subtitle: "Cómo VIDECOL PRODUCTOS ECOLÓGICOS SAS protege los datos personales (Ley 1581 de 2012 y Ley 2300 de 2023).",
    sections: [
      {
        heading: "1. Información que Recopilamos",
        body: "Cuando exploras nuestro catálogo de purificadores y productos ecológicos, agregas productos al carrito o envías una solicitud comercial B2B, recopilamos únicamente los datos necesarios para atender tu pedido y gestionar el despacho nacional.",
      },
      {
        heading: "2. Consentimiento Separado para Recordatorios de Carrito",
        body: "Las notificaciones operativas del estado de tu pedido y guía de transporte son independientes de los recordatorios comerciales. Solo enviamos recordatorios de carrito abandonado por correo electrónico si marcas voluntariamente la casilla opcional de autorización y únicamente dentro del horario permitido en Colombia (Ley 2300 de 2023), con enlace de cancelación inmediata en cada mensaje.",
      },
      {
        heading: "3. Protección de Datos",
        body: "VIDECOL PRODUCTOS ECOLÓGICOS SAS (NIT 901.674.642) no vende información personal. Todas las transacciones se procesan bajo cifrado seguro.",
      },
    ],
  },
  terms: {
    title: "Términos del Servicio · VIDECOL",
    subtitle: "Condiciones aplicables a compras al detal, promociones con incentivos (Circular Única SIC Título II) y solicitudes corporativas en VIDECOL.",
    sections: [
      {
        heading: "1. Productos, Especificaciones y Bono Piloto VIDECOL5",
        body: "Los precios están expresados en pesos colombianos (COP) con IVA incluido. El bono promocional VIDECOL5 otorga un 5 % de descuento exclusivamente sobre las referencias individuales elegibles FIL-001-IND ($319.999 -> $303.999 COP) y CAR-001-UNI ($44.999 -> $42.749 COP) durante su vigencia publicada (24 de noviembre de 2026 al 31 de enero de 2027 o hasta agotar existencias). Un uso por pedido; no aplica ni es acumulable con packs (CAR-002-PACK3, KIT-001-FAM), tarifas mayoristas B2B, flete ni otros cupones.",
      },
      {
        heading: "2. Pago y Checkout",
        body: "Cada pedido muestra por separado cuánto pagas hoy ('Pagas hoy') y cuánto pagas al recibir ('Pagas al recibir') antes de confirmar la orden.",
      },
      {
        heading: "3. Proyectos Corporativos y B2B",
        body: "Las órdenes de dotación empresarial, HORECA o distribución mayorista se cotizan por volumen en /distribuidores de manera independiente de los bonos minoristas.",
      },
    ],
  },
  shipping: {
    title: "Política de Envíos · VIDECOL",
    subtitle: "Envío gratis pagando en línea. En contraentrega pagas el envío hoy y los productos al recibir.",
    sections: [
      {
        heading: "1. Envío Gratis Pagando en Línea ($0 COP)",
        body: "Todos los pedidos pagados 100% en línea mediante Wompi Bancolombia (PSE, Nequi, Botón Bancolombia, Tarjetas Débito o Crédito) o Mercado Pago tienen Envío 100% GRATIS ($0 COP) a cualquier municipio o ciudad de Colombia.",
      },
      {
        heading: "2. Envíos con Pago Contra Entrega (Coordinadora)",
        body: "En contraentrega con Coordinadora Mercantil pagas el envío hoy (según la cotización vigente de tu ciudad o municipio mostrada en el checkout) para confirmar tu despacho y pagas el valor de los productos en efectivo al recibir el paquete en tu dirección.",
      },
      {
        heading: "3. Despachos Mayoristas para Distribuidores",
        body: "Los envíos por volumen para nuestra red de distribuidores autorizados VIDECOL se despachan desde nuestras bodegas principales en Bogotá con seguimiento en tiempo real en /rastrear.",
      },
    ],
  },
  returns: {
    title: "Política de Devoluciones (1 Mes) y Garantía de Fabricante (1 Año) · VIDECOL",
    subtitle: "Compra con total tranquilidad: 1 mes (30 días) para devolver tu producto y 1 año completo de garantía oficial de fabricante.",
    sections: [
      {
        heading: "1. Garantía de Devolución por 1 Mes (30 Días Sin Riesgo)",
        body: "Queremos que compres con 100 % de seguridad. Tienes hasta 1 mes (30 días calendario desde la entrega) para solicitar el cambio o la devolución de tu producto si no es compatible con tu grifo o no cumple tus expectativas. Todo reembolso respeta el precio realmente pagado por línea y el dinero efectivamente recibido por el medio de pago correspondiente.",
      },
      {
        heading: "2. Garantía Oficial de Fabricante por 1 Año (12 Meses)",
        body: "Cada sistema purificador VIDECOL (Tecnología Geyser Euro Ref. 61005), su cuerpo cromado, válvula desviadora y sellos hidrostáticos cuentan con 1 año (12 meses) de Garantía Oficial de Fabricante contra defectos de fabricación o fallas hidráulicas. Contáctanos por WhatsApp (+57 315 589 4782) con tu número de pedido para activar tu garantía de inmediato.",
      },
      {
        heading: "3. Lineamientos de Higiene Hidráulica",
        body: "Por razones de higiene y seguridad sanitaria del agua, los cartuchos purificadores Aragon devueltos cuyo sello termoencogible haya sido abierto o usado se destinan a disposición técnica y nunca reingresan al inventario disponible para otros compradores.",
      },
    ],
  },
};

type Props = {
  params: Promise<{ handle: string }>;
};

export function generateStaticParams() {
  return Object.keys(POLICIES).map((handle) => ({ handle }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const policy = POLICIES[handle];
  if (!policy) return { title: "Política No Encontrada" };
  return {
    title: policy.title,
    description: policy.subtitle,
    alternates: { canonical: `/policies/${handle}` },
  };
}

async function PolicyContent({ params }: Props) {
  const { handle } = await params;
  const policy = POLICIES[handle];
  if (!policy) notFound();

  return (
    <div className="container-x">
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow text-sage-deep">Legal y Garantía VIDECOL</p>
        <h1 className="display-l mt-2.5 text-ink sm:mt-3">{policy.title}</h1>
        <p className="lede mt-3 text-mute sm:mt-4">{policy.subtitle}</p>

        <div className="mt-10 space-y-7 border-t border-line pt-8 sm:mt-12 sm:space-y-8 sm:pt-10">
          {policy.sections.map((s) => (
            <section key={s.heading} className="space-y-2">
              <h2 className="display-s text-ink">{s.heading}</h2>
              <p className="text-sm leading-relaxed text-mute sm:text-base">{s.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-2.5 border-t border-line pt-7 text-xs sm:mt-12 sm:gap-3 sm:pt-8">
          {Object.entries(POLICIES).map(([key, item]) => (
            <Link
              key={key}
              href={`/policies/${key}`}
              aria-current={key === handle ? "page" : undefined}
              className={
                key === handle
                  ? "rounded-full bg-ink px-4 py-2 font-medium text-bone"
                  : "rounded-full border border-line bg-bone-2 px-4 py-2 font-medium text-ink hover:border-ink"
              }
            >
              {item.title}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function PolicyPage(props: Props) {
  return (
    <div className="bg-bone pb-20 pt-[calc(var(--header-h)+2.5rem)] text-ink sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <Suspense fallback={<div className="container-x py-16 text-sm text-mute">Cargando política…</div>}>
        <PolicyContent {...props} />
      </Suspense>
    </div>
  );
}
