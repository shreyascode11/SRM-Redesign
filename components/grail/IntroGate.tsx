"use client";

import { useEffect, useRef, useState } from "react";

/** How many screens of scrolling the gate takes. Lower = faster. Keep in step with .grail-intro-spacer (100svh + this). */
const INTRO_SCREENS = 2;

const FRAMES = 73;
const src = (i: number) => `/media/intro/f-${String(i + 1).padStart(3, "0")}.webp`;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Put the reader at the top of the hero and stop there: smooth scrolling (Lenis, see lib/motion-scenes) and a
 * phone's own fling both keep moving after a jump, which carried people straight past the hero.
 */
function land() {
  const html = document.documentElement;
  window.dispatchEvent(new CustomEvent("srm:land", { detail: { y: 0 } }));
  window.scrollTo(0, 0);
  html.style.overflow = "hidden";
  window.setTimeout(() => {
    html.style.overflow = "";
  }, 500);
}

/**
 * The opening: a camera glide towards the SRM gate that plays as you scroll, then melts into the homepage.
 * A short image sequence on a canvas (smooth in every browser, nothing autoplays, no sound). It is shown only on the
 * first visit of a session, and never in Lite Mode, with reduced motion, or on a Save-Data connection; the page's
 * head script decides that before first paint (html[data-intro="on"]), so nothing jumps. Everything here is
 * decorative: the page's real heading and content sit underneath, in the HTML, from the start.
 */
export function IntroGate({ label, hint, skip, loading }: { label: string; hint: string; skip: string; loading: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const cv = canvas.current;
    const box = root.current;
    if (html.dataset.intro !== "on" || !cv || !box) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    // Load every other frame first (a coarse but complete glide), then the frames in between.
    const imgs: (HTMLImageElement | null)[] = Array(FRAMES).fill(null);
    let loaded = 0;
    const order = [...Array(FRAMES).keys()].sort((a, b) => (a % 2) - (b % 2) || a - b);
    let alive = true;
    const pump = (k: number) => {
      if (!alive || k >= order.length) return;
      const i = order[k]!;
      const im = new Image();
      im.onload = im.onerror = () => {
        if (im.naturalWidth) imgs[i] = im;
        loaded++;
        setReady(loaded / FRAMES);
        draw();
        pump(k + 4); // four downloads at a time
      };
      im.src = src(i);
    };
    // The first frame is the backdrop, so it starts now; the other frames wait until the page itself has finished
    // loading, so the intro never slows the page it introduces.
    pump(0);
    const rest = () => [1, 2, 3].forEach(pump);
    if (document.readyState === "complete") window.setTimeout(rest, 300);
    else window.addEventListener("load", () => window.setTimeout(rest, 300), { once: true });

    let progress = 0;
    let shown = -1;
    const pick = () => {
      const want = Math.round(progress * (FRAMES - 1));
      for (let d = 0; d < FRAMES; d++) {
        const a = imgs[want - d] ?? imgs[want + d];
        if (a) return a;
      }
      return null;
    };
    function draw() {
      const im = pick();
      if (!im) return;
      const w = cv!.width;
      const h = cv!.height;
      // "Cover": fill the screen, cropping the sides on a phone, with a slow push-in as you scroll.
      const zoom = 1 + progress * 0.08;
      const s = Math.max(w / im.naturalWidth, h / im.naturalHeight) * zoom;
      ctx!.drawImage(im, (w - im.naturalWidth * s) / 2, (h - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s);
    }
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cv.width = Math.round(window.innerWidth * dpr);
      cv.height = Math.round(window.innerHeight * dpr);
      draw();
    };
    size();

    // The spacer is 300svh tall; the page's own content starts 200svh down (INTRO_SCREENS screens of scrolling). The glide plays over the first 85% of that
    // and the picture fades out over the last 25%, as the camera passes under the gate.
    let frame = 0;
    let completed = false;
    const header = document.querySelector("header");
    const unlock = () => header?.removeAttribute("inert");

    const tick = () => {
      frame = 0;
      if (completed) return;
      const D = window.innerHeight * INTRO_SCREENS;
      const y = window.scrollY;
      progress = clamp(y / (D * 0.85));
      const fade = clamp((y - D * 0.75) / (D * 0.25));
      box.style.opacity = String(1 - fade);
      if (fade >= 1) {
        box.style.visibility = "hidden";
        box.style.pointerEvents = "none";
        box.style.display = "none";
        completed = true;
        unlock();
        // The intro is over for this visit: collapse its scroll space and land on the hero (where the picture just
        // faded to), so scrolling back up reaches the hero instead of an empty stretch.
        delete html.dataset.intro;
        land();
        try {
          sessionStorage.setItem("srm-intro-seen", "1");
        } catch {
          // Storage blocked
        }
        setDone(true);
      } else {
        box.style.visibility = "visible";
        box.style.pointerEvents = fade > 0.4 ? "none" : "auto";
      }
      const idx = Math.round(progress * (FRAMES - 1));
      if (idx !== shown) {
        shown = idx;
        draw();
      }
    };
    const onScroll = () => {
      if (!frame && !completed) frame = requestAnimationFrame(tick);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", size);
    tick();

    // While the intro covers the screen, keep the page behind it out of the tab order.
    header?.setAttribute("inert", "");
    const watch = window.setInterval(() => {
      if (completed || box.style.visibility === "hidden" || html.dataset.intro !== "on") unlock();
      else header?.setAttribute("inert", "");
    }, 300);

    return () => {
      alive = false;
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", size);
      cancelAnimationFrame(frame);
      clearInterval(watch);
      unlock();
    };
  }, []);

  function leave() {
    try {
      sessionStorage.setItem("srm-intro-seen", "1");
    } catch {
      // ignore
    }
    const html = document.documentElement;
    delete html.dataset.intro; // the spacer collapses, the page is where it should be
    if (root.current) {
      root.current.style.visibility = "hidden";
      root.current.style.display = "none";
      root.current.style.pointerEvents = "none";
    }
    document.querySelector("header")?.removeAttribute("inert");
    setDone(true);
    land();
  }

  return (
    <>
      <div className="grail-intro-spacer" aria-hidden="true" />
      <div ref={root} className="grail-intro" role="group" aria-label={label}>
        <canvas ref={canvas} aria-hidden="true" className="grail-intro-canvas" />
        <div aria-hidden="true" className="grail-intro-shade" />
        <button type="button" onClick={leave} className="grail-intro-skip">
          {skip}
        </button>
        <div className="grail-intro-copy" aria-hidden={done}>
          <p className="grail-intro-name">SRM</p>
          <p className="grail-intro-hint">
            {ready < 0.5 ? loading : hint}
            <span aria-hidden="true" className="grail-intro-chev" />
          </p>
          <div aria-hidden="true" className="grail-intro-bar">
            <span style={{ transform: `scaleX(${ready})`, opacity: ready >= 1 ? 0 : 1 }} />
          </div>
        </div>
      </div>
    </>
  );
}
