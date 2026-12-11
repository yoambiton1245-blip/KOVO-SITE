import { initReveal } from "./reveal.js";

/** Minimal HTML escaping for project data. */
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Allow only images served by this site (relative paths). */
const safeImage = src => (/^(\/)?assets\/img\/[\w\-./]+\.(webp|jpe?g|png|avif)$/i.test(src) ? src : "");

/** Editorial layout sizes: feature (full width), wide, tall (default), half, small. */
const SIZES = new Set(["feature", "wide", "tall", "half", "small"]);
const sizeClass = size => "g-" + (SIZES.has(size) ? size : "tall");

/** How wide each layout size is on screen, so the browser can pick the right photo file. */
const SIZES_ATTR = {
  feature: "(max-width: 1440px) 100vw, 1440px",
  wide: "(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 820px",
  tall: "(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 580px",
  half: "(max-width: 640px) 100vw, 50vw",
  small: "(max-width: 640px) 100vw, (max-width: 1000px) 50vw, 33vw"
};
const srcset = it => (it.small && it.width ? ` srcset="${esc(safeImage(it.small))} 800w, ${esc(safeImage(it.image))} ${Number(it.width)}w" sizes="${SIZES_ATTR[SIZES.has(it.size) ? it.size : "tall"]}"` : "");

/** On "all", show this many first and reveal the rest on request. */
const INITIAL = 8;

const card = (it, i) => `
  <figure class="g-item ${sizeClass(it.size)} reveal" data-cat="${esc(it.category)}" data-index="${i}">
    <button class="g-btn" type="button">
      <div class="g-frame"><img src="${esc(safeImage(it.image))}"${srcset(it)} alt="${esc(it.alt)}" loading="lazy" decoding="async"></div>
      <figcaption class="g-meta"><span class="g-title">${esc(it.title)}</span><span class="g-spec">${esc(it.spec)}</span></figcaption>
      <span class="visually-hidden"> – הגדלת התמונה</span>
    </button>
  </figure>`;

/**
 * Gallery with filters. Loads projects once from the API (lazily, when the section approaches
 * the viewport) and filters on the client, so filter clicks cost no requests.
 */
export function initGallery({ lightbox, reduceMotion }) {
  const grid = document.getElementById("gallery");
  if (!grid) return;
  let items = [];
  let visible = [];
  let current = "all";
  let expanded = false;
  const moreBtn = document.getElementById("galleryMore");

  grid.innerHTML = Array.from({ length: 6 }, () => '<div class="g-item"><div class="g-skeleton"></div></div>').join("");

  const render = () => {
    grid.innerHTML = items.map(card).join("") || '<p class="gallery-note">הפרויקטים יעלו בקרוב.</p>';
    applyFilter(current, true);
    initReveal(reduceMotion, grid);
    grid.dispatchEvent(new CustomEvent("gallery:render"));
  };

  const applyFilter = (cat, instant = false) => {
    current = cat;
    document.querySelectorAll(".filter").forEach(b => {
      const on = b.dataset.filter === cat;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    const els = [...grid.querySelectorAll(".g-item[data-index]")];
    const run = () => {
      visible = [];
      const limited = cat === "all" && !expanded;
      els.forEach(el => {
        const show = (cat === "all" || el.dataset.cat === cat) && (!limited || visible.length < INITIAL);
        el.hidden = !show;
        if (show) { visible.push(+el.dataset.index); el.classList.add("is-visible"); }
      });
      if (moreBtn) moreBtn.hidden = !limited || els.length <= INITIAL;
      requestAnimationFrame(() => els.forEach(el => el.classList.remove("is-hiding")));
      grid.dispatchEvent(new CustomEvent("gallery:filter"));
    };
    if (instant || reduceMotion) return run();
    els.forEach(el => el.classList.add("is-hiding"));
    setTimeout(run, 250);
  };

  document.querySelectorAll(".filter").forEach(b => b.addEventListener("click", () => { applyFilter(b.dataset.filter); }));
  document.querySelectorAll("[data-filter-link]").forEach(a => a.addEventListener("click", () => applyFilter(a.dataset.filterLink)));

  moreBtn?.addEventListener("click", () => {
    expanded = true;
    applyFilter(current, true);
    // Move keyboard focus to the first newly shown project
    grid.querySelector(`.g-item[data-index="${visible[INITIAL]}"] .g-btn`)?.focus();
  });

  grid.addEventListener("click", e => {
    const fig = e.target.closest(".g-item[data-index]");
    if (!fig) return;
    const list = visible.map(i => items[i]);
    lightbox.open(list, visible.indexOf(+fig.dataset.index));
  });

  const load = async () => {
    const { PROJECTS } = await import("../config/projects.js");
    items = PROJECTS;
    render();
  };

  // Load once: when the gallery approaches, or shortly after the page has loaded, whichever comes first.
  // Loading early fixes the gallery's height before the visitor scrolls past it, so content below
  // (the kitchen designer) never jumps on iPhone, where Safari does not compensate for late layout changes.
  let started = false;
  const start = () => { if (!started) { started = true; load(); } };
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); start(); } }, { rootMargin: "800px 0px" });
    io.observe(grid);
  }
  const whenIdle = () => ("requestIdleCallback" in window ? requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 600));
  if (document.readyState === "complete") whenIdle(); else addEventListener("load", whenIdle, { once: true });
}
