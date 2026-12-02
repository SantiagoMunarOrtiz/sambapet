export type FrameSource = {
  /** Number of frames available in this set. */
  count: number;
  /** Returns the URL for a 0-based frame index. Order is preserved exactly. */
  url: (index: number) => string;
};

export type MobilePerformanceTier = "ULTRA_LITE" | "MOBILE_BALANCED" | "DESKTOP_FULL";

export interface MobilePerformanceProfile {
  tier: MobilePerformanceTier;
  isLite: boolean;
  isMobileViewport: boolean;
  dprCap: number;
  maxCanvasWidth: number;
  frameStride: number;
  introFps: number;
  introMaxFrame: number;
  preloadConcurrency: number;
}

/** Builds a FrameSource for zero-padded files like `/sequence/desktop/frame_001.webp?v=samba-pet`. */
export function paddedFrames(base: string, count: number, pad = 3, ext = "webp"): FrameSource {
  return {
    count,
    url: (i) => `${base}/frame_${String(i + 1).padStart(pad, "0")}.${ext}?v=samba-pet`,
  };
}

/**
 * Progressive-refinement load order: coarse keyframes first (every 16th),
 * then every 8th, 4th, 2nd and finally all (respecting `stride` on mobile so
 * low/mid-tier devices don't decode more bitmaps than needed in RAM).
 */
export function refinementOrder(count: number, focus = 0, minStep = 1): number[] {
  const seen = new Uint8Array(count);
  const order: number[] = [];
  const effectiveMinStep = Math.max(1, Math.floor(minStep));
  const steps = [16, 8, 4, 2, 1].filter((s) => s >= effectiveMinStep);
  if (!steps.includes(effectiveMinStep)) {
    steps.push(effectiveMinStep);
  }

  for (const step of steps) {
    const pass: number[] = [];
    for (let i = 0; i < count; i += step) if (!seen[i]) pass.push(i);
    if (!seen[count - 1] && step === steps[0]) pass.push(count - 1);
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
  const nw = img.naturalWidth || cw;
  const nh = img.naturalHeight || ch;
  const ir = nw / Math.max(1, nh);
  const cr = cw / Math.max(1, ch);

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
  ctx.drawImage(img, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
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
  hardwareConcurrency?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
};

/** Lighter experience on small screens, low-memory devices or Data Saver. */
export function shouldUseLiteSequence(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as NavigatorHints;
  return (
    window.matchMedia("(max-width: 767px)").matches ||
    window.matchMedia("(pointer: coarse)").matches ||
    (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) ||
    nav.connection?.saveData === true ||
    nav.connection?.effectiveType === "2g" ||
    nav.connection?.effectiveType === "3g"
  );
}

/**
 * Automatically detects the optimal performance profile for the current device,
 * viewport, CPU core count, RAM budget, and network conditions.
 */
export function detectMobilePerformanceProfile(): MobilePerformanceProfile {
  if (typeof window === "undefined") {
    return {
      tier: "DESKTOP_FULL",
      isLite: false,
      isMobileViewport: false,
      dprCap: 1.75,
      maxCanvasWidth: 1920,
      frameStride: 1,
      introFps: 24,
      introMaxFrame: 215,
      preloadConcurrency: 4,
    };
  }

  const nav = navigator as NavigatorHints;
  const isMobileViewport = window.matchMedia("(max-width: 767px)").matches;
  const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const mem = nav.deviceMemory ?? 4;
  const cores = nav.hardwareConcurrency ?? 4;
  const saveData = nav.connection?.saveData === true;
  const netType = nav.connection?.effectiveType ?? "4g";

  const isLowEndOrConstrained =
    saveData ||
    netType === "2g" ||
    netType === "slow-2g" ||
    netType === "3g" ||
    mem <= 2 ||
    (isMobileViewport && cores <= 4);

  if (isLowEndOrConstrained) {
    return {
      tier: "ULTRA_LITE",
      isLite: true,
      isMobileViewport: true,
      dprCap: 1.0,
      maxCanvasWidth: 720,
      frameStride: 1,
      introFps: 24,
      introMaxFrame: 107,
      preloadConcurrency: 4,
    };
  }

  if (isMobileViewport || isCoarsePointer || mem <= 4) {
    return {
      tier: "MOBILE_BALANCED",
      isLite: true,
      isMobileViewport,
      dprCap: 1.25,
      maxCanvasWidth: 960,
      frameStride: 1,
      introFps: 24,
      introMaxFrame: 107,
      preloadConcurrency: 4,
    };
  }

  return {
    tier: "DESKTOP_FULL",
    isLite: false,
    isMobileViewport: false,
    dprCap: 1.75,
    maxCanvasWidth: 1920,
    frameStride: 1,
    introFps: 24,
    introMaxFrame: 215,
    preloadConcurrency: 6,
  };
}

/**
 * Real-time Adaptive FPS & Frame-Time Governor.
 * Monitors actual draw durations and frame intervals; if it detects frame drops on mobile,
 * it automatically lowers canvas DPR / resolution cap so the animation never freezes.
 */
export class AdaptiveFrameGovernor {
  public dprCap: number;
  public maxCanvasWidth: number;
  public frameStride: number;
  private slowFrameStreak = 0;
  private downgradeLevel = 0;

  constructor(profile: MobilePerformanceProfile) {
    this.dprCap = profile.dprCap;
    this.maxCanvasWidth = profile.maxCanvasWidth;
    this.frameStride = profile.frameStride;
  }

  /**
   * Records how long a canvas draw took (`drawDurationMs`) and returns `true`
   * if the governor automatically stepped down resolution to protect 60fps fluidity.
   */
  recordDrawCost(drawDurationMs: number): boolean {
    if (this.downgradeLevel >= 2) return false;

    if (drawDurationMs > 9.5) {
      this.slowFrameStreak += 1;
    } else if (drawDurationMs < 5) {
      this.slowFrameStreak = Math.max(0, this.slowFrameStreak - 1);
    }

    if (this.slowFrameStreak >= 3) {
      this.slowFrameStreak = 0;
      this.downgradeLevel += 1;
      this.dprCap = Math.max(0.85, Number((this.dprCap * 0.82).toFixed(2)));
      this.maxCanvasWidth = Math.max(540, Math.round(this.maxCanvasWidth * 0.82));
      this.frameStride = Math.min(4, this.frameStride + 1);
      return true;
    }

    return false;
  }
}

