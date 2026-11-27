export type FrameSource = {
  /** Number of frames available in this set. */
  count: number;
  /** Returns the URL for a 0-based frame index. Order is preserved exactly. */
  url: (index: number) => string;
};

/** Builds a FrameSource for zero-padded files like `/sequence/desktop/frame_001.webp?v=samba-pet`. */
export function paddedFrames(base: string, count: number, pad = 3, ext = "webp"): FrameSource {
  return {
    count,
    url: (i) => `${base}/frame_${String(i + 1).padStart(pad, "0")}.${ext}?v=samba-pet`,
  };
}

/**
 * Progressive-refinement load order: coarse keyframes first (every 16th),
 * then every 8th, 4th, 2nd and finally all — so any scroll position quickly has
 * a nearby frame to show, without downloading everything up-front in order.
 */
export function refinementOrder(count: number, focus = 0): number[] {
  const seen = new Uint8Array(count);
  const order: number[] = [];
  for (const step of [16, 8, 4, 2, 1]) {
    const pass: number[] = [];
    for (let i = 0; i < count; i += step) if (!seen[i]) pass.push(i);
    if (!seen[count - 1] && step === 16) pass.push(count - 1);
    pass.sort((a, b) => Math.abs(a - focus) - Math.abs(b - focus));
    for (const i of pass) {
      if (seen[i]) continue;
      seen[i] = 1;
      order.push(i);
    }
  }
  return order;
}

/**
 * Responsive cover-fit draw for Mobile, Tablet, and Desktop:
 * Blends seamlessly into Samba Pet's Azul Tinta (`#192B46`).
 */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cw: number,
  ch: number,
  focalX = 0.5,
) {
  const ir = img.naturalWidth / img.naturalHeight;
  const cr = cw / ch;

  ctx.fillStyle = "#192B46";
  ctx.fillRect(0, 0, cw, ch);

  let dw: number;
  let dh: number;
  let dy: number;

  if (cr < 1.1) {
    const heightRatio = cr < 0.68 ? 0.68 : 0.8;
    dh = ch * heightRatio;
    dw = Math.max(cw, dh * ir);
    dy = (ch - dh) * (cr < 0.68 ? 0.54 : 0.5);
  } else if (ir > cr) {
    dh = ch;
    dw = ch * ir;
    dy = (ch - dh) / 2;
  } else {
    dw = cw;
    dh = cw / ir;
    dy = (ch - dh) / 2;
  }

  const dx = Math.min(0, Math.max(cw - dw, cw / 2 - focalX * dw));
  ctx.drawImage(img, dx, dy, dw, dh);
}

/** Linear interpolation across [progress, focalX] keyframes. */
export function focalAt(points: Array<[number, number]> | undefined, progress: number): number {
  if (!points?.length) return 0.5;
  if (progress <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [p1, x1] = points[i];
    const [p0, x0] = points[i - 1];
    if (progress <= p1) return x0 + ((progress - p0) / (p1 - p0 || 1)) * (x1 - x0);
  }
  return points[points.length - 1][1];
}

type NavigatorHints = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
};

/** Lighter experience on small screens, low-memory devices or Data Saver. */
export function shouldUseLiteSequence(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as NavigatorHints;
  return (
    window.matchMedia("(max-width: 767px)").matches ||
    (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) ||
    nav.connection?.saveData === true ||
    nav.connection?.effectiveType === "2g"
  );
}
