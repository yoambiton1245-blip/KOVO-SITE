/**
 * "עצב את המטבח שלך" – kitchen designer UI.
 * Renders the controls from the shared catalog, keeps an undo history, shares designs as links
 * (the choices travel inside the link: no server storage),
 * exports a snapshot and builds the WhatsApp message.
 *
 * Two renderers: the 3D kitchen (components/kitchen3d, WebGL 2) wherever it can run, and the photo
 * recolouring engine (engine.js) as the fallback (no WebGL 2, or Save-Data). The 3D kitchen has every
 * area (island, handles too); the photo only the areas it has.
 */
import { CATEGORIES, FINISHES, STYLES, SIZES, DEFAULT_SIZE, DEFAULT_STATE, findOption, withSignature } from "../../shared/kitchenCatalog.js";
import { KITCHENS } from "../../config/designer/kitchens.js";
import { SITE } from "../../config/site.config.js";
import { encodeDesign, decodeDesign } from "../../shared/designLink.js";
import { KitchenRenderer } from "./engine.js";
import { summarize, buildWhatsappMessage } from "./whatsappMessage.js";
import { canUse3D, mark3DFailed } from "../kitchen3d/support.js";

const STORAGE_KEY = "kovo.designer.v1";
const clone = s => JSON.parse(JSON.stringify(s));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const storage = {
  get() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch { return null; } },
  set(v) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); } catch { /* private mode */ } }
};

function swatchStyle(el, opt, mode3d) {
  if (opt.original) { el.classList.add(mode3d ? "is-none" : "is-original"); return; }
  el.style.backgroundColor = opt.color;
  if (opt.metal) el.classList.add("is-metal");
  if (opt.texture && !mode3d) el.style.backgroundImage = `url("assets/designer/textures/${opt.texture}.webp")`;
}

const VIEWS_3D = [["designer", "מבט כללי"], ["island", "האי"], ["wall", "קיר העבודה"], ["tall", "הארונות הגבוהים"]];
// 3D: choosing an area's tab brings the camera to where that area shows best
const TAB_VIEW = { upper: "wall", lower: "designer", island: "island", counter: "island", handles: "tall", backsplash: "wall" };

/** A small plan of each kitchen size (top view): the tall units, the base run and the island, to scale. */
function sizePlan(id) {
  const P = {
    compact: { x0: -2.1, island: [0.05, 1.75] },
    family: { x0: -2.9, island: [-0.35, 2.15] },
    signature: { x0: -3.5, island: [-0.6, 2.3] }
  }[id];
  const X = x => (2 + (x + 3.6) / 6.6 * 60).toFixed(1);
  return `<svg class="dz-size-plan" viewBox="0 0 64 30" aria-hidden="true">
    <path d="M${X(P.x0)} 3H${X(2.9)}" />
    <rect x="${X(P.x0)}" y="3" width="${(X(-0.9) - X(P.x0)).toFixed(1)}" height="6" />
    <rect x="${X(-0.9)}" y="3" width="${(X(2.9) - X(-0.9)).toFixed(1)}" height="5" class="is-base" />
    <rect x="${X(P.island[0])}" y="16" width="${(X(P.island[1]) - X(P.island[0])).toFixed(1)}" height="8" />
  </svg>`;
}

export function initDesigner({ reduceMotion }) {
  const root = document.getElementById("design");
  if (!root) return;

  const kitchen = KITCHENS[0];
  const mode3d = canUse3D();
  const base = () => (mode3d ? withSignature(DEFAULT_STATE) : clone(DEFAULT_STATE));
  const el = {
    frame: root.querySelector(".stage-frame"),
    canvases: [...root.querySelectorAll(".stage-canvas")],
    loading: root.querySelector(".stage-loading"),
    compare: root.querySelector("[data-dz-compare]"),
    styles: root.querySelector("[data-dz-styles]"),
    tabs: root.querySelector("[data-dz-tabs]"),
    panels: root.querySelector("[data-dz-panels]"),
    undo: root.querySelector("[data-dz-undo]"),
    reset: root.querySelector("[data-dz-reset]"),
    save: root.querySelector("[data-dz-save]"),
    download: root.querySelector("[data-dz-download]"),
    share: root.querySelector("[data-dz-share]"),
    send: root.querySelector("[data-dz-send]"),
    summary: root.querySelector("[data-dz-summary]"),
    status: root.querySelector("[data-dz-status]"),
    live: root.querySelector("[data-dz-live]")
  };

  let renderer = null;   // 2D photo engine
  let k3d = null;        // 3D kitchen
  let state = base();
  let styleId = null;
  let size = DEFAULT_SIZE;    // 3D only: the kitchen's size
  let undoStack = [];
  let front = 0;
  let renderToken = 0;

  const setStatus = (msg, kind = "") => { el.status.textContent = msg; el.status.className = "dz-status " + kind; };

  /* ---------- Controls ---------- */
  const sizeBlock = root.querySelector("[data-dz-size-block]");
  if (mode3d && sizeBlock) {
    sizeBlock.hidden = false;
    sizeBlock.querySelector("[data-dz-sizes]").innerHTML = Object.entries(SIZES).map(([id, z]) => `
      <label class="dz-size">
        <input type="radio" name="dz-size" value="${id}">
        ${sizePlan(id)}
        <span class="dz-size-name">${z.label}</span>
        <span class="dz-size-desc">${z.desc}</span>
      </label>`).join("");
  }
  el.styles.innerHTML = STYLES.map(s => `<button type="button" class="dz-chip" data-style="${s.id}" aria-pressed="false">${s.label}</button>`).join("");

  // 3D: every area. Photo: only the areas it actually has (e.g. no "handles" on a handle-less kitchen)
  const catIds = Object.keys(CATEGORIES).filter(c => mode3d || kitchen.areas[c]);
  // In 3D "המקורי" is a real option under its own name, so it is not offered twice (no handles stays a choice)
  const offered = (c, o) => !(mode3d && o.original && c !== "handles");
  const families = opts => [...new Set(opts.filter(o => o.family).map(o => o.family))];
  el.tabs.innerHTML = catIds.map((c, i) => `
    <button type="button" role="tab" id="dz-tab-${c}" aria-controls="dz-panel-${c}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" class="dz-tab">${CATEGORIES[c].label}</button>`).join("");

  el.panels.innerHTML = catIds.map((c, i) => {
    const def = CATEGORIES[c];
    const opts = def.options.filter(o => offered(c, o));
    const groups = def.hasFinish
      ? [["color", "צבע"], ["wood", "עץ ופורניר"]].map(([g, label]) => ({ label, opts: opts.filter(o => o.group === g || (g === "color" && o.original)) }))
      : mode3d && families(opts).length
        ? families(opts).map(f => ({ label: f, opts: opts.filter(o => o.family === f) }))
            .concat(opts.some(o => !o.family) ? [{ label: "עוד", opts: opts.filter(o => !o.family) }] : [])
        : [{ label: "חומר", opts }];
    return `
      <div role="tabpanel" id="dz-panel-${c}" aria-labelledby="dz-tab-${c}" class="dz-panel" ${i ? "hidden" : ""}>
        ${groups.map(g => `
          <fieldset class="dz-group">
            <legend>${g.label}</legend>
            <div class="dz-options">
              ${g.opts.map(o => `
                <label class="dz-option">
                  <input type="radio" name="dz-${c}" value="${o.id}">
                  <span class="dz-swatch" data-swatch="${c}:${o.id}" aria-hidden="true"></span>
                  <span class="dz-label">${o.label}</span>
                </label>`).join("")}
            </div>
          </fieldset>`).join("")}
        ${def.hasFinish ? `
          <fieldset class="dz-group">
            <legend>גימור</legend>
            <div class="dz-segment">
              ${Object.entries(FINISHES).map(([f, fd]) => `
                <label><input type="radio" name="dz-${c}-finish" value="${f}"><span>${fd.label}</span></label>`).join("")}
            </div>
          </fieldset>` : ""}
      </div>`;
  }).join("");

  root.querySelectorAll("[data-swatch]").forEach(s => {
    const [c, id] = s.dataset.swatch.split(":");
    swatchStyle(s, findOption(c, id), mode3d);
  });

  // Tabs: click + arrow keys (RTL: ArrowLeft = next)
  const tabs = [...el.tabs.querySelectorAll("[role=tab]")];
  let tabNow = catIds[0];
  const selectTab = tab => {
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    tabNow = tab.id.replace("dz-tab-", "");
    if (k3d) { goView(TAB_VIEW[tabNow] || "designer"); updateCaption(); }
  };
  el.tabs.addEventListener("click", e => { const t = e.target.closest("[role=tab]"); if (t) selectTab(t); });
  el.tabs.addEventListener("keydown", e => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const dir = { ArrowLeft: 1, ArrowRight: -1, Home: -i, End: tabs.length - 1 - i }[e.key];
    if (dir === undefined) return;
    e.preventDefault();
    const next = tabs[(i + dir + tabs.length) % tabs.length];
    next.focus(); selectTab(next);
  });

  /* ---------- State ---------- */
  const syncControls = () => {
    for (const c of catIds) {
      const raw = state[c];
      const [id, finish] = Array.isArray(raw) ? raw : [raw];
      root.querySelectorAll(`input[name="dz-${c}"]`).forEach(r => { r.checked = r.value === id; });
      if (CATEGORIES[c].hasFinish) {
        const opt = findOption(c, id);
        root.querySelectorAll(`input[name="dz-${c}-finish"]`).forEach(r => { r.checked = r.value === finish; r.disabled = !!opt?.original; });
      }
    }
    root.querySelectorAll('input[name="dz-size"]').forEach(r => { r.checked = r.value === size; });
    el.styles.querySelectorAll("[data-style]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.style === styleId)));
    el.undo.disabled = !undoStack.length;
    el.summary.innerHTML = summarize(state, catIds).map(r => `<li><span>${r.category}</span><strong>${r.value}</strong></li>`).join("");
    el.canvases.forEach(cv => cv.setAttribute("aria-label", "הדמיית המטבח: " + summarize(state, catIds).map(r => `${r.category} ${r.value}`).join(", ")));
  };

  const commit = (next, nextStyle = null, { record = true } = {}) => {
    if (same(next, state) && nextStyle === styleId) return;
    if (record) undoStack.push({ state: clone(state), styleId });
    if (undoStack.length > 50) undoStack.shift();
    state = clone(next);
    styleId = nextStyle;
    storage.set({ state, styleId, size });
    syncControls();
    scheduleRender();
    updateCaption();
  };

  // 3D: another kitchen size is a rebuild of the scene, hidden behind the same soft cross-fade
  const setSize = next => {
    if (!SIZES[next] || next === size) return;
    size = next;
    storage.set({ state, styleId, size });
    syncControls();
    el.live.textContent = `גודל ${SIZES[next].label}`;
    if (k3d) fadeTo(() => k3d.setLayout(next), 900);
  };

  root.addEventListener("change", e => {
    const input = e.target;
    if (input.type !== "radio" || !input.name.startsWith("dz-")) return;
    if (input.name === "dz-size") { setSize(input.value); return; }
    const c = input.name.replace(/^dz-/, "").replace(/-finish$/, "");
    const next = clone(state);
    if (input.name.endsWith("-finish")) next[c][1] = input.value;
    else if (CATEGORIES[c].hasFinish) next[c][0] = input.value;
    else next[c] = input.value;
    commit(next, null);
  });

  el.styles.addEventListener("click", e => {
    const b = e.target.closest("[data-style]");
    if (!b) return;
    const s = STYLES.find(x => x.id === b.dataset.style);
    commit(mode3d ? withSignature(s.state) : clone(s.state), s.id);
    el.live.textContent = `סגנון ${s.label} הוחל`;
  });

  el.undo.addEventListener("click", () => {
    const prev = undoStack.pop();
    if (!prev) return;
    commit(prev.state, prev.styleId, { record: false });
    el.live.textContent = "השינוי האחרון בוטל";
  });

  el.reset.addEventListener("click", () => {
    commit(base(), null);
    el.live.textContent = mode3d ? "העיצוב אופס למטבח הבסיס של KOVO" : "העיצוב אופס למטבח המקורי";
  });

  /* ---------- 3D: soft changes and a caption on the picture ---------- */
  // The old frame is copied onto a canvas over the 3D view, the change is made, and the copy fades away:
  // every change of material or size dissolves instead of jumping.
  let fading = 0;
  const fadeTo = async (change, ms = 650) => {
    const fc = el.fade;
    if (!k3d || !fc || reduceMotion) { await change(); return; }
    const src = k3d.canvas;
    if (fc.width !== src.width || fc.height !== src.height) { fc.width = src.width; fc.height = src.height; }
    k3d.render();                                         // draw now, so the copy is the current frame
    fc.getContext("2d").drawImage(src, 0, 0, fc.width, fc.height);
    fc.style.transition = "none";
    fc.style.opacity = "1";
    const token = ++fading;
    try { await change(); } finally {
      k3d.render();
      if (token === fading) {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          fc.style.transition = `opacity ${ms}ms cubic-bezier(.4, 0, .2, 1)`;
          fc.style.opacity = "0";
        }));
      }
    }
  };
  const updateCaption = () => {
    if (!el.caption) return;
    const row = summarize(state, [tabNow])[0];
    if (!row) return;
    el.caption.innerHTML = `<span class="stage-caption-k">${row.category}</span><span class="stage-caption-v">${row.value}</span>`;
    el.caption.classList.remove("is-new");
    void el.caption.offsetWidth;                          // restart the little rise
    el.caption.classList.add("is-new");
  };

  /* ---------- Rendering ---------- */
  let raf = 0;
  const scheduleRender = () => {
    if (k3d) { fadeTo(() => k3d.setState(state)); return; }
    if (!renderer) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(renderNow);
  };
  const renderNow = async () => {
    const token = ++renderToken;
    const back = 1 - front;
    const cv = el.canvases[back];
    await renderer.render(state, CATEGORIES, cv.getContext("2d"));
    if (token !== renderToken) return; // a newer render started
    el.canvases[back].classList.add("is-front");
    el.canvases[front].classList.remove("is-front");
    front = back;
  };

  // Hold to compare with the original photo (3D: with the KOVO base kitchen). On touch screens a swipe that starts
  // on the button scrolls the page as usual (the browser then cancels the pointer and the photo returns).
  let comparing = false;
  const showOriginal = on => {
    if (k3d) { if (on !== comparing) { comparing = on; k3d.setState(on ? base() : state); } return; }
    el.frame.classList.toggle("is-comparing", on);
  };
  el.compare.addEventListener("pointerdown", () => showOriginal(true));
  ["pointerup", "pointerleave", "pointercancel"].forEach(ev => el.compare.addEventListener(ev, () => showOriginal(false)));
  el.compare.addEventListener("contextmenu", e => e.preventDefault()); // long press must not open a menu
  el.compare.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); showOriginal(true); } });
  el.compare.addEventListener("keyup", () => showOriginal(false));

  /* ---------- Save / share ---------- */
  // The link carries the whole design, so it opens the same kitchen on any device, with nothing stored on a server
  const designQuery = () => `?d=${encodeDesign(state, styleId, k3d ? size : null)}#design`;
  const designUrl = () => `${location.origin}${location.pathname}${designQuery()}`;

  el.save.addEventListener("click", async () => {
    const url = designUrl();
    window.history.replaceState(null, "", designQuery());
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { /* not allowed */ }
    setStatus(copied ? "הקישור לעיצוב הועתק. אפשר לפתוח אותו בכל מכשיר." : `הקישור לעיצוב: ${url}`, "ok");
  });

  const snapshot = async () => {
    let src = el.canvases[front];
    if (k3d) src = await createImageBitmap(await k3d.snapshot("image/png"));
    const pad = Math.round(src.width * 0.06);
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height + pad;
    const ctx = c.getContext("2d");
    ctx.drawImage(src, 0, 0);
    ctx.fillStyle = "#4A1219";
    ctx.fillRect(0, src.height, c.width, pad);
    ctx.fillStyle = "#F6F0E7";
    ctx.font = `500 ${Math.round(pad * 0.42)}px "Frank Ruhl Libre", serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText("K O V O", pad * 0.5, src.height + pad / 2);
    ctx.textAlign = "right";
    ctx.direction = "rtl";
    ctx.font = `400 ${Math.round(pad * 0.32)}px "Assistant", sans-serif`;
    ctx.fillText(k3d ? "העיצוב שלי · הדמיית תלת־ממד להמחשה" : "העיצוב שלי · הדמיה על תמונת השראה", c.width - pad * 0.5, src.height + pad / 2);
    return await new Promise(resolve => c.toBlob(b => resolve(b), "image/png"));
  };

  el.download.addEventListener("click", async () => {
    const blob = await snapshot();
    if (!blob) return setStatus("לא הצלחנו ליצור תמונה.", "err");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "kovo-my-kitchen.png";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setStatus("התמונה ירדה למכשיר.", "ok");
  });

  // Native share sheet with the image file (mobile). Hidden where unsupported.
  const canShareFiles = !!(navigator.canShare && navigator.canShare({ files: [new File([new Blob()], "x.png", { type: "image/png" })] }));
  el.share.hidden = !canShareFiles;
  el.share.addEventListener("click", async () => {
    const blob = await snapshot();
    const file = new File([blob], "kovo-my-kitchen.png", { type: "image/png" });
    try {
      await navigator.share({ files: [file], text: "המטבח שעיצבתי באתר KOVO" });
    } catch { /* cancelled */ }
  });

  el.send.addEventListener("click", async e => {
    e.preventDefault();
    // Open the window first (synchronously) so pop-up blockers allow it, then fill the URL
    const win = window.open("", "_blank");
    const text = buildWhatsappMessage({ state, styleId, kitchenTitle: k3d ? "הדמיית תלת־ממד באתר" : kitchen.title, designUrl: designUrl(), categories: catIds, size: k3d ? size : null });
    const wa = `${SITE.whatsappUrl}?text=${encodeURIComponent(text)}`;
    let opened = false;
    if (win) {
      try { win.opener = null; } catch { /* cross-origin popup (sandboxed preview): nothing to clear */ }
      try { win.location.href = wa; opened = true; } catch { try { win.close(); } catch { /* ignore */ } }
    }
    if (!opened && !window.open(wa, "_blank")) location.href = wa;
  });

  /* ---------- Boot (lazy) ---------- */
  // Restore: shared link > last session > the base kitchen
  const restore = () => {
    const params = new URLSearchParams(location.search);
    let restored = null;
    if (params.has("d")) {
      restored = decodeDesign(params.get("d"));
      if (!restored) setStatus("הקישור לעיצוב אינו תקין. אפשר להתחיל עיצוב חדש.", "err");
    } else if (params.has("design")) {
      setStatus("הקישור לעיצוב כבר לא זמין. אפשר להתחיל עיצוב חדש.", "err"); // links from the old server-stored version
    }
    restored = restored || storage.get();
    if (restored?.state) {
      const merged = { ...clone(DEFAULT_STATE), ...restored.state };
      state = mode3d ? withSignature(merged) : merged;
      styleId = restored.styleId || null;
      if (mode3d && SIZES[restored.size]) size = restored.size;
    }
  };

  const boot3d = async () => {
    const { createKitchen } = await import("../kitchen3d/kitchen3d.js");
    const canvas = document.createElement("canvas");
    canvas.className = "stage-3d";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "הדמיית המטבח");
    el.canvases.forEach(cv => cv.remove());
    el.canvases = [canvas];
    el.frame.prepend(canvas);
    el.frame.classList.add("is-3d");
    el.compare.setAttribute("aria-label", "לפני / אחרי – החזיקו כדי לראות את מטבח הבסיס של KOVO");
    const fade = document.createElement("canvas");
    fade.className = "stage-fade";
    fade.setAttribute("aria-hidden", "true");
    canvas.after(fade);
    el.fade = fade;
    const caption = document.createElement("p");
    caption.className = "stage-caption";
    caption.setAttribute("aria-hidden", "true");     // the summary and the live region already say it
    el.frame.append(caption);
    el.caption = caption;
    const fine = matchMedia("(pointer: fine) and (min-width: 900px)").matches;
    restore();
    k3d = await createKitchen(canvas, { quality: fine ? "high" : "low", layout: size, ticker: window.gsap?.ticker });
    k3d.setBuild(1);
    k3d.setView("designer");
    syncControls();
    await k3d.setState(state);
    k3d.render();
    el.frame.classList.add("is-ready");
    el.loading.hidden = true;
    initViews();
    updateCaption();
    initOrbit(canvas);
    paintSwatches();
  };

  // Camera: preset views and a gentle drag to look around
  let viewNow = "designer", viewAnim = 0, viewBar = null;
  // Glide the camera to a view (an unhurried, eased move; the kitchen eases it again inside setView)
  const goView = to => {
    if (!k3d || to === viewNow) return;
    viewBar?.querySelectorAll("[data-view]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.view === to)));
    const from = viewNow;
    viewNow = to;
    cancelAnimationFrame(viewAnim);
    if (reduceMotion) { k3d.setView(to); return; }
    const t0 = performance.now(), dur = 1400;
    const step = now => {
      const t = Math.min(1, (now - t0) / dur);
      k3d.setView(from, to, t);
      if (t < 1) viewAnim = requestAnimationFrame(step);
    };
    viewAnim = requestAnimationFrame(step);
  };
  const initViews = () => {
    const bar = document.createElement("div");
    bar.className = "stage-views";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "זווית צפייה");
    bar.innerHTML = VIEWS_3D.map(([id, label], i) => `<button type="button" class="stage-view" data-view="${id}" aria-pressed="${i === 0}">${label}</button>`).join("");
    el.frame.append(bar);
    viewBar = bar;
    bar.addEventListener("click", e => {
      const b = e.target.closest("[data-view]");
      if (b) goView(b.dataset.view);
    });
  };

  const initOrbit = canvas => {
    let startX = 0, startY = 0, yaw = 0, pitch = 0, baseYaw = 0, basePitch = 0, dragging = false;
    canvas.addEventListener("pointerdown", e => {
      dragging = true; startX = e.clientX; startY = e.clientY; baseYaw = yaw; basePitch = pitch;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener("pointermove", e => {
      if (!dragging) return;
      yaw = Math.max(-0.55, Math.min(0.55, baseYaw - (e.clientX - startX) * 0.004));
      pitch = Math.max(-0.08, Math.min(0.25, basePitch + (e.clientY - startY) * 0.0015));
      k3d.setOrbit(yaw, pitch);
    });
    ["pointerup", "pointercancel"].forEach(ev => canvas.addEventListener(ev, () => { dragging = false; }));
    canvas.addEventListener("dblclick", () => { yaw = pitch = 0; k3d.setOrbit(0, 0); });
  };

  // Swatches that show the real material (wood grain, marble veins, tiles), drawn from the same maps as the 3D kitchen
  const paintSwatches = async () => {
    const { swatchDataUrl } = await import("../kitchen3d/materials.js");
    for (const sw of root.querySelectorAll("[data-swatch]")) {
      const [c, id] = sw.dataset.swatch.split(":");
      const opt = findOption(c, id);
      if (!opt?.map) continue;
      try {
        const url = await swatchDataUrl(opt);
        if (url) { sw.style.backgroundImage = `url("${url}")`; sw.classList.add("has-texture"); }
      } catch { /* the plain colour stays */ }
      await new Promise(r => setTimeout(r, 0)); // let the page breathe between swatches
    }
  };

  const boot2d = async () => {
    renderer = await new KitchenRenderer(kitchen).init();
    el.canvases.forEach(cv => { cv.width = renderer.w; cv.height = renderer.h; });
    el.canvases[0].getContext("2d").putImageData(renderer.original, 0, 0);
    root.querySelector(".stage-original").src = kitchen.image;
    const note = root.querySelector(".stage-note");
    if (note) note.textContent = "הדמיה דו־ממדית על גבי תמונת השראה, לא הדמיית תלת־ממד. הגוונים על המסך הם להמחשה, ואת החומרים האמיתיים נראה יחד בפגישה.";
    restore();
    syncControls();
    await renderNow();
    el.frame.classList.add("is-ready");
    el.loading.hidden = true;
    // Warm the texture cache and the lighting maps in the background, so the first choice is quick
    renderer.preload(Object.values(CATEGORIES).flatMap(c => c.options.map(o => o.texture).filter(Boolean)));
    renderer.warmUp();
  };

  const boot = async () => {
    try {
      if (mode3d) await boot3d(); else await boot2d();
    } catch (err) {
      console.error(err);
      if (mode3d) {
        // 3D failed on this device: after a refresh the photo designer opens instead
        try { k3d?.dispose(); } catch { /* ignore */ }
        k3d = null;
        mark3DFailed();
        el.loading.innerHTML = "<p>ההדמיה התלת־ממדית לא נטענה במכשיר הזה. רעננו את הדף כדי לפתוח את המעצב הפשוט.</p>";
        return;
      }
      el.loading.innerHTML = "<p>לא הצלחנו לטעון את ההדמיה. נסו לרענן את הדף.</p>";
    }
  };

  syncControls();
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); boot(); } }, { rootMargin: "600px 0px" });
    io.observe(root);
  } else boot();
}
