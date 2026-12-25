import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PREVIEW_PORT = Number(process.env.SAMBA_LAB_PORT ?? 3199);
const CDP_PORT = Number(process.env.SAMBA_CDP_PORT ?? 9322);
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class CdpSession {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  private listeners = new Map<string, Array<(params: Record<string, unknown>) => void>>();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    this.ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          id?: number;
          method?: string;
          params?: Record<string, unknown>;
          result?: unknown;
          error?: { message?: string };
        };
        if (typeof msg.id === "number") {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            if (msg.error) {
              entry.reject(new Error(msg.error.message ?? "CDP error"));
            } else {
              entry.resolve(msg.result);
            }
          }
        } else if (msg.method) {
          const handlers = this.listeners.get(msg.method);
          if (handlers) {
            for (const fn of handlers) fn(msg.params ?? {});
          }
        }
      } catch {
        // Ignore malformed frame
      }
    });
  }

  static async connect(wsUrl: string): Promise<CdpSession> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => reject(new Error("CDP WebSocket connect timeout")), 8000);
      ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolve(new CdpSession(ws));
      });
      ws.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("CDP WebSocket connection error"));
      });
    });
  }

  on(method: string, fn: (params: Record<string, unknown>) => void): () => void {
    const list = this.listeners.get(method) ?? [];
    list.push(fn);
    this.listeners.set(method, list);
    return () => {
      const cur = this.listeners.get(method) ?? [];
      this.listeners.set(
        method,
        cur.filter((x) => x !== fn),
      );
    };
  }

  async send<T = Record<string, unknown>>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, 20_000);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v as T);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs<T = unknown>(expression: string): Promise<T> {
    const res = await this.send<{
      result?: { value?: T };
      exceptionDetails?: { text?: string };
    }>("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return (res.result?.value ?? null) as T;
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      // Ignore
    }
  }
}

const OBSERVER_INIT_SCRIPT = `
(() => {
  window.__sambaPerf = {
    lcpMs: 0,
    lcpElement: "",
    cls: 0,
    longTasks: [],
    delayedFrames: 0,
    totalFrames: 0
  };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__sambaPerf.lcpMs = Math.max(window.__sambaPerf.lcpMs, e.startTime || 0);
        if (e.element) {
          window.__sambaPerf.lcpElement = e.element.tagName + (e.element.src ? ":" + e.element.src.split("/").pop() : "");
        }
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) {
          window.__sambaPerf.cls += (e.value || 0);
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__sambaPerf.longTasks.push({
          start: Math.round(e.startTime),
          duration: Math.round(e.duration)
        });
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {}
})();
`;

async function waitForHttpReady(url: string, timeoutMs = 25_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry
    }
    await sleep(300);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function openFreshTab(): Promise<{ targetId: string; session: CdpSession }> {
  const putRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, {
    method: "PUT",
  });
  const info = (await putRes.json()) as { id: string; webSocketDebuggerUrl: string };
  const session = await CdpSession.connect(info.webSocketDebuggerUrl);
  await session.send("Page.enable");
  await session.send("Runtime.enable");
  await session.send("Network.enable");
  await session.send("Performance.enable");
  await session.send("Page.addScriptToEvaluateOnNewDocument", {
    source: OBSERVER_INIT_SCRIPT,
  });
  return { targetId: info.id, session };
}

async function closeTab(targetId: string, session: CdpSession): Promise<void> {
  session.close();
  await fetch(`http://127.0.0.1:${CDP_PORT}/json/close/${targetId}`).catch(() => undefined);
}

interface NetworkCounters {
  totalRequests: number;
  duplicateUrlsCount: number;
  byType: Record<string, { count: number; bytes: number }>;
  videoUrlsRequestedBeforeScroll: string[];
}

function attachNetworkTracker(session: CdpSession): {
  reset: () => void;
  markScrolled: () => void;
  snapshot: () => NetworkCounters;
} {
  let reqTypes = new Map<string, string>();
  let urlCounts = new Map<string, number>();
  let byType: Record<string, { count: number; bytes: number }> = {};
  let videoUrlsBeforeScroll = new Set<string>();
  let hasScrolled = false;

  session.on("Network.requestWillBeSent", (p) => {
    const reqId = String(p.requestId ?? "");
    const type = String(p.type ?? "Other");
    const req = (p.request ?? {}) as { url?: string };
    const url = String(req.url ?? "");
    if (!url || url.startsWith("data:")) return;
    reqTypes.set(reqId, type);
    urlCounts.set(url, (urlCounts.get(url) ?? 0) + 1);
    if (!byType[type]) byType[type] = { count: 0, bytes: 0 };
    byType[type]!.count += 1;
    if (!hasScrolled && (type === "Media" || /\.mp4(\?|$)/i.test(url))) {
      videoUrlsBeforeScroll.add(url);
    }
  });

  session.on("Network.loadingFinished", (p) => {
    const reqId = String(p.requestId ?? "");
    const bytes = Number(p.encodedDataLength ?? 0);
    const type = reqTypes.get(reqId) ?? "Other";
    if (!byType[type]) byType[type] = { count: 0, bytes: 0 };
    byType[type]!.bytes += Math.max(0, bytes);
  });

  return {
    reset: () => {
      reqTypes = new Map();
      urlCounts = new Map();
      byType = {};
      videoUrlsBeforeScroll = new Set();
      hasScrolled = false;
    },
    markScrolled: () => {
      hasScrolled = true;
    },
    snapshot: () => {
      let totalRequests = 0;
      let duplicateUrlsCount = 0;
      for (const [, count] of urlCounts.entries()) {
        totalRequests += count;
        if (count > 1) duplicateUrlsCount += count - 1;
      }
      return {
        totalRequests,
        duplicateUrlsCount,
        byType: JSON.parse(JSON.stringify(byType)),
        videoUrlsRequestedBeforeScroll: Array.from(videoUrlsBeforeScroll),
      };
    },
  };
}

async function navigateAndWait(session: CdpSession, url: string, settleMs = 1300): Promise<void> {
  const loadedPromise = new Promise<void>((resolve) => {
    const off = session.on("Page.loadEventFired", () => {
      off();
      resolve();
    });
    setTimeout(() => {
      off();
      resolve();
    }, 12_000);
  });
  await session.send("Page.navigate", { url });
  await loadedPromise;
  await sleep(settleMs);
}

async function saveScreenshot(session: CdpSession, outFile: string): Promise<void> {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const res = await session.send<{ data: string }>("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
  });
  fs.writeFileSync(outFile, Buffer.from(res.data, "base64"));
}

async function collectDomAndPerfMetrics(
  session: CdpSession,
  netTracker: ReturnType<typeof attachNetworkTracker>,
) {
  // Measure 1.5s idle + smooth scroll down & up for delayed frames and offscreen animations
  const preScrollDom = await session.evalJs<{
    runningAnimationsTotal: number;
    runningAnimationsInViewport: number;
    runningAnimationsOffscreen: number;
    animationNames: string[];
    videosWithSrcBeforeScroll: string[];
    playingVideosCount: number;
  }>(`(() => {
    const vh = window.innerHeight || 800;
    const anims = (document.getAnimations ? document.getAnimations() : []).filter(a => a.playState === "running");
    let inView = 0;
    let offscreen = 0;
    const names = [];
    for (const a of anims) {
      const el = a.effect && a.effect.target ? a.effect.target : null;
      names.push(a.animationName || a.id || "waapi");
      if (el && el.getBoundingClientRect) {
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh && r.width > 0 && r.height > 0) inView++;
        else offscreen++;
      } else {
        offscreen++;
      }
    }
    const vids = Array.from(document.querySelectorAll("video"));
    return {
      runningAnimationsTotal: anims.length,
      runningAnimationsInViewport: inView,
      runningAnimationsOffscreen: offscreen,
      animationNames: names.slice(0, 12),
      videosWithSrcBeforeScroll: vids.map(v => v.currentSrc || v.getAttribute("src") || "").filter(Boolean),
      playingVideosCount: vids.filter(v => !v.paused).length
    };
  })()`);

  netTracker.markScrolled();

  const scrollJitter = await session.evalJs<{
    totalFrames: number;
    delayedFramesOver34ms: number;
    maxFrameDeltaMs: number;
    offscreenAnimationsAtBottom: number;
  }>(`new Promise((resolve) => {
    let frames = 0;
    let delayed = 0;
    let maxDelta = 0;
    let last = performance.now();
    const start = last;
    const maxScroll = Math.max(800, document.documentElement.scrollHeight - window.innerHeight);
    function step(now) {
      const dt = now - last;
      last = now;
      frames++;
      if (dt > 34) delayed++;
      if (dt > maxDelta) maxDelta = dt;
      const elapsed = now - start;
      const t = Math.min(1, elapsed / 900);
      window.scrollTo(0, Math.round(maxScroll * Math.sin(t * Math.PI * 0.5)));
      if (elapsed < 950) {
        requestAnimationFrame(step);
      } else {
        const vh = window.innerHeight || 800;
        const anims = (document.getAnimations ? document.getAnimations() : []).filter(a => a.playState === "running");
        let off = 0;
        for (const a of anims) {
          const el = a.effect && a.effect.target ? a.effect.target : null;
          if (el && el.getBoundingClientRect) {
            const r = el.getBoundingClientRect();
            if (!(r.bottom > 0 && r.top < vh)) off++;
          }
        }
        window.scrollTo(0, 0);
        resolve({
          totalFrames: frames,
          delayedFramesOver34ms: delayed,
          maxFrameDeltaMs: Math.round(maxDelta * 10) / 10,
          offscreenAnimationsAtBottom: off
        });
      }
    }
    requestAnimationFrame(step);
  })`);

  await sleep(180);

  const webVitals = await session.evalJs<{
    lcpMs: number;
    lcpElement: string;
    cls: number;
    longTasksCount: number;
    longTasksTotalMs: number;
  }>(`(() => {
    const p = window.__sambaPerf || { lcpMs: 0, lcpElement: "", cls: 0, longTasks: [] };
    const totalLt = (p.longTasks || []).reduce((s, x) => s + (x.duration || 0), 0);
    return {
      lcpMs: Math.round(p.lcpMs || 0),
      lcpElement: p.lcpElement || "",
      cls: Math.round((p.cls || 0) * 10000) / 10000,
      longTasksCount: (p.longTasks || []).length,
      longTasksTotalMs: Math.round(totalLt)
    };
  })()`);

  const cdpPerf = await session.send<{
    metrics: Array<{ name: string; value: number }>;
  }>("Performance.getMetrics");
  const metricMap = Object.fromEntries(cdpPerf.metrics.map((m) => [m.name, m.value]));

  return {
    webVitals,
    mainThread: {
      taskDurationMs: Math.round((metricMap.TaskDuration ?? 0) * 1000),
      scriptDurationMs: Math.round((metricMap.ScriptDuration ?? 0) * 1000),
      layoutDurationMs: Math.round((metricMap.LayoutDuration ?? 0) * 1000),
      recalcStyleDurationMs: Math.round((metricMap.RecalcStyleDuration ?? 0) * 1000),
      layoutCount: metricMap.LayoutCount ?? 0,
      recalcStyleCount: metricMap.RecalcStyleCount ?? 0,
    },
    preScrollDom,
    scrollJitter,
    network: netTracker.snapshot(),
  };
}

async function runMain() {
  const phaseArg =
    process.argv.find((a) => a.startsWith("--phase="))?.split("=")[1]?.trim() || "before";
  const artifactsDir = path.join(process.cwd(), "artifacts");
  const shotsDir = path.join(artifactsDir, "screenshots", phaseArg);
  fs.mkdirSync(shotsDir, { recursive: true });

  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `samba-lab-db-${phaseArg}-`));
  const tmpChromeDir = fs.mkdtempSync(path.join(os.tmpdir(), `samba-lab-chrome-${phaseArg}-`));

  let nextProc: ChildProcess | null = null;
  let chromeProc: ChildProcess | null = null;

  try {
    // 1. Start local Next.js production server on isolated synthetic DB
    const nextBin = path.join(process.cwd(), "node_modules", ".bin", "next");
    nextProc = spawn(nextBin, ["start", "-p", String(PREVIEW_PORT)], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        QUAVITE_DATA_DIR: tmpDataDir,
        SAMBA_PET_USE_POSTGRES: "false",
        DATABASE_URL: "",
        POSTGRES_URL: "",
      },
      stdio: "ignore",
    });

    await waitForHttpReady(`${BASE_URL}/`);

    // 2. Launch headless Google Chrome
    chromeProc = spawn(
      CHROME_PATH,
      [
        "--headless=new",
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${tmpChromeDir}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-networking",
        "--disable-sync",
        "--mute-audio",
      ],
      { stdio: "ignore" },
    );

    await waitForHttpReady(`http://127.0.0.1:${CDP_PORT}/json/version`);
    const versionInfo = (await (
      await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)
    ).json()) as { Browser?: string; "User-Agent"?: string; "V8-Version"?: string };

    // 3. Capture comparable screenshots across all 4 required viewports
    const viewports = [
      { label: "360x800", width: 360, height: 800, mobile: true, dpr: 2 },
      { label: "390x844", width: 390, height: 844, mobile: true, dpr: 3 },
      { label: "1280x720", width: 1280, height: 720, mobile: false, dpr: 1 },
      { label: "1440x900", width: 1440, height: 900, mobile: false, dpr: 2 },
    ];

    for (const vp of viewports) {
      const { targetId, session } = await openFreshTab();
      try {
        await session.send("Emulation.setDeviceMetricsOverride", {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: vp.dpr,
          mobile: vp.mobile,
        });
        await session.send("Network.clearBrowserCookies");
        await session.send("Network.clearBrowserCache");

        // (a) Home first visit with cookie consent banner
        await navigateAndWait(session, `${BASE_URL}/`, 1200);
        await session.evalJs(`try { localStorage.removeItem("sambapet_consent"); } catch {}`);
        await navigateAndWait(session, `${BASE_URL}/`, 1200);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-01-home-cookies.png`));

        // (b) Home after closing cookie consent banner
        await session.evalJs(`(() => {
          const btn = document.getElementById("consent-accept");
          if (btn) btn.click();
        })()`);
        await sleep(350);
        await saveScreenshot(
          session,
          path.join(shotsDir, `${vp.label}-02-home-cookies-closed.png`),
        );

        // (c) Menu / Food Finder selector
        if (vp.mobile) {
          await session.evalJs(`(() => {
            const menuBtn = Array.from(document.querySelectorAll("header button")).find(b => (b.getAttribute("aria-label") || "").toLowerCase().includes("menú") || (b.getAttribute("aria-label") || "").toLowerCase().includes("menu"));
            if (menuBtn) menuBtn.click();
          })()`);
          await sleep(350);
          await saveScreenshot(session, path.join(shotsDir, `${vp.label}-03-mobile-menu.png`));
          await session.evalJs(`(() => {
            const finderBtn = Array.from(document.querySelectorAll("button")).find(b => (b.textContent || "").includes("Encuentra su alimento"));
            if (finderBtn) finderBtn.click();
          })()`);
        } else {
          await session.evalJs(`(() => {
            const btn = document.querySelector('[data-testid="nav-food-finder-btn"]');
            if (btn) btn.click();
          })()`);
        }
        await sleep(400);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-04-food-finder.png`));

        // (d) Catalog
        await navigateAndWait(session, `${BASE_URL}/products`, 1000);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-05-catalog.png`));

        // (e) PDP default bag variant + switching to box/pack variant + reviews panel
        await navigateAndWait(
          session,
          `${BASE_URL}/products/galletas-de-higado-samba-pet`,
          1100,
        );
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-06-pdp-bag.png`));

        await session.evalJs(`(() => {
          const varBtns = Array.from(document.querySelectorAll("fieldset button"));
          if (varBtns[2]) varBtns[2].click();
          else if (varBtns[1]) varBtns[1].click();
          window.scrollTo(0, 0);
        })()`);
        await sleep(350);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-07-pdp-box-variant.png`));

        // Add to cart & capture cart drawer
        await session.evalJs(`(() => {
          const submitBtn = document.querySelector('form button[type="submit"]');
          if (submitBtn) submitBtn.click();
        })()`);
        await sleep(700);
        await session.evalJs(`(() => {
          const cartBtn = document.getElementById("header-cart");
          if (cartBtn) cartBtn.click();
        })()`);
        await sleep(450);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-08-cart-drawer.png`));

        // Checkout + open keyboard simulation on mobile
        await navigateAndWait(session, `${BASE_URL}/checkout`, 1000);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-09-checkout.png`));

        if (vp.mobile) {
          await session.send("Emulation.setDeviceMetricsOverride", {
            width: vp.width,
            height: Math.max(380, vp.height - 280),
            deviceScaleFactor: vp.dpr,
            mobile: true,
          });
          await session.evalJs(`(() => {
            const inp = document.querySelector("input[type='email'], input[type='text']");
            if (inp) { inp.focus(); inp.scrollIntoView({ block: "center" }); }
          })()`);
          await sleep(300);
          await saveScreenshot(
            session,
            path.join(shotsDir, `${vp.label}-10-keyboard-open.png`),
          );
          await session.send("Emulation.setDeviceMetricsOverride", {
            width: vp.width,
            height: vp.height,
            deviceScaleFactor: vp.dpr,
            mobile: true,
          });
        }

        // Reviews & Distributors
        await navigateAndWait(session, `${BASE_URL}/resenas`, 900);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-11-reviews.png`));

        await navigateAndWait(session, `${BASE_URL}/distribuidores`, 900);
        await saveScreenshot(session, path.join(shotsDir, `${vp.label}-12-distributors.png`));
      } finally {
        await closeTab(targetId, session);
      }
    }

    // 4. Reproducible Performance Profiles (1 First/Cold Visit + 3 Repeated Warm Loads per profile)
    const profiles = [
      {
        id: "desktop_1280x720_normal",
        width: 1280,
        height: 720,
        mobile: false,
        cpuRate: 1,
        throttleNet: false,
      },
      {
        id: "mobile_390x844_normal",
        width: 390,
        height: 844,
        mobile: true,
        cpuRate: 1,
        throttleNet: false,
      },
      {
        id: "mobile_390x844_cpu4x",
        width: 390,
        height: 844,
        mobile: true,
        cpuRate: 4,
        throttleNet: false,
      },
      {
        id: "mobile_390x844_sim4g",
        width: 390,
        height: 844,
        mobile: true,
        cpuRate: 2,
        throttleNet: true,
      },
    ];

    const profileResults: Record<string, unknown> = {};

    for (const prof of profiles) {
      const { targetId, session } = await openFreshTab();
      const netTracker = attachNetworkTracker(session);
      try {
        await session.send("Emulation.setDeviceMetricsOverride", {
          width: prof.width,
          height: prof.height,
          deviceScaleFactor: prof.mobile ? 3 : 1,
          mobile: prof.mobile,
        });
        await session.send("Emulation.setCPUThrottlingRate", { rate: prof.cpuRate });
        if (prof.throttleNet) {
          await session.send("Network.emulateNetworkConditions", {
            offline: false,
            latency: 150,
            downloadThroughput: Math.floor((1.6 * 1024 * 1024) / 8),
            uploadThroughput: Math.floor((750 * 1024) / 8),
          });
        }

        // Cold first visit
        await session.send("Network.clearBrowserCache");
        await session.send("Network.clearBrowserCookies");
        netTracker.reset();
        await navigateAndWait(session, `${BASE_URL}/`, prof.throttleNet ? 2200 : 1300);
        const coldFirstVisit = await collectDomAndPerfMetrics(session, netTracker);

        // 3 repeated warm loads
        const warmRuns = [];
        for (let i = 0; i < 3; i++) {
          netTracker.reset();
          await navigateAndWait(session, `${BASE_URL}/`, prof.throttleNet ? 1800 : 1100);
          warmRuns.push(await collectDomAndPerfMetrics(session, netTracker));
        }

        profileResults[prof.id] = {
          config: prof,
          coldFirstVisit,
          warmRuns,
        };
      } finally {
        await closeTab(targetId, session);
      }
    }

    // 5. Interaction latency measurements on mobile (menu, select weight, open reviews, add to cart, return from checkout)
    const { targetId: intTarget, session: intSession } = await openFreshTab();
    let interactionTimingsMs: Record<string, number> = {};
    try {
      await intSession.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 3,
        mobile: true,
      });
      await navigateAndWait(intSession, `${BASE_URL}/`, 1000);
      const openMenuMs = await intSession.evalJs<number>(`new Promise((resolve) => {
        const t0 = performance.now();
        const btn = Array.from(document.querySelectorAll("header button")).find(b => (b.getAttribute("aria-label") || "").toLowerCase().includes("men"));
        if (btn) btn.click();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round((performance.now() - t0) * 10) / 10)));
      })`);

      await navigateAndWait(
        intSession,
        `${BASE_URL}/products/galletas-de-higado-samba-pet`,
        1000,
      );
      const selectWeightMs = await intSession.evalJs<number>(`new Promise((resolve) => {
        const t0 = performance.now();
        const btns = Array.from(document.querySelectorAll("fieldset button"));
        if (btns[1]) btns[1].click();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round((performance.now() - t0) * 10) / 10)));
      })`);

      const openReviewsMs = await intSession.evalJs<number>(`new Promise((resolve) => {
        const t0 = performance.now();
        const btn = Array.from(document.querySelectorAll("button")).find(b => (b.textContent || "").includes("Reseñas"));
        if (btn) btn.click();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round((performance.now() - t0) * 10) / 10)));
      })`);

      await navigateAndWait(
        intSession,
        `${BASE_URL}/products/galletas-de-higado-samba-pet`,
        900,
      );
      const addToCartMs = await intSession.evalJs<number>(`new Promise((resolve) => {
        const t0 = performance.now();
        const btn = document.querySelector('form button[type="submit"]');
        if (btn) btn.click();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round((performance.now() - t0) * 10) / 10)));
      })`);
      await sleep(500);

      const tBack0 = performance.now();
      await navigateAndWait(intSession, `${BASE_URL}/checkout`, 700);
      await navigateAndWait(
        intSession,
        `${BASE_URL}/products/galletas-de-higado-samba-pet`,
        700,
      );
      const returnFromCheckoutMs = Math.round(performance.now() - tBack0);

      interactionTimingsMs = {
        openMenuMs,
        selectWeightMs,
        openReviewsMs,
        addToCartOptimisticFrameMs: addToCartMs,
        checkoutRoundTripMs: returnFromCheckoutMs,
      };
    } finally {
      await closeTab(intTarget, intSession);
    }

    // 6. Alternating A/B/A/B Offscreen Animation & Video Experiment (4x CPU mobile)
    const abExperimentRuns = [];
    for (const cond of ["A_CURRENT_1", "B_PAUSED_1", "A_CURRENT_2", "B_PAUSED_2"] as const) {
      const { targetId, session } = await openFreshTab();
      try {
        await session.send("Emulation.setDeviceMetricsOverride", {
          width: 390,
          height: 844,
          deviceScaleFactor: 3,
          mobile: true,
        });
        await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await navigateAndWait(session, `${BASE_URL}/`, 1100);

        const isPausedIntervention = cond.startsWith("B_");
        const interventionCheck = await session.evalJs<{
          interventionApplied: boolean;
          runningAnimationsAfterIntervention: number;
          videosPausedCount: number;
        }>(`(() => {
          const apply = ${isPausedIntervention ? "true" : "false"};
          if (apply) {
            const st = document.createElement("style");
            st.textContent = "*, *::before, *::after { animation-play-state: paused !important; }";
            document.head.appendChild(st);
            document.querySelectorAll("video").forEach(v => { v.pause(); v.removeAttribute("src"); });
          }
          const running = (document.getAnimations ? document.getAnimations() : []).filter(a => a.playState === "running").length;
          const vidsPaused = Array.from(document.querySelectorAll("video")).filter(v => v.paused).length;
          return {
            interventionApplied: apply,
            runningAnimationsAfterIntervention: running,
            videosPausedCount: vidsPaused
          };
        })()`);

        const m0 = await session.send<{ metrics: Array<{ name: string; value: number }> }>(
          "Performance.getMetrics",
        );
        await sleep(2500); // 2.5s idle observation under 4x CPU
        const m1 = await session.send<{ metrics: Array<{ name: string; value: number }> }>(
          "Performance.getMetrics",
        );
        const map0 = Object.fromEntries(m0.metrics.map((x) => [x.name, x.value]));
        const map1 = Object.fromEntries(m1.metrics.map((x) => [x.name, x.value]));

        abExperimentRuns.push({
          condition: cond,
          ...interventionCheck,
          idle2500msTaskDeltaMs: Math.round(((map1.TaskDuration ?? 0) - (map0.TaskDuration ?? 0)) * 1000),
          idle2500msScriptDeltaMs: Math.round(
            ((map1.ScriptDuration ?? 0) - (map0.ScriptDuration ?? 0)) * 1000,
          ),
          idle2500msRecalcStyleDelta: (map1.RecalcStyleCount ?? 0) - (map0.RecalcStyleCount ?? 0),
        });
      } finally {
        await closeTab(targetId, session);
      }
    }

    // 7. Real-Browser DOM & UX Assertions (Variant URL Sync + Reload + Back, Reviews Drawer Focus/Scroll/Variant Preservation, Video On-Demand Load, SW Scope Isolation)
    const { targetId: uxTarget, session: uxSession } = await openFreshTab();
    let browserUxAssertions: Record<string, unknown> = {};
    try {
      await uxSession.send("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 3,
        mobile: true,
      });
      await navigateAndWait(
        uxSession,
        `${BASE_URL}/products/galletas-de-higado-samba-pet`,
        1000,
      );
      await uxSession.evalJs(`(() => {
        const b = document.getElementById("consent-accept");
        if (b) b.click();
      })()`);
      await sleep(250);

      // Select Caja x 12 variant -> check ?sku=SNK-001-CAJA12 & CTA 'Agregar caja al carrito'
      const afterBoxClick = await uxSession.evalJs<{
        search: string;
        skuBadge: string;
        ctaText: string;
      }>(`(() => {
        const boxBtn = document.querySelector('button[data-variant-sku="SNK-001-CAJA12"]');
        if (boxBtn) boxBtn.click();
        return {
          search: window.location.search,
          skuBadge: (document.querySelector('[data-testid="pdp-active-sku"]')?.textContent || "").trim(),
          ctaText: (document.querySelector('[data-testid="pdp-primary-add-btn"]')?.textContent || "").trim()
        };
      })()`);
      await sleep(200);
      const afterBoxState = await uxSession.evalJs<{
        search: string;
        skuBadge: string;
        ctaText: string;
      }>(`(() => ({
        search: window.location.search,
        skuBadge: (document.querySelector('[data-testid="pdp-active-sku"]')?.textContent || "").trim(),
        ctaText: (document.querySelector('[data-testid="pdp-primary-add-btn"]')?.textContent || "").trim()
      }))()`);

      // Reload page -> verify Caja x 12 remains selected from ?sku=SNK-001-CAJA12
      await navigateAndWait(
        uxSession,
        `${BASE_URL}/products/galletas-de-higado-samba-pet?sku=SNK-001-CAJA12`,
        950,
      );
      const afterReloadSku = await uxSession.evalJs<string>(
        `document.querySelector('[data-testid="pdp-active-sku"]')?.textContent?.trim() || ""`,
      );

      // Scroll slightly, focus & click Reviews button, then press Escape -> verify focus, scroll, and SKU preserved!
      await uxSession.evalJs(`window.scrollTo(0, 120)`);
      await sleep(150);
      await uxSession.evalJs(`(() => {
        const revBtn = document.querySelector('[data-testid="pdp-verified-rating-summary"]');
        if (revBtn) { revBtn.focus(); revBtn.click(); }
      })()`);
      await sleep(350);
      const drawerOpened = await uxSession.evalJs<boolean>(
        `Boolean(document.querySelector('[data-testid="unified-reviews-drawer"]'))`,
      );
      await saveScreenshot(uxSession, path.join(shotsDir, `390x844-13-reviews-drawer.png`));

      await uxSession.evalJs(
        `window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`,
      );
      await sleep(250);
      const afterReviewsEscape = await uxSession.evalJs<{
        drawerClosed: boolean;
        focusRestoredToTrigger: boolean;
        scrollYPreserved: boolean;
        skuStillCaja12: boolean;
      }>(`(() => ({
        drawerClosed: !document.querySelector('[data-testid="unified-reviews-drawer"]'),
        focusRestoredToTrigger: document.activeElement?.getAttribute("data-testid") === "pdp-verified-rating-summary",
        scrollYPreserved: Math.abs(window.scrollY - 120) <= 12,
        skuStillCaja12: (document.querySelector('[data-testid="pdp-active-sku"]')?.textContent || "").includes("SNK-001-CAJA12")
      }))()`);

      // Verify secondary video on homepage attaches src when user clicks Play, and public "/" has 0 storefront service workers
      await navigateAndWait(uxSession, `${BASE_URL}/`, 900);
      const videoAndSwCheck = await uxSession.evalJs<{
        videoSrcBeforeClick: string;
        videoSrcAfterClick: string;
        publicRootSwCount: number;
      }>(`(async () => {
        const vid = document.querySelector("video[data-video-src]");
        const before = vid ? (vid.getAttribute("src") || "") : "NOT_MOUNTED_YET";
        window.scrollTo(0, document.documentElement.scrollHeight * 0.55);
        await new Promise(r => setTimeout(r, 450));
        const vidAfterScroll = document.querySelector("video[data-video-src]");
        if (vidAfterScroll && !vidAfterScroll.getAttribute("src")) {
          const playBtn = Array.from(document.querySelectorAll("button")).find(b => (b.getAttribute("aria-label") || "").includes("video comercial"));
          if (playBtn) playBtn.click();
          await new Promise(r => setTimeout(r, 150));
        }
        const after = vidAfterScroll ? (vidAfterScroll.getAttribute("src") || "") : "";
        const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
        const rootSws = regs.filter(r => !r.scope.includes("/admin"));
        return {
          videoSrcBeforeClick: before,
          videoSrcAfterClick: after,
          publicRootSwCount: rootSws.length
        };
      })()`);

      browserUxAssertions = {
        afterBoxClick: afterBoxState.search ? afterBoxState : afterBoxClick,
        afterReloadSku,
        drawerOpened,
        afterReviewsEscape,
        videoAndSwCheck,
      };
    } finally {
      await closeTab(uxTarget, uxSession);
    }

    const report = {
      phase: phaseArg,
      capturedAt: new Date().toISOString(),
      environment: {
        browser: versionInfo.Browser ?? "HeadlessChrome",
        v8Version: versionInfo["V8-Version"] ?? "",
        userAgent: versionInfo["User-Agent"] ?? "",
        platform: `${os.platform()} ${os.release()} (${os.arch()})`,
        previewUrl: BASE_URL,
        isolatedDbDir: tmpDataDir,
      },
      screenshotsDir: path.relative(process.cwd(), shotsDir),
      screenshotsCount: fs.readdirSync(shotsDir).length,
      profiles: profileResults,
      interactionTimingsMs,
      abAlternatingOffscreenExperiment: abExperimentRuns,
      browserUxAssertions,
    };

    const outJson = path.join(artifactsDir, `lab-metrics-${phaseArg}.json`);
    fs.writeFileSync(outJson, JSON.stringify(report, null, 2), "utf8");
    console.log(
      JSON.stringify(
        {
          ok: true,
          phase: phaseArg,
          browser: report.environment.browser,
          screenshotsCount: report.screenshotsCount,
          outJson: path.relative(process.cwd(), outJson),
          mobileNormalWarm0: (
            profileResults.mobile_390x844_normal as { warmRuns?: unknown[] }
          )?.warmRuns?.[0],
          mobileCpu4xCold: (
            profileResults.mobile_390x844_cpu4x as { coldFirstVisit?: unknown }
          )?.coldFirstVisit,
          interactionTimingsMs,
          abAlternatingOffscreenExperiment: abExperimentRuns,
          browserUxAssertions,
        },
        null,
        2,
      ),
    );
  } finally {
    if (chromeProc) chromeProc.kill("SIGKILL");
    if (nextProc) nextProc.kill("SIGTERM");
    await sleep(300);
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
    fs.rmSync(tmpChromeDir, { recursive: true, force: true });
  }
}

runMain().catch((err) => {
  console.error(err);
  process.exit(1);
});
