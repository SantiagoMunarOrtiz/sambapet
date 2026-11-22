import type { Collection, Product, ProductVariant, ShopImage } from "./types";

/**
 * DATOS DE DESARROLLO — se usan únicamente cuando las credenciales de Shopify aún no están configuradas.
 * Las imágenes provienen de las secuencias 3D y de cocina real de los purificadores Quavite.
 */

const img = (path: string, alt: string): ShopImage => ({
  url: path,
  altText: alt,
  width: 860,
  height: 1075,
});

const usd = (amount: string) => ({ amount, currencyCode: "USD" });

function variant(
  productHandle: string,
  size: string,
  price: string,
  image: ShopImage,
): ProductVariant {
  return {
    id: `gid://dev/ProductVariant/${productHandle}-${size.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    title: size,
    availableForSale: true,
    price: usd(price),
    compareAtPrice: null,
    selectedOptions: [{ name: "Presentación", value: size }],
    image,
  };
}

function product(input: {
  handle: string;
  title: string;
  productType: string;
  description: string;
  images: ShopImage[];
  sizes: Array<[string, string]>;
  ingredients?: string;
  feedingGuide?: string;
  additionalInfo?: string;
}): Product {
  const variants = input.sizes.map(([size, price]) =>
    variant(input.handle, size, price, input.images[0]),
  );
  const prices = variants.map((v) => Number(v.price.amount));
  return {
    id: `gid://dev/Product/${input.handle}`,
    handle: input.handle,
    title: input.title,
    productType: input.productType,
    description: input.description,
    descriptionHtml: `<p>${input.description}</p>`,
    vendor: "Quavite",
    tags: ["purificador", "aragon", "agua-pura", "filtro-grifo"],
    availableForSale: true,
    featuredImage: input.images[0],
    images: input.images,
    options: [{ name: "Presentación", values: input.sizes.map(([s]) => s) }],
    variants,
    priceRange: {
      minVariantPrice: usd(String(Math.min(...prices))),
      maxVariantPrice: usd(String(Math.max(...prices))),
    },
    seo: { title: null, description: null },
    ingredients: input.ingredients ?? null,
    feedingGuide: input.feedingGuide ?? null,
    additionalInfo: input.additionalInfo ?? null,
    updatedAt: "2026-10-26T00:00:00Z",
  };
}

export const DEV_PRODUCTS: Product[] = [
  product({
    handle: "quavite-chrome-pro",
    title: "Purificador de Grifo VIDECOL (Tecnología Geyser Euro)",
    productType: "Sistemas de Grifo",
    description:
      "Carcasa en aleación cromada de grado alimenticio y acero inoxidable con válvula desviadora ergonómica de flujo dual (agua corriente vs. agua purificada laminar). Incorpora el cartucho patentado Aragon que combina microfiltración mecánica, intercambio iónico, sorción con carbón activado de coco y plata activa (Ag+). Retiene el 99.9% de cloro libre, metales pesados (plomo, mercurio, hierro), pesticidas y microplásticos a 2 L/min, transformando las sales de dureza en aragonita biodisponible (efecto cuasi-ablandador). Capacidad de 3.000 litros por cartucho.",
    images: [
      img(
        "/images/filtro-imagenes/producto-1.webp",
        "Purificador de Grifo VIDECOL (Tecnología Geyser Euro) acoplado a la grifería con válvula desviadora metálica",
      ),
      img(
        "/images/filtro-imagenes/producto-2.webp",
        "Protección Confiable Geyser Aragon: retención de óxido, pesticidas, formaldehídos, agua dura, químicos, metales pesados, cloro y microorganismos",
      ),
      img(
        "/images/filtro-imagenes/producto-3.webp",
        "Cuerpo cilíndrico en aleación cromada Geyser Euro con selector rotativo de flujo dual",
      ),
      img(
        "/images/filtro-imagenes/producto-4.webp",
        "Esquema técnico del material microglobular Aragon: intercambio iónico, absorción, filtración mecánica y desinfección",
      ),
      img(
        "/images/filtro-imagenes/producto-5.webp",
        "Purificador de Grifo VIDECOL (Tecnología Geyser Euro) en cocina entregando flujo continuo de agua purificada",
      ),
    ],
    sizes: [
      ["Kit Individual (Filtro + Cartucho Aragon)", "49.00"],
      ["Pack Familiar (Filtro + 3 Cartuchos)", "79.00"],
    ],
    ingredients:
      "Polímero microporoso de intercambio iónico Aragon, bloque de carbón activado de cáscara de coco, iones de plata activa (Ag+) en forma metálica no lavable y carcasa en aleación cromada grado alimenticio libre de BPA.",
    feedingGuide:
      "Se instala en menos de 3 minutos directamente en la boquilla de tu grifo (incluye adaptadores universales para rosca interna y externa). Gira la palanca ergonómica a 90° para activar el flujo laminar purificado de 2 L/min.",
    additionalInfo:
      "Capacidad certificada: 3.000 litros por cartucho (equivalente a 150 botellones de 20L). Presión operativa probada hasta 7 atmósferas con sistema Anti-Descarga y Auto-Indicación de recambio.",
  }),
  product({
    handle: "quavite-titanium-matte",
    title: "Purificador de Grifo VIDECOL Edición Titanio Mate",
    productType: "Sistemas de Grifo",
    description:
      "Acabado anodizado en titanio satinado antihuellas con selector rotativo de precisión (Original / Filtered). Diseñado para griferías modernas en negro mate, acero cepillado o gunmetal. Incluye kit universal de adaptadores de rosca interna y externa para instalación en menos de 3 minutos sin herramientas ni plomería.",
    images: [
      img(
        "/images/products/quavite-titanium-1.webp",
        "Purificador de grifo VIDECOL Edición Titanio Mate instalado en cocina moderna con selector Original y Filtered",
      ),
      img(
        "/images/products/quavite-titanium-2.webp",
        "Detalle del acabado en titanio satinado antihuellas y anillo cromado del purificador VIDECOL",
      ),
    ],
    sizes: [
      ["Edición Titanio Mate", "59.00"],
      ["Pack Titanio + 2 Recambios Aragon", "85.00"],
    ],
    ingredients:
      "Cuerpo en polímero técnico anodizado tono titanio mate antihuellas, anillo de acople en acero cromado y cartucho interno multietapa Aragon con carbón activado de coco.",
    feedingGuide:
      "Desenrosca el aireador actual de tu grifo, coloca el adaptador universal VIDECOL incluido y acopla el purificador con un giro manual firme. Alterna al instante entre modo Original (lavado) y Filtered (bebida y cocción).",
    additionalInfo:
      "Caudal nominal de 2,0 litros por minuto. Elimina el 99.9% de cloro, sedimentos, óxido de tuberías y compuestos orgánicos volátiles conservando el magnesio y calcio natural del agua.",
  }),
  product({
    handle: "cartucho-aragon-multietapa",
    title: "Cartucho Purificador Aragon 5 Etapas (Recambio Original)",
    productType: "Cartuchos y Recambios",
    description:
      "Núcleo microporoso patentado de intercambio iónico + bloque de carbón activado de cáscara de coco e iones de plata bacteriostáticos. Estructura laberíntica con efecto Anti-Descarga y Auto-Indicación de cambio (reduce el caudal automáticamente al cumplir 3.000 litros, equivalente a 150 botellones de 20L).",
    images: [
      img(
        "/images/products/aragon-cartridge-1.webp",
        "Despiece 3D mostrando el cartucho microporoso Aragon 5 Etapas en el interior de la carcasa VIDECOL",
      ),
      img(
        "/images/products/aragon-cartridge-2.webp",
        "Núcleo purificador Aragon con anillos O-ring de sellado hermético y carcasa de acero cromado",
      ),
    ],
    sizes: [
      ["Unidad de Recambio (3.000 L)", "19.00"],
      ["Pack Anual (3 Unidades · 9.000 L)", "48.00"],
    ],
    ingredients:
      "Resina microporosa patentada Aragon (filtración mecánica > 0.5 micras + intercambio iónico), carbón activado de coco de alta densidad y plata activa bacteriostática (Ag+).",
    feedingGuide:
      "Para reemplazar el cartucho, desenrosca la cámara cilíndrica del purificador VIDECOL, retira el núcleo agotado e inserta el nuevo cartucho Aragon verificando la posición de los empaques O-ring. Deja correr el agua 2 minutos antes del primer consumo.",
    additionalInfo:
      "Vida útil: 3.000 litros o de 4 a 6 meses de uso continuo familiar. Compatible con todos los sistemas de grifo VIDECOL (Geyser Euro y Edición Titanio Mate).",
  }),
];

export const DEV_COLLECTIONS: Collection[] = [
  {
    id: "gid://dev/Collection/faucet-systems",
    handle: "faucet-systems",
    title: "Sistemas de Grifo",
    description:
      "Purificadores de grifo Quavite en cromo quirúrgico y titanio mate con tecnología Geyser Aragon.",
    image: null,
    updatedAt: "2026-10-26T00:00:00Z",
  },
  {
    id: "gid://dev/Collection/replacement-cartridges",
    handle: "replacement-cartridges",
    title: "Cartuchos y Recambios",
    description:
      "Cartuchos originales Aragon de 5 etapas con capacidad de 3.000 litros y efecto cuasi-ablandador.",
    image: null,
    updatedAt: "2026-10-26T00:00:00Z",
  },
  {
    id: "gid://dev/Collection/family-packs",
    handle: "family-packs",
    title: "Kits de Purificación",
    description:
      "Packs familiares y anuales de purificación continua para eliminar hasta 450 botellones plásticos.",
    image: null,
    updatedAt: "2026-10-26T00:00:00Z",
  },
];
