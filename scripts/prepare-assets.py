"""
Prepares all Quavite web assets from the water filter 3D disassembly sequence
and the kitchen matte titanium faucet filter sequence:
  - Geometric Quavite hydro-chrome logo & icons (logo.png, icon-512.png, apple-icon.png)
  - Editorial stills (hero.webp, hero-poster.webp, sequence-poster.webp, facility.webp,
    brand-film-poster.webp, sealing.webp, packing.webp, lineup.webp, bond.webp,
    made-for-them.webp, treat-moment.webp, imagen.jpeg)
  - Product imagery in public/images/products/
  - OpenGraph social preview (public/og-image.jpg)
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public"
SEQ_CHROME = Path("/Users/santiagomunarortiz/Downloads/_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519")
SEQ_TITANIUM = ROOT.parent / "FIlter web" / "next-3d-landing" / "public" / "imagenesfiltro2"

(OUT / "brand").mkdir(parents=True, exist_ok=True)
(OUT / "images").mkdir(parents=True, exist_ok=True)
(OUT / "images" / "products").mkdir(parents=True, exist_ok=True)


def save_webp(img: Image.Image, path: Path, quality: int = 86):
    img = img.convert("RGB")
    img.save(path, "WEBP", quality=quality, method=6)
    print("wrote", path.relative_to(OUT), img.size)


def chrome_frame(n: int) -> Image.Image:
    return Image.open(SEQ_CHROME / f"{n:05d}.png")


def titanium_frame(n: int) -> Image.Image:
    candidate = SEQ_TITANIUM / f"{n:05d}.png"
    if candidate.exists():
        return Image.open(candidate)
    return chrome_frame(1)


def crop_ratio(img: Image.Image, cx: float, cy: float, w: int, ratio: float) -> Image.Image:
    """Crop a box of width w and given w/h ratio centred on (cx, cy), clamped to the image."""
    h = int(w / ratio)
    w = min(w, img.width)
    h = min(h, img.height)
    left = max(0, min(img.width - w, int(cx - w / 2)))
    top = max(0, min(img.height - h, int(cy - h / 2)))
    return img.crop((left, top, left + w, top + h)).resize((860, int(860 / ratio)), Image.LANCZOS)


def create_quavite_logo(size: int = 512) -> Image.Image:
    """Generates a clean, geometric hydro-crystalline 'Q' & water-drop emblem for Quavite."""
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Outer dark obsidian rounded badge with subtle cyan-chrome ring
    pad = int(s * 0.04)
    draw.ellipse((pad, pad, s - pad, s - pad), fill=(8, 13, 19, 255))
    ring_w = int(s * 0.035)
    draw.ellipse(
        (pad, pad, s - pad, s - pad),
        outline=(14, 165, 233, 255),
        width=ring_w,
    )

    # Inner chrome ring ("Q" outer circle)
    q_pad = int(s * 0.20)
    q_w = int(s * 0.065)
    draw.ellipse(
        (q_pad, q_pad, s - q_pad, s - q_pad),
        outline=(244, 248, 251, 255),
        width=q_w,
    )

    # Central hydro-cyan water droplet inside the Q
    cx, cy = s // 2, s // 2
    drop_top = int(s * 0.30)
    drop_bot = int(s * 0.67)
    drop_r = int(s * 0.125)
    draw.polygon(
        [
            (cx, drop_top),
            (cx - int(drop_r * 0.92), drop_bot - drop_r),
            (cx + int(drop_r * 0.92), drop_bot - drop_r),
        ],
        fill=(56, 189, 248, 255),
    )
    draw.ellipse(
        (cx - drop_r, drop_bot - 2 * drop_r, cx + drop_r, drop_bot),
        fill=(14, 165, 233, 255),
    )

    # Q tail slash in crystalline cyan
    draw.line(
        [(int(s * 0.58), int(s * 0.58)), (int(s * 0.78), int(s * 0.78))],
        fill=(56, 189, 248, 255),
        width=int(s * 0.065),
    )

    return img.resize((size, size), Image.LANCZOS)


# ---------- 1. Brand Logo & Icons ----------
logo_512 = create_quavite_logo(512)
logo_512.save(OUT / "brand" / "icon-512.png", optimize=True)
logo_512.resize((256, 256), Image.LANCZOS).save(OUT / "brand" / "logo.png", optimize=True)
logo_512.resize((180, 180), Image.LANCZOS).save(OUT / "brand" / "apple-icon.png", optimize=True)
print("wrote brand/logo.png, brand/icon-512.png, brand/apple-icon.png")

# ---------- 2. Editorial Stills ----------
f_start = chrome_frame(1)
f_valve = chrome_frame(48)
f_mid1 = chrome_frame(80)
f_exploded = chrome_frame(121)
f_mid2 = chrome_frame(160)
f_assembled = chrome_frame(200)
f_end = chrome_frame(240)

t_start = titanium_frame(1)
t_mid = titanium_frame(60)
t_select = titanium_frame(96)
t_flow = titanium_frame(140)

save_webp(f_start, OUT / "images" / "hero.webp", 86)
save_webp(f_start, OUT / "images" / "hero-poster.webp", 86)
save_webp(f_end, OUT / "images" / "sequence-poster.webp", 86)
save_webp(f_exploded, OUT / "images" / "facility.webp", 86)
save_webp(t_select, OUT / "images" / "brand-film-poster.webp", 84)
save_webp(crop_ratio(f_valve, 1080, 540, 1200, 4 / 3), OUT / "images" / "sealing.webp", 86)
save_webp(crop_ratio(f_mid2, 960, 540, 1080, 4 / 5), OUT / "images" / "packing.webp", 86)
save_webp(f_assembled, OUT / "images" / "lineup.webp", 86)
save_webp(t_mid, OUT / "images" / "bond.webp", 86)
save_webp(t_flow, OUT / "images" / "made-for-them.webp", 86)
save_webp(crop_ratio(f_exploded, 920, 540, 1080, 4 / 5), OUT / "images" / "treat-moment.webp", 86)

# Manufacturing card JPEG
f_mid1.convert("RGB").save(OUT / "images" / "imagen.jpeg", "JPEG", quality=88, optimize=True)
print("wrote images/imagen.jpeg")

# ---------- 3. Product Imagery (4:5 aspect ratio, 860x1075) ----------
p_chrome_1 = crop_ratio(f_start, 1180, 480, 1080, 4 / 5)
p_chrome_2 = crop_ratio(f_assembled, 1080, 520, 1080, 4 / 5)
p_titanium_1 = crop_ratio(t_start, 960, 540, 1080, 4 / 5)
p_titanium_2 = crop_ratio(t_select, 980, 540, 1080, 4 / 5)
p_aragon_1 = crop_ratio(f_exploded, 920, 540, 1080, 4 / 5)
p_aragon_2 = crop_ratio(f_mid1, 900, 540, 1080, 4 / 5)

save_webp(p_chrome_1, OUT / "images" / "products" / "quavite-chrome-1.webp")
save_webp(p_chrome_2, OUT / "images" / "products" / "quavite-chrome-2.webp")
save_webp(p_titanium_1, OUT / "images" / "products" / "quavite-titanium-1.webp")
save_webp(p_titanium_2, OUT / "images" / "products" / "quavite-titanium-2.webp")
save_webp(p_aragon_1, OUT / "images" / "products" / "aragon-cartridge-1.webp")
save_webp(p_aragon_2, OUT / "images" / "products" / "aragon-cartridge-2.webp")

# Also overwrite legacy product filenames so no pet images remain on disk
save_webp(p_chrome_1, OUT / "images" / "products" / "liver-biscuits-1.webp")
save_webp(p_chrome_2, OUT / "images" / "products" / "liver-biscuits-2.webp")
save_webp(p_titanium_1, OUT / "images" / "products" / "dry-food-1.webp")
save_webp(p_titanium_2, OUT / "images" / "products" / "dry-food-2.webp")
save_webp(p_aragon_1, OUT / "images" / "products" / "treat-pouch-1.webp")
save_webp(p_aragon_2, OUT / "images" / "products" / "treat-pouch-2.webp")

# ---------- 4. OpenGraph Image (1200x630) ----------
og = f_exploded.convert("RGB").resize((1200, 675), Image.LANCZOS).crop((0, 22, 1200, 652))
og.save(OUT / "og-image.jpg", "JPEG", quality=88, optimize=True)
print("wrote og-image.jpg", og.size)

# ---------- 5. Preserve Authentic Customer Review & Operational Photos ----------
import shutil

DOWNLOADS = Path("/Users/santiagomunarortiz/Downloads")
(OUT / "images" / "resenas").mkdir(parents=True, exist_ok=True)
(OUT / "images" / "imagenes").mkdir(parents=True, exist_ok=True)

for fname in [
    "foto1-resena.jpeg",
    "foto-resena2.jpeg",
    "foto-resena3.jpeg",
    "foto-resena4.jpeg",
    "foto-resena5.jpeg",
    "foto-resena6.jpeg",
]:
    src_file = DOWNLOADS / fname
    if src_file.exists():
        shutil.copy2(src_file, OUT / "images" / "resenas" / fname)
        print("copied review photo", f"images/resenas/{fname}")

for src_name, dst_names in [
    ("imagen1.jpeg", ["imagen1.jpeg"]),
    ("imagen2.jpeg", ["imagen2.jpeg"]),
    ("iamgen3.jpeg", ["iamgen3.jpeg", "imagen3.jpeg"]),
]:
    src_file = DOWNLOADS / src_name
    if src_file.exists():
        for dst_name in dst_names:
            shutil.copy2(src_file, OUT / "images" / "imagenes" / dst_name)
            print("copied operational photo", f"images/imagenes/{dst_name}")
