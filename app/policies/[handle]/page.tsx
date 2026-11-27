import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { site } from "@/lib/utils/site";

const POLICIES: Record<
  string,
  { title: string; subtitle: string; sections: Array<{ heading: string; body: string }> }
> = {
  privacy: {
    title: "Política de Privacidad · Samba Pet",
    subtitle: `Cómo ${site.legalName} (NIT ${site.nit}) protege los datos personales de tutores de perros y distribuidores (Ley 1581 de 2012 y Ley 2300 de 2023).`,
    sections: [
      {
        heading: "1. Información que Recopilamos",
        body: "Cuando exploras nuestro catálogo de snacks horneados, alimento seco y accesorios para perros, agregas productos al carrito o envías una cotización por volumen, recopilamos únicamente los datos de contacto y dirección necesarios para procesar tu pedido y despacharlo en Colombia.",
      },
      {
        heading: "2. Consentimiento Separado para Recordatorios de Carrito",
        body: "Las notificaciones operativas del estado de tu pedido y guía de transporte son independientes de los recordatorios comerciales. Solo enviamos recordatorios de carrito abandonado si otorgas tu autorización voluntaria y únicamente dentro del horario permitido en Colombia (Ley 2300 de 2023), con enlace de cancelación inmediata en cada correo.",
      },
      {
        heading: "3. Seguridad y Responsable del Tratamiento",
        body: `${site.legalName} (NIT ${site.nit}) no comercializa bases de datos personales. Puedes ejercer tus derechos de habeas data (consulta, actualización o supresión) en cualquier momento escribiendo a nuestro canal oficial.`,
      },
    ],
  },
  terms: {
    title: "Términos del Servicio · Samba Pet",
    subtitle: `Condiciones aplicables a compras al detal para perros y cotizaciones mayoristas por volumen en ${site.legalName}.`,
    sections: [
      {
        heading: "1. Productos, Precios y Equivalencia Unidad / Caja",
        body: "Todos los precios están expresados en pesos colombianos (COP) con impuestos incluidos. Cada ficha indica claramente si la variante corresponde a una unidad individual (ej. bolsa de 200 g o 1 kg) o a una Caja Mayorista (indicando exactamente cuántas unidades contiene).",
      },
      {
        heading: "2. Transparencia en el Checkout",
        body: "Antes de pagar siempre verás la presentación elegida, el subtotal de productos, el valor del flete según tu ciudad y el total exacto a pagar hoy y al recibir.",
      },
      {
        heading: "3. Canal Mayorista (Cotizar por Volumen)",
        body: "Los pedidos por cajas para veterinarias, pet shops y distribuidores cuentan con escalas mayoristas definidas en /distribuidores según el volumen total de unidades base solicitadas.",
      },
    ],
  },
  shipping: {
    title: "Política de Envíos · Samba Pet",
    subtitle: "Despacho nacional directo desde nuestra planta y CEDI principal en Bogotá a toda Colombia.",
    sections: [
      {
        heading: "1. Envío Gratis Pagando en Línea ($0 COP)",
        body: "Todos los pedidos pagados 100% en línea mediante Wompi Bancolombia (PSE, Nequi, Botón Bancolombia, Tarjetas Débito o Crédito) o Mercado Pago cuentan con Envío Gratis ($0 COP) a cualquier ciudad o municipio de Colombia.",
      },
      {
        heading: "2. Envíos con Pago Contra Entrega (Coordinadora)",
        body: "En modalidad Contra Entrega se muestra en el checkout el costo del flete y el saldo de los productos a pagar al recibir en tu dirección.",
      },
      {
        heading: "3. Despachos por Caja para Distribuidores",
        body: "Los pedidos mayoristas por caja se despachan con rótulo logístico 10×15 cm verificado y número de guía rastreable en tiempo real en /rastrear.",
      },
    ],
  },
  returns: {
    title: "Política de Devoluciones y Garantía de Inocuidad · Samba Pet",
    subtitle: `Respaldo directo de ${site.legalName} sobre frescura, sellado hermético y costuras de fábrica.`,
    sections: [
      {
        heading: "1. Garantía Oficial de Frescura y Sellado Hermético",
        body: "Todos nuestros snacks horneados de hígado y alimentos secos para perros salen de planta con cierre zipper y termosellado de seguridad. Si al recibir tu pedido algún empaque presenta pérdida de sellado o daño de transporte, realizamos reposición inmediata o reembolso del valor pagado.",
      },
      {
        heading: "2. Garantía sobre Accesorios y Pouches de Paseo (6 Meses)",
        body: "El Pouch Dispensador Hermético de Paseo cuenta con 6 meses de garantía directa contra defectos de fabricación en sus costuras termoselladas o en el doble riel hermético.",
      },
      {
        heading: "3. Inocuidad Alimentaria Canina en Devoluciones",
        body: "Por seguridad sanitaria y bienestar animal, los productos alimenticios cuyos sellos hayan sido abiertos o parcialmente consumidos no reingresan nunca al inventario disponible para otros perros y se destinan a cuarentena o disposición técnica.",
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
      <div className="mx-auto max-w-3xl rounded-3xl border border-line bg-white p-6 shadow-xs sm:p-12">
        <p className="eyebrow text-[#B94417]">Legal y Garantías · Samba Pet</p>
        <h1 className="display-l mt-2.5 text-[#192B46] sm:mt-3">{policy.title}</h1>
        <p className="lede mt-3 text-[#273447] sm:mt-4">{policy.subtitle}</p>

        <div className="mt-10 space-y-7 border-t border-line pt-8 sm:mt-12 sm:space-y-8 sm:pt-10">
          {policy.sections.map((s) => (
            <section key={s.heading} className="space-y-2">
              <h2 className="display-s text-[#192B46]">{s.heading}</h2>
              <p className="text-sm leading-relaxed text-[#273447] sm:text-base">{s.body}</p>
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
                  ? "rounded-full bg-[#192B46] px-4 py-2 font-semibold text-white"
                  : "rounded-full border border-line bg-[#FFF8F0] px-4 py-2 font-medium text-[#192B46] hover:border-[#B94417]"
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

export default async function PolicyPage(props: Props) {
  return (
    <div className="bg-[#FFF8F0] pb-20 pt-[calc(var(--header-h)+2.5rem)] text-[#192B46] sm:pb-24 sm:pt-[calc(var(--header-h)+3.5rem)] md:pb-32">
      <PolicyContent {...props} />
    </div>
  );
}
