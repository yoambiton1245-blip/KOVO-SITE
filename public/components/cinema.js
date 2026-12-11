/**
 * The cinematic layer: smooth scrolling, scroll-driven scenes, text reveals, cursor and magnetic buttons.
 *
 * Built on GSAP + ScrollTrigger and Lenis (self-hosted in /vendor, loaded with `defer` before main.js).
 * Runs only when boot.js marked the page with "motion" (no reduced-motion wish, no Save-Data). Without it,
 * or if the libraries failed to load, the page stays a calm, complete, ordinary page: every scene has a
 * static layout in CSS, and nothing here is needed to read the content or use any feature.
 *
 * Pinned scenes use CSS `position: sticky` inside a tall section (not ScrollTrigger pin spacers), which
 * keeps iOS scrolling native and lets the layout be correct before any script runs.
 * Only transforms, opacity and clip-path are animated (GPU friendly).
 */

import { canUse3D, mark3DFailed } from "./kitchen3d/support.js";
import { PROJECTS } from "../config/projects.js";

const html = document.documentElement;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const fine = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;
// Scrub (seconds a scrubbed scene takes to catch up with the scroll). Lenis already glides the scroll itself, so on
// top of it a scene needs little or no extra lag: stacking two smoothings is what makes a page feel stuck. Touch
// screens scroll natively (no Lenis), so their scenes get a little smoothing of their own.
let glide = false;
const scrub = (withLenis, native) => (glide ? withLenis : native);

export function initCinema() {
  if (!html.classList.contains("motion")) return;
  const { gsap, ScrollTrigger } = window;
  if (!gsap || !ScrollTrigger) { html.classList.remove("motion", "play-intro"); return; }

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
  gsap.defaults({ ease: "expo.out", duration: 1.4 });

  try {
    const lenis = smoothScroll(gsap, ScrollTrigger);
    glide = !!lenis;
    story(gsap, ScrollTrigger);
    titles(gsap);
    reel(gsap, ScrollTrigger);
    gallery(gsap, ScrollTrigger);
    designer(gsap);
    chapters(ScrollTrigger);
    about(gsap);
    process(gsap, ScrollTrigger);
    quotes(gsap);
    contact(gsap);
    footer(gsap);
    header(ScrollTrigger);
    if (fine()) { cursor(gsap); magnetic(gsap); }
  } catch (err) {
    // A failure in the decorative layer must never hide content: undo everything, fall back to the calm page
    console.error(err);
    ScrollTrigger.getAll().forEach(t => t.kill());
    gsap.globalTimeline.getChildren(true, true, false).forEach(tw => { gsap.set(tw.targets(), { clearProps: "all" }); tw.kill(); });
    html.classList.remove("motion", "has-cursor");
    return;
  }
  html.classList.add("cinema-ready");

  // Content above a scene can change height after load (gallery, filters, designer, fonts):
  // re-measure every trigger whenever the page height changes.
  let t;
  new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => ScrollTrigger.refresh(), 160); }).observe(document.body);
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

/* ------------------------------------------------------------------ */
/* Text splitting: each word gets a clipping mask (.sw) and a moving inner span (.sw-i).
   Only wraps text nodes, so links, <strong> and the exact text stay as they are. */
export function splitWords(el) {
  if (!el) return [];
  if (el._words) return el._words;
  const words = [];
  const walk = node => {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        if (!n.textContent.trim()) return;
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(document.createTextNode(part)); return; }
          const w = document.createElement("span");
          const i = document.createElement("span");
          w.className = "sw";
          i.className = "sw-i";
          i.textContent = part;
          w.append(i);
          frag.append(w);
          words.push(i);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.classList.contains("sw")) walk(n);
    });
  };
  walk(el);
  el._words = words;
  return words;
}

/* Rise words out of their masks when the element scrolls into view. */
function riseOnEnter(gsap, el, opts = {}) {
  const words = splitWords(el);
  if (!words.length) return;
  gsap.from(words, {
    yPercent: 118, rotate: opts.rotate ?? 3, duration: opts.duration ?? 1.6, stagger: opts.stagger ?? 0.055,
    ease: "expo.out",
    scrollTrigger: { trigger: el, start: opts.start || "top 88%", once: true }
  });
}

/* ------------------------------------------------------------------ */
function smoothScroll(gsap, ScrollTrigger) {
  const Lenis = window.Lenis;
  // Touch screens keep their native scrolling (it is already smooth and the OS knows best)
  if (!Lenis || !fine()) return null;
  // One instance, one clock. Lenis moves the real window scroll, so ScrollTrigger needs no scroller proxy: it is
  // updated on every Lenis frame, and Lenis is stepped by GSAP's ticker (autoRaf off: no second animation loop).
  // lerp 0.1 = each wheel step eases out over about half a second: smooth, but it answers the wheel at once.
  const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1, smoothWheel: true, autoRaf: false });
  lenis.on("scroll", ScrollTrigger.update);
  const tick = time => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  addEventListener("pagehide", e => { if (!e.persisted) { gsap.ticker.remove(tick); lenis.destroy(); } });

  // Same-page links glide; the URL hash is kept. The skip link stays native so keyboard focus moves with it.
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.classList.contains("skip-link") || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
    const id = decodeURIComponent(a.getAttribute("href").slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    e.preventDefault();
    // Lenis honours each section's CSS scroll-margin-top (which already clears the fixed header)
    lenis.scrollTo(id === "top" ? 0 : target, { duration: 1.6, easing: t => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2) });
    if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
  });

  // Freeze the page under the mobile menu and the photo lightbox
  const lb = $("#lightbox");
  const sync = () => (document.body.classList.contains("menu-open") || (lb && !lb.hidden) ? lenis.stop() : lenis.start());
  const mo = new MutationObserver(sync);
  mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  if (lb) mo.observe(lb, { attributes: true, attributeFilter: ["hidden"] });
  return lenis;
}

/* Section titles marked data-split rise out of masks. */
function titles(gsap) {
  $$("[data-split]").forEach(el => riseOnEnter(gsap, el));
}

/* ------------------------------------------------------------------ */
/* Reel: the projects marked `reel` in config/projects.js, side by side in one long horizontal track. Scrolling down
   moves the track sideways (to the right: the page reads right to left). Each panel opens as it comes in from the
   left, its photo drifts slower than its frame (depth), panels shrink a little away from the centre and their
   captions fade in near it. Everything is computed from the track position: no layout is read while scrolling. */
function reel(gsap, ScrollTrigger) {
  const root = $(".reel");
  if (!root) return;
  const sticky = $(".reel-sticky", root), track = $(".reel-track", root);
  const items = PROJECTS.filter(p => p.reel).sort((a, b) => a.reel - b.reel);
  if (!items.length) { root.remove(); return; }

  const els = items.map((p, i) => {
    const fig = document.createElement("figure");
    fig.className = "reel-item " + (p.width && p.width < 1400 ? "is-port" : "is-land");
    const frame = document.createElement("div");
    frame.className = "reel-frame";
    const img = new Image();
    img.alt = "";
    img.decoding = "async";
    img.loading = i < 2 ? "eager" : "lazy";
    if (p.small && p.width) { img.srcset = `${p.small} 800w, ${p.image} ${p.width}w`; img.sizes = "(max-width: 700px) 84vw, 60vw"; }
    img.src = p.image;
    frame.append(img);
    const cap = document.createElement("figcaption");
    cap.className = "reel-cap";
    [["reel-idx", String(i + 1).padStart(2, "0")], ["reel-title", p.title], ["reel-spec", p.spec || ""]].forEach(([c, t]) => {
      const span = document.createElement("span");
      span.className = c; span.textContent = t; cap.append(span);
    });
    fig.append(frame, cap);
    track.append(fig);
    return { fig, frame, img, cap };
  });
  $(".reel-total", root).textContent = String(items.length).padStart(2, "0");
  const now = $(".reel-now", root), fill = $(".reel-bar-fill", root);

  // geometry at x = 0, measured on refresh only
  let vw = 1, dist = 0, base = [];
  const measure = () => {
    gsap.set(track, { x: 0 });
    const s = sticky.getBoundingClientRect();
    vw = s.width;
    base = els.map(({ fig }) => { const r = fig.getBoundingClientRect(); return r.left - s.left + r.width / 2; });
    const t = track.getBoundingClientRect();
    dist = Math.max(0, t.width - vw);
    // the scroll it takes: a little more than the distance travelled, so the run feels unhurried
    root.style.height = Math.round(window.innerHeight + dist * 1.05) + "px";
  };
  measure();
  ScrollTrigger.addEventListener("refreshInit", measure);

  const setX = gsap.quickSetter(track, "x", "px");
  const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  let active = -1;
  const S = { p: 0 };
  const put = (e, key, el, prop, v) => { if (e[key] !== v) { e[key] = v; el.style[prop] = v; } };
  const apply = () => {
    const x = S.p * dist;
    setX(x);
    let best = 0, bestD = 9;
    els.forEach((e, i) => {
      const c = (base[i] + x - vw / 2) / vw;                 // -1 = left edge, 0 = centre, +1 = right edge
      const a = Math.abs(c);
      if (a < bestD) { bestD = a; best = i; }
      if (a > 1.6) return;                                    // far off screen: leave it
      const r = smooth((c + 1.05) / 0.6);                     // opening as it arrives from the left
      const k = 1 - r;
      // write a style only when it changes: an unchanged clip or caption costs no paint
      put(e, "clip", e.frame, "clipPath", k > 0.001 ? `inset(${(k * 12).toFixed(1)}% 0% ${(k * 12).toFixed(1)}% ${(k * 100).toFixed(1)}%)` : "none");
      put(e, "fs", e.frame, "transform", `scale(${(1 - Math.min(a, 1) * 0.07).toFixed(4)})`);
      put(e, "is", e.img, "transform", `translateX(${(-Math.max(-1.3, Math.min(1.3, c)) * 6).toFixed(2)}%) scale(${(1.04 + k * 0.12).toFixed(4)})`);
      const o = 1 - smooth((a - 0.32) / 0.4);
      put(e, "co", e.cap, "opacity", o.toFixed(2));
      put(e, "ct", e.cap, "transform", `translateY(${((1 - o) * 18).toFixed(1)}px)`);
    });
    if (best !== active) { active = best; if (now) now.textContent = String(best + 1).padStart(2, "0"); }
    if (fill) fill.style.transform = `scaleX(${S.p.toFixed(4)})`;
  };
  gsap.to(S, {
    p: 1, ease: "none", onUpdate: apply,
    scrollTrigger: { trigger: root, start: "top top", end: "bottom bottom", scrub: scrub(0.4, 0.6), invalidateOnRefresh: true }
  });
  // the first panels open as the scene rises into view
  gsap.fromTo(track, { yPercent: 8 }, { yPercent: 0, ease: "none", scrollTrigger: { trigger: root, start: "top bottom", end: "top top", scrub: scrub(true, 0.3) } });
  apply();
}

/* ------------------------------------------------------------------ */
/* Gallery grid: frames open from the bottom edge as they arrive; photos drift inside their frames. */
function gallery(gsap, ScrollTrigger) {
  const grid = $("#gallery");
  if (!grid) return;
  const desktop = () => window.matchMedia("(min-width: 701px)").matches;

  const setup = () => {
    $$(".g-item[data-index]", grid).forEach(fig => {
      if (fig._cine) return;
      fig._cine = true;
      const frame = $(".g-frame", fig);
      const img = $("img", fig);
      if (!frame || !img) return;
      gsap.set(img, { scale: 1.12 });
      fig._reveal = gsap.fromTo(frame, { clipPath: "inset(100% 0% 0% 0%)" }, {
        clipPath: "inset(0% 0% 0% 0%)", duration: 1.5, ease: "expo.inOut",
        scrollTrigger: { trigger: fig, start: "top 90%", once: true }
      });
      if (desktop()) {
        gsap.fromTo(img, { yPercent: -5 }, { yPercent: 5, ease: "none", scrollTrigger: { trigger: frame, start: "top bottom", end: "bottom top", scrub: scrub(true, 0.3) } });
      }
      const btn = $(".g-btn", fig);
      btn?.addEventListener("pointerenter", () => gsap.to(img, { scale: 1.2, duration: 1.4, ease: "expo.out" }));
      btn?.addEventListener("pointerleave", () => gsap.to(img, { scale: 1.12, duration: 1.4, ease: "expo.out" }));
    });
    ScrollTrigger.refresh();
  };

  // After a filter or "show all", photos the visitor asked for appear at once (the gallery fades them itself)
  const showNow = () => $$(".g-item[data-index]:not([hidden])", grid).forEach(fig => {
    if (fig._reveal && fig._reveal.progress() < 1) { fig._reveal.scrollTrigger?.kill(); fig._reveal.progress(1); }
  });

  grid.addEventListener("gallery:render", setup);
  grid.addEventListener("gallery:filter", showNow);
  if ($(".g-item[data-index]", grid)) setup();
}

/* ------------------------------------------------------------------ */
/* Story: one 3D kitchen (components/kitchen3d) behind the opening and "how a kitchen is born".
   The opening shows it finished, in late sun. Scrolling on, it rewinds into its pencil sketch while the statement
   is read, then it is built again step by step and the lights come on; the designer then slides over it.
   Every state is a function of the scroll position (scrubbed), so scrolling back is exact.
   Without WebGL 2 the same story runs on stills of the kitchen (assets/build/step-*.webp). */
const PATH = ["hero", "sketch", "sketch", "build", "build", "island", "hero"]; // camera keyframes, S.cam = 0..6
const SKETCH = 0.13;   // build progress at which the sketch is fully drawn and nothing is built yet

function story(gsap, ScrollTrigger) {
  const root = $(".story");
  if (!root) return;
  const hero = $(".hero", root), build = $(".build", root);
  const canvas = $(".story-canvas", root), shade = $(".story-shade", root), veil = $(".story-veil", root);
  const steps = $$(".build-step", build);
  const count = $(".build-count-now", build), fill = $(".build-bar-fill", build);
  const statementWords = splitWords($(".build-statement", build));
  const mist = document.createElement("div");
  mist.className = "story-mist";
  shade.before(mist);

  /* ---------- scene state, written by the scroll timeline and the entrance ---------- */
  // intro: 0 = the far end of the room, 1 = the opening view; expo: exposure; lights: pendants and LEDs; swing: extra yaw
  const S = { p: 1, cam: 0, yaw: 0, side: 0, intro: 1, expo: 1, lights: 1, swing: 0 };
  const drift = { yaw: 0, pitch: 0, x: 0, y: 0, tx: 0, ty: 0 };
  let k = null;
  let shots = null;
  const showShot = i => { if (shots) shots.forEach((img, n) => img.classList.toggle("is-on", n === i - 1)); };
  const wide = () => window.innerWidth > 900;
  const draw = () => {
    if (!k) return;
    k.setBuild(S.p);
    k.setExposure(S.expo);
    k.setLights(S.lights);
    if (S.intro < 1) k.setView("entrance", PATH[0], S.intro);
    else {
      const i = Math.min(PATH.length - 2, Math.floor(S.cam));
      k.setView(PATH[i], PATH[i + 1], S.cam - i);
    }
    k.setOrbit(S.yaw + S.swing + drift.yaw, drift.pitch);
    // leave room for the step texts: the kitchen moves left on wide screens, up on narrow ones
    k.setShift(wide() ? S.side * 0.13 : 0, wide() ? 0 : S.side * 0.12);
  };

  /* ---------- one scrubbed timeline for the whole story (one owner per property: no tug of war) ---------- */
  const parts = steps.map(st => ({ words: splitWords($(".build-l1", st)), sub: $(".build-l2", st), num: $(".build-num", st) }));
  gsap.set(steps, { opacity: 0 }); // opacity only: screen readers still read every step

  const BUILD = 6.3;                                                   // length of the build part (timeline units)
  const buildScroll = () => Math.max(1, build.offsetHeight - window.innerHeight * 2);
  const H = BUILD * hero.offsetHeight / buildScroll();                 // the opening gets its share of the scroll
  const STEP_AT = [1.15, 2.22, 3.22, 4.32, 5.42].map(t => t + H);     // when each step's text is in

  const tl = gsap.timeline({
    defaults: { ease: "none" },
    onUpdate: draw,
    scrollTrigger: {
      trigger: root, start: "top top", end: () => "+=" + (hero.offsetHeight + buildScroll()), scrub: scrub(0.5, 0.8), invalidateOnRefresh: true,
      onUpdate: self => {
        const time = self.progress * tl.duration();
        const i = Math.max(1, STEP_AT.filter(t => time >= t - 0.05).length);
        if (count) count.textContent = String(i).padStart(2, "0");
        if (fill) fill.style.transform = `scaleX(${Math.max(0, (time - H) / BUILD)})`;
        showShot(time < STEP_AT[0] - 0.2 ? 0 : i);
      }
    }
  });
  const swap = (a, b, t) => {
    const A = parts[a];
    // fromTo with explicit start values: scrolling back always restores a fully visible step
    tl.fromTo(A.words, { yPercent: 0, rotate: 0 }, { yPercent: -120, stagger: 0.02, duration: 0.3, ease: "power3.in", immediateRender: false }, t)
      .fromTo([A.sub, A.num], { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -12, duration: 0.25, ease: "power2.in", immediateRender: false }, t)
      .set(steps[a], { opacity: 0 }, t + 0.32)
      .set(steps[b], { opacity: 1 }, t + 0.32);
    enter(b, t + 0.32);
  };
  const enter = (b, t) => {
    const B = parts[b];
    tl.fromTo(B.words, { yPercent: 120, rotate: 3 }, { yPercent: 0, rotate: 0, stagger: 0.03, duration: 0.45, ease: "expo.out", immediateRender: false }, t)
      .fromTo([B.sub, B.num], { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "power3.out", immediateRender: false }, t + 0.1);
  };
  const to = (vars, t, dur = 1, ease = "power1.inOut") => tl.to(S, { ...vars, duration: dur, ease }, t);

  // The opening scrolls away: the finished kitchen folds back into its sketch
  tl.to(S, { p: SKETCH, cam: 1, ease: "power1.inOut", duration: H }, 0)
    .fromTo(shade, { opacity: 1 }, { opacity: 0, duration: H }, 0)
    .fromTo(mist, { opacity: 0 }, { opacity: 1, ease: "power1.in", duration: H * 0.65 }, H * 0.35)
    .fromTo(".hero-content", { yPercent: 0, autoAlpha: 1 }, { yPercent: -16, autoAlpha: 0, ease: "power1.in", duration: H * 0.6, immediateRender: false }, 0)
    .fromTo(".hero-scroll", { autoAlpha: 1 }, { autoAlpha: 0, duration: H * 0.25, immediateRender: false }, 0)
    .fromTo(statementWords, { opacity: 0 }, { opacity: 0.14, duration: H * 0.3 }, H * 0.7);
  // The statement is read over the sketch, then the mist lifts and step 1 comes in
  tl.to(statementWords, { opacity: 1, stagger: 0.09, duration: 0.3 }, H)
    .to(S, { cam: 2, yaw: -0.1, duration: 1.2 }, H)
    .fromTo(".build-statement", { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -30, duration: 0.3, ease: "power2.in", immediateRender: false }, H + 0.8)
    .to(mist, { opacity: 0, duration: 0.35 }, H + 0.85)
    .fromTo(veil, { opacity: 0 }, { opacity: 1, duration: 0.35 }, H + 0.85)
    .to(S, { side: 1, duration: 0.4, ease: "power2.inOut" }, H + 0.85)
    .set(steps[0], { opacity: 1 }, H + 1.05);
  enter(0, H + 1.05);
  // 2: carcasses rise out of the floor
  swap(0, 1, H + 1.9);
  to({ p: 0.36, cam: 3, yaw: 0 }, H + 1.9, 1.1);
  // 3: fronts arrive
  swap(1, 2, H + 2.9);
  to({ p: 0.555, yaw: 0.12 }, H + 2.9, 1.1);
  // 4: counters, backsplash, sink and appliances; the camera comes close to the island
  swap(2, 3, H + 4.0);
  to({ p: 0.8, cam: 5, yaw: 0 }, H + 4.0, 1.2);
  // 5: pendants drop, the lights warm up, the camera settles back where the story began
  swap(3, 4, H + 5.1);
  to({ p: 1, cam: 6 }, H + 5.1, 1.2);
  tl.to(veil, { opacity: 0.85, duration: 0.6 }, H + 5.6).to({}, { duration: H + BUILD - tl.duration() > 0 ? H + BUILD - tl.duration() : 0.01 });

  // The designer slides over: the kitchen sinks back
  const des = $(".designer");
  if (des) {
    gsap.timeline({ scrollTrigger: { trigger: des, start: "top bottom", end: "top top", scrub: scrub(true, 0.3) } })
      .to(".story-stage", { scale: 0.94, autoAlpha: 0.35, ease: "none" }, 0)
      .to($(".build-sticky", build), { autoAlpha: 0, ease: "none", duration: 0.5 }, 0);
  }

  /* ---------- stills, where the 3D kitchen cannot run ---------- */
  const useStills = () => {
    const box = $(".story-shots", root);
    shots = steps.map(st => {
      const src = $(".build-shot", st);
      const img = new Image();
      img.alt = ""; img.decoding = "async";
      img.src = src.getAttribute("src");
      box.append(img);
      return img;
    });
    ScrollTrigger.refresh();
  };

  /* ---------- the 3D kitchen ---------- */
  let booting = null;
  const boot = () => booting || (booting = (async () => {
    if (!canUse3D()) { useStills(); return false; }
    try {
      const { createKitchen } = await import("./kitchen3d/kitchen3d.js");
      const high = fine() && window.innerWidth >= 900 && (navigator.hardwareConcurrency || 4) >= 4;
      k = await createKitchen(canvas, { quality: high ? "high" : "low", ticker: gsap.ticker });
      if (entering) canvas.style.transition = "none";   // under the curtain: no cross-fade needed
      draw();
      k.render();
      canvas.classList.add("is-live");
      life();
      return true;
    } catch (err) {
      console.error(err);
      mark3DFailed();
      k = null;
      useStills();
      return false;
    }
  })());

  // While the story is on screen: the opening view breathes a little and the camera follows the pointer. This runs
  // on GSAP's ticker (the clock that also steps Lenis and the scroll timeline), and the kitchen draws at the end of
  // the same tick, only when something changed: no extra animation loop, no frame of lag behind the scroll.
  // Frames are watched; a computer that cannot keep up gets a lighter picture, one step at a time.
  const life = () => {
    let on = false, added = false, frames = 0, spent = 0;
    if (fine()) window.addEventListener("pointermove", e => { drift.tx = e.clientX / innerWidth * 2 - 1; drift.ty = e.clientY / innerHeight * 2 - 1; }, { passive: true });
    const tick = (time, dt) => {
      frames++; spent += Math.min(dt, 100);
      if (frames === 90) {
        // slower than ~50 fps on average: drop a step (fewer pixels first, then the ambient occlusion)
        if (spent / frames > 20 && k.level < k.levels) k.degrade();
        frames = spent = 0;
      }
      drift.x += (drift.tx - drift.x) * 0.06; drift.y += (drift.ty - drift.y) * 0.06;
      // the opening breathes; further on the camera only follows the pointer, so it rests when nothing moves
      const open = S.cam < 0.2 && S.intro >= 1 ? 1 : 0;
      const calm = open ? 1 : 0.35;
      drift.yaw = (Math.sin(time / 5.2) * 0.035 * open - drift.x * 0.06) * calm;
      drift.pitch = drift.y * 0.025 * calm;
      draw();
    };
    const set = v => {
      on = v && !document.hidden;
      if (on && !added) { gsap.ticker.add(tick); added = true; frames = spent = 0; }
      else if (!on && added) { gsap.ticker.remove(tick); added = false; }
    };
    ScrollTrigger.create({ trigger: root, start: "top bottom", end: "bottom top", onToggle: self => set(self.isActive) });
    document.addEventListener("visibilitychange", () => set(ScrollTrigger.isInViewport(root)));
    set(ScrollTrigger.isInViewport(root));
  };

  /* ---------- the entrance ----------
     A dark room seen from its far end; the gate opens (first visit), the camera travels in, the light comes up and
     the pendants glow, then the headline rises. The curtain waits for the 3D kitchen, but never long: if it is not
     ready in time the poster plays a shorter version and the 3D kitchen fades in under it later. */
  const words = splitWords($(".hero-title"));
  const curtain = html.classList.contains("play-intro") ? $(".intro") : null;
  const late = performance.now() > 2600 || window.scrollY > 40;   // scripts came very late, or the page reopened lower down
  let entering = !late;
  if (late) {
    if (curtain) curtain.style.display = "none";
    if ("requestIdleCallback" in window) requestIdleCallback(boot, { timeout: 1500 });
    else setTimeout(boot, 400);
    return;
  }
  html.classList.add("intro-js");                                  // from here the curtain is ours (see CSS)
  const dark = document.createElement("div");
  dark.className = "story-dark";
  canvas.after(dark);
  gsap.set([".hero-kicker", ".hero-sub", ".hero-actions", ".hero-scroll"], { autoAlpha: 0 });
  gsap.set([".site-header", ".chapters", ".story-tag"], { opacity: 0 }); // opacity only: the menu stays reachable by keyboard
  gsap.set(words, { yPercent: 120, rotate: 4 });
  Object.assign(S, { intro: 0, expo: 0.14, lights: 0, swing: 0.2 }); // the 3D kitchen starts dark, at the far end
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  const t0 = performance.now();
  const hold = curtain ? 1300 : 0, cap = curtain ? 2900 : 900;

  const play = live => {
    entering = false;
    const tl = gsap.timeline({ onComplete: () => { gsap.set([".site-header", ".chapters", ".story-tag"], { clearProps: "opacity,transform" }); dark.remove(); } });
    if (!live) Object.assign(S, { intro: 1, expo: 1, lights: 1, swing: 0 }); // the 3D kitchen will arrive finished
    let at = 0;
    if (curtain) {
      tl.to(".intro-inner", { autoAlpha: 0, y: -16, duration: 0.55, ease: "power2.in" }, 0)
        .to(".intro-line", { scaleX: 1, duration: 0.8, ease: "expo.inOut" }, 0.15)
        .to(".intro-gate-top", { yPercent: -101, duration: 1.6, ease: "expo.inOut" }, 0.8)
        .to(".intro-gate-bottom", { yPercent: 101, duration: 1.6, ease: "expo.inOut" }, 0.8)
        .to(".intro-line", { autoAlpha: 0, duration: 0.5 }, 0.9)
        .set(curtain, { display: "none" });
      at = 0.8;
    }
    if (live) {
      // the camera travels in from the far end (eased inside setView), swinging round a little
      tl.to(dark, { opacity: 0, duration: 1.4, ease: "power1.out" }, at)
        .to(S, { intro: 1, duration: 3.8, ease: "none" }, at)
        .to(S, { swing: 0, duration: 3.8, ease: "power2.inOut" }, at)
        .to(S, { expo: 1, duration: 2.6, ease: "power2.out" }, at + 0.15)
        .to(S, { lights: 1, duration: 1.4, ease: "power1.inOut" }, at + 1.7);
    } else {
      tl.fromTo(".story-poster img", { scale: 1.24 }, { scale: 1, duration: 3.6, ease: "expo.out" }, at)
        .to(dark, { opacity: 0, duration: 2.4, ease: "power2.out" }, at + 0.1);
    }
    const text = at + (live ? 2.0 : 1.1);
    tl.to(words, { yPercent: 0, rotate: 0, duration: 1.7, stagger: 0.06, ease: "expo.out" }, text)
      .fromTo([".hero-kicker", ".hero-sub", ".hero-actions", ".hero-scroll"], { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 1.4, stagger: 0.1, ease: "power3.out" }, text + 0.45)
      .fromTo(".site-header", { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 1.2, ease: "power3.out" }, text + 0.6)
      .to([".chapters", ".story-tag"], { opacity: 1, duration: 1.2, ease: "power2.out" }, text + 0.9);
    // a visitor who scrolls or presses a key does not have to wait for the film to finish
    const hurry = () => { if (tl.isActive()) tl.timeScale(4); };
    ["wheel", "touchmove", "keydown"].forEach(ev => window.addEventListener(ev, hurry, { once: true, passive: true }));
  };

  (async () => {
    let live = false;
    try {
      live = await Promise.race([boot(), wait(cap).then(() => false)]);
      await wait(Math.max(0, hold - (performance.now() - t0)));
    } finally {
      play(live && !!k);
    }
  })();
}

/* Chapters: the side index of the story lights the chapter on screen. */
function chapters(ScrollTrigger) {
  const nav = $(".chapters");
  if (!nav) return;
  const links = $$("a", nav);
  links.forEach(a => {
    const target = document.getElementById(a.getAttribute("href").slice(1));
    if (!target) return;
    ScrollTrigger.create({
      trigger: target, start: "top 55%", end: "bottom 55%",
      onToggle: self => { if (self.isActive) links.forEach(l => { const on = l === a; l.classList.toggle("is-active", on); on ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current"); }); }
    });
  });
}

/* Designer: the stage opens, the controls arrive one after another. Its own logic is untouched. */
function designer(gsap) {
  const root = $("#design");
  if (!root) return;
  const frame = $(".stage-frame", root);
  if (frame) {
    gsap.fromTo(frame, { clipPath: "inset(12% 8% 12% 8%)" }, {
      clipPath: "inset(0% 0% 0% 0%)", duration: 1.6, ease: "expo.inOut",
      scrollTrigger: { trigger: frame, start: "top 85%", once: true },
      onComplete: () => gsap.set(frame, { clearProps: "clipPath" })
    });
  }
  const blocks = $$(".designer-panel > *", root).filter(el => !el.matches(".dz-status, [data-dz-live]"));
  gsap.from(blocks, {
    autoAlpha: 0, y: 26, duration: 1.1, stagger: 0.08, ease: "power3.out",
    scrollTrigger: { trigger: ".designer-panel", start: "top 85%", once: true },
    onComplete: () => gsap.set(blocks, { clearProps: "opacity,visibility,transform" })
  });
}

/* Story: the photo is unveiled top-down and drifts; the opening line rises word by word. */
function about(gsap) {
  const media = $(".about-media");
  const img = $(".about-img");
  if (media && img) {
    gsap.fromTo(media, { clipPath: "inset(0% 0% 100% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 1.8, ease: "expo.inOut", scrollTrigger: { trigger: media, start: "top 85%", once: true } });
    gsap.fromTo(img, { scale: 1.3 }, { scale: 1.08, duration: 2.2, ease: "expo.out", scrollTrigger: { trigger: media, start: "top 85%", once: true } });
    gsap.fromTo(img, { yPercent: -4 }, { yPercent: 4, ease: "none", scrollTrigger: { trigger: ".about", start: "top bottom", end: "bottom top", scrub: scrub(true, 0.3) } });
  }
  const lead = $(".about-lead");
  if (lead) riseOnEnter(gsap, lead, { stagger: 0.025, start: "top 85%" });
}

/* Process: a timeline line draws itself as you scroll; each step lights up when the line reaches it. */
function process(gsap, ScrollTrigger) {
  const list = $(".steps");
  if (!list) return;
  const steps = $$(".step", list);
  let marks = [];
  const measure = () => {
    const box = list.getBoundingClientRect();
    const vertical = window.matchMedia("(max-width: 1000px)").matches;
    marks = steps.map(s => {
      const r = s.getBoundingClientRect();
      return vertical ? (r.top - box.top + 12) / box.height : (box.right - r.right + 4) / box.width;
    });
  };
  measure();
  ScrollTrigger.addEventListener("refreshInit", measure);
  gsap.fromTo(list, { "--p": 0 }, {
    "--p": 1, ease: "none",
    scrollTrigger: {
      trigger: list, start: "top 80%", end: "bottom 72%", scrub: scrub(0.4, 0.6),
      onUpdate: self => steps.forEach((s, i) => s.classList.toggle("is-active", self.progress >= marks[i] - 0.01))
    }
  });
}

/* Testimonials: each quote is read in, word by word, like a voice. */
function quotes(gsap) {
  $$(".quote").forEach(q => {
    q.classList.remove("reveal");
    const words = splitWords($("blockquote", q));
    gsap.fromTo(words, { opacity: 0.1 }, { opacity: 1, stagger: 0.022, duration: 0.6, ease: "power1.out", scrollTrigger: { trigger: q, start: "top 82%", once: true } });
    gsap.from($("figcaption", q), { autoAlpha: 0, y: 14, duration: 1, ease: "power3.out", delay: 0.4, scrollTrigger: { trigger: q, start: "top 82%", once: true } });
  });
}

/* Contact: details and fields arrive in a calm cascade. */
function contact(gsap) {
  const rows = $$(".contact-links li");
  if (rows.length) gsap.from(rows, { autoAlpha: 0, x: 24, duration: 1.1, stagger: 0.07, ease: "power3.out", scrollTrigger: { trigger: ".contact-links", start: "top 88%", once: true } });
  const fields = $$(".contact-form > :not(.hp)");
  if (fields.length) {
    gsap.from(fields, {
      autoAlpha: 0, y: 22, duration: 1, stagger: 0.06, ease: "power3.out",
      scrollTrigger: { trigger: ".contact-form", start: "top 85%", once: true },
      onComplete: () => gsap.set(fields, { clearProps: "opacity,visibility,transform" })
    });
  }
}

/* Footer: a giant KOVO rises as the page ends. */
function footer(gsap) {
  const word = $(".footer-giant span");
  if (!word) return;
  gsap.fromTo(word, { yPercent: 70 }, { yPercent: 0, ease: "none", scrollTrigger: { trigger: ".site-footer", start: "top bottom", end: "bottom bottom", scrub: scrub(true, 0.3) } });
}

/* Header: steps aside while reading down, returns the moment you scroll up. */
function header(ScrollTrigger) {
  const el = $("#siteHeader");
  if (!el) return;
  ScrollTrigger.create({
    start: 0, end: "max",
    onUpdate: self => {
      const hide = self.direction === 1 && self.scroll() > window.innerHeight * 0.6 && !document.body.classList.contains("menu-open");
      el.classList.toggle("is-hidden", hide);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Custom cursor (mouse only): a dot and a trailing ring; grows over links, says "צפייה" over photos. */
function cursor(gsap) {
  const c = $(".cursor");
  if (!c) return;
  html.classList.add("has-cursor");
  const dot = $(".cursor-dot", c), ring = $(".cursor-ring", c), label = $(".cursor-label", c);
  const dx = gsap.quickTo(dot, "x", { duration: 0.12, ease: "power3" }), dy = gsap.quickTo(dot, "y", { duration: 0.12, ease: "power3" });
  const rx = gsap.quickTo(ring, "x", { duration: 0.5, ease: "power3" }), ry = gsap.quickTo(ring, "y", { duration: 0.5, ease: "power3" });
  let shown = false;
  addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    if (!shown) { shown = true; gsap.set([dot, ring], { x: e.clientX, y: e.clientY }); c.classList.add("is-on"); }
    dx(e.clientX); dy(e.clientY); rx(e.clientX); ry(e.clientY);
    const t = e.target instanceof Element ? e.target : null;
    const typing = t?.closest("input, textarea, select, [contenteditable]");
    const view = t?.closest(".g-btn");
    const link = t?.closest("a, button, label, summary, [role='tab']");
    c.classList.toggle("is-hidden", !!typing);
    c.classList.toggle("is-view", !!view && !typing);
    c.classList.toggle("is-link", !!link && !view && !typing);
    label.textContent = view ? "צפייה" : "";
  }, { passive: true });
  document.addEventListener("pointerleave", () => { c.classList.remove("is-on"); shown = false; });
  addEventListener("pointerdown", () => c.classList.add("is-down"), { passive: true });
  addEventListener("pointerup", () => c.classList.remove("is-down"), { passive: true });
}

/* Magnetic buttons (used sparingly: the main calls to action). */
function magnetic(gsap) {
  $$("[data-magnetic]").forEach(el => {
    const x = gsap.quickTo(el, "x", { duration: 0.6, ease: "power3" });
    const y = gsap.quickTo(el, "y", { duration: 0.6, ease: "power3" });
    el.addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      x((e.clientX - (r.left + r.width / 2)) * 0.22);
      y((e.clientY - (r.top + r.height / 2)) * 0.3);
    });
    el.addEventListener("pointerleave", () => { gsap.to(el, { x: 0, y: 0, duration: 1, ease: "elastic.out(1, 0.45)" }); });
  });
}
