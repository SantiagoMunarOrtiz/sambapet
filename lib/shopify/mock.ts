import type { Collection, Product, ProductVariant, ShopImage } from "./types";

/**
 * CATÁLOGO DE RESPALDO — SAMBA PET S.A.S.
 * Utiliza exclusivamente fotografías reales autorizadas de los productos para perros,
 * planta industrial y empaques de Samba Pet.
 */

const img = (path: string, alt: string): ShopImage => ({
  url: path,
  altText: alt,
  width: 860,
  height: 1075,
});

const cop = (amount: string) => ({ amount, currencyCode: "COP" });

function variant(
  productHandle: string,
  size: string,
  price: string,
  image: ShopImage,
  sku?: string,
  unitsPerPack = 1,
  stockUnitLabel = "unidad",
): ProductVariant {
  return {
    id: `gid://samba-pet/ProductVariant/${productHandle}-${size.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    title: size,
    sku,
    unitsPerPack,
    stockUnitLabel,
    availableForSale: true,
    price: cop(price),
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
  sizes: Array<[string, string, string?, number?, string?]>;
  ingredients?: string;
  feedingGuide?: string;
  additionalInfo?: string;
}): Product {
  const variants = input.sizes.map(([size, price, sku, unitsPerPack, stockUnitLabel]) =>
    variant(input.handle, size, price, input.images[0], sku, unitsPerPack ?? 1, stockUnitLabel ?? "unidad"),
  );
  const prices = variants.map((v) => Number(v.price.amount));
  return {
    id: `gid://samba-pet/Product/${input.handle}`,
    handle: input.handle,
    title: input.title,
    productType: input.productType,
    category: input.productType,
    description: input.description,
    descriptionHtml: `<p>${input.description}</p>`,
    vendor: "Samba Pet",
    tags: ["perros", "samba-pet", "nutricion-canina", "snacks-perros", "industria-colombiana"],
    availableForSale: true,
    featuredImage: input.images[0],
    images: input.images,
    options: [{ name: "Presentación", values: input.sizes.map(([s]) => s) }],
    variants,
    priceRange: {
      minVariantPrice: cop(String(Math.min(...prices))),
      maxVariantPrice: cop(String(Math.max(...prices))),
    },
    seo: { title: null, description: null },
    ingredients: input.ingredients ?? null,
    feedingGuide: input.feedingGuide ?? null,
    additionalInfo: input.additionalInfo ?? null,
    updatedAt: "2026-11-25T00:00:00Z",
  };
}

export const DEV_PRODUCTS: Product[] = [
  product({
    handle: "galletas-de-higado-samba-pet",
    title: "Galletas de Hígado Horneadas para Perros · Samba Pet",
    productType: "Snacks y Galletas",
    description:
      "Galletas artesanales-industriales horneadas con hígado bovino real en forma de estrella para el premio, entrenamiento y bienestar diario de tu perro. Empacadas en bolsa Doypack con ventana de inspección y cierre hermético zipper que conserva el aroma y la crocancia natural.",
    images: [
      img(
        "/images/products/liver-biscuits-1.webp",
        "Bolsa Doypack de Galletas de Hígado Samba Pet junto a perro Golden Retriever en jardín",
      ),
      img(
        "/images/products/liver-biscuits-2.webp",
        "Extracción de galleta horneada de hígado en forma de estrella del empaque Samba Pet",
      ),
      img(
        "/images/treat-moment.webp",
        "Tutor premiando a su perro con Galletas de Hígado Samba Pet al aire libre",
      ),
      img(
        "/images/bond.webp",
        "Perro Golden Retriever junto a su tutor durante sesión de paseo y premio Samba Pet",
      ),
    ],
    sizes: [
      ["Bolsa Doypack Resellable x 200 g (1 Unidad)", "24900", "SNK-001-UND", 1, "bolsa x 200 g (1 unidad)"],
      ["Pack Ahorro x 3 Bolsas (600 g · 3 Unidades)", "68900", "SNK-001-PACK3", 3, "pack x 3 bolsas (3 unidades)"],
      ["Caja Mayorista x 12 Bolsas (2,4 kg · Contiene 12 Unidades)", "249000", "SNK-001-CAJA12", 12, "caja x 12 bolsas (12 unidades)"],
    ],
    ingredients:
      "Hígado bovino seleccionado grado alimenticio, harina de avena integral, huevo fresco y ácidos grasos esenciales Omega 3 y 6. Sin colorantes sintéticos ni conservantes artificiales. Empaque Doypack tricapa (16 cm ancho × 23 cm alto × 7 cm fuelle) con cierre zipper.",
    feedingGuide:
      "Qué medir en tu perro: pesa a tu perro en kilogramos (kg) y mide su altura a la cruz en centímetros (cm) desde el suelo hasta la base del cuello. Razas Pequeñas (2–10 kg · 20–35 cm): 2 a 4 galletas/día. Razas Medianas (11–25 kg · 36–50 cm): 5 a 8 galletas/día. Razas Grandes (26–45+ kg · 51–70 cm): 9 a 14 galletas/día.",
    additionalInfo:
      "Presentación por caja: La Caja Mayorista contiene 12 bolsas selladas de 200 g (2,4 kg netos). Advertencias: Uso exclusivo para perros mayores de 3 meses. No sustituye el alimento completo diario. Mantener agua fresca siempre disponible.",
  }),
  product({
    handle: "alimento-seco-horneado-perros-samba-pet",
    title: "Alimento Seco Balanceado Horneado para Perros · Samba Pet",
    productType: "Alimento Seco",
    description:
      "Nutrición diaria completa formulada y empacada en la planta industrial de Samba Pet. Croquetas horneadas de alta digestibilidad con proteína cárnica real, vitaminas y minerales quelados en bolsa con barrera de frescura y cierre hermético.",
    images: [
      img(
        "/images/products/dry-food-1.webp",
        "Dosificación en planta industrial Samba Pet de croquetas horneadas hacia bolsa Doypack",
      ),
      img(
        "/images/products/dry-food-2.webp",
        "Bolsa de Alimento Seco Samba Pet sostenida con guantes estériles en control de calidad",
      ),
      img(
        "/images/packing.webp",
        "Proceso de empaque higiénico de alimento para perros en planta Samba Pet",
      ),
      img(
        "/images/lineup.webp",
        "Línea industrial de empaques y presentaciones Samba Pet en acero inoxidable",
      ),
    ],
    sizes: [
      ["Bolsa Doypack x 1 kg · Mordida Mediana/Grande (Croqueta 14 mm · 1 Unidad)", "42900", "ALI-001-UND", 1, "bolsa x 1 kg (1 unidad)"],
      ["Bolsa Doypack x 1 kg · Razas Pequeñas (Croqueta 9 mm · 1 Unidad)", "42900", "ALI-001-PEQ", 1, "bolsa x 1 kg croqueta 9 mm (1 unidad)"],
      ["Caja Mayorista x 10 Bolsas (10 kg · Contiene 10 Unidades de 1 kg)", "379000", "ALI-001-CAJA10", 10, "caja x 10 bolsas (10 unidades)"],
    ],
    ingredients:
      "Proteína cárnica bovina e hígado fresco, arroz integral cocido al vapor, fibra prebiótica de remolacha, levadura de cerveza, minerales quelados (Zinc, Selenio, Hierro) y vitaminas A, D3, E y complejo B.",
    feedingGuide:
      "Qué medir en tu perro: mide su peso en kilogramos (kg) y el contorno de cuello en centímetros (cm) para elegir el calibre de croqueta (9 mm para perros de 2–10 kg y cuello 20–32 cm; 14 mm para perros de 11–45+ kg y cuello 33–62 cm). Porción diaria: 2–5 kg: 55–110 g/día | 6–15 kg: 120–230 g/día | 16–30 kg: 240–390 g/día | 31–45+ kg: 400–540 g/día.",
    additionalInfo:
      "Presentación por caja: La Caja Mayorista contiene 10 bolsas individuales de 1 kg (10 kg netos). Cuidados: Almacenar en lugar fresco y seco (< 25 °C). Realizar transición alimentaria gradual de 7 días.",
  }),
  product({
    handle: "pouch-dispensador-hermetico-paseo-samba-pet",
    title: "Alimento Seco Horneado Cachorros y Razas Pequeñas · Samba Pet",
    productType: "Alimento Seco",
    description:
      "Alimento seco horneado de alta digestibilidad en micro-croqueta de 9 mm formulado especialmente para cachorros (3 a 12 meses) y perros de razas pequeñas (2 a 10 kg), en empaque Doypack con cierre hermético de doble riel.",
    images: [
      img(
        "/images/products/dry-food-2.webp",
        "Empaque Doypack de Alimento Seco Horneado Cachorros y Razas Pequeñas Samba Pet",
      ),
      img(
        "/images/products/treat-pouch-1.webp",
        "Detalle del cierre hermético superior de doble riel del empaque Doypack Samba Pet",
      ),
      img(
        "/images/products/treat-pouch-2.webp",
        "Sellado de doble riel con guantes estériles en planta Samba Pet",
      ),
      img(
        "/images/made-for-them.webp",
        "Perro corriendo en jardín con nutrición diaria Samba Pet",
      ),
    ],
    sizes: [
      ["Bolsa Doypack x 500 g · Croqueta Pequeña 9 mm (1 Unidad)", "23900", "ALI-002-500G", 1, "bolsa x 500 g (1 unidad)"],
      ["Bolsa Doypack x 1,5 kg · Ahorro Mensual (Contiene 3 Unidades de 500 g)", "64900", "ALI-002-1500G", 3, "bolsa x 1,5 kg (3 unidades)"],
      ["Caja Mayorista x 10 Bolsas de 500 g (5 kg · Contiene 10 Unidades)", "209000", "ALI-002-CAJA10", 10, "caja x 10 bolsas de 500 g (10 unidades)"],
    ],
    ingredients:
      "Carne de res e hígado bovino seleccionado (proteína bruta mín. 28 %), avena y arroz integral cocidos al vapor, DHA natural, calcio quelado y vitaminas A, D3 y E. Micro-croqueta horneada de 9 mm × 5 mm.",
    feedingGuide:
      "Qué medir en tu perro (en kg y cm): pesa a tu perro en kilogramos (kg) y mide su contorno de pecho (cm). Cachorro o raza mini (1,5–4 kg · pecho 24–36 cm): 45–95 g/día. Cachorro o raza pequeña (5–10 kg · pecho 37–50 cm): 100–175 g/día.",
    additionalInfo:
      "Presentación por caja: La Caja Mayorista contiene 10 bolsas individuales de 500 g (5 kg netos). Cuidados: Mantener el cierre de doble riel sellado en lugar fresco (< 25 °C).",
  }),
];

export const DEV_COLLECTIONS: Collection[] = [
  {
    id: "gid://samba-pet/Collection/alimento-seco",
    handle: "alimento-seco",
    title: "Alimento Seco",
    description:
      "Croquetas horneadas balanceadas con proteína real y empaque de alta barrera para cachorros y perros adultos.",
    image: null,
    updatedAt: "2026-11-25T00:00:00Z",
  },
  {
    id: "gid://samba-pet/Collection/snacks-y-galletas",
    handle: "snacks-y-galletas",
    title: "Snacks y Galletas",
    description:
      "Galletas de hígado y premios naturales horneados en nuestra planta industrial para el entrenamiento y bienestar de tu perro.",
    image: null,
    updatedAt: "2026-11-25T00:00:00Z",
  },
];
