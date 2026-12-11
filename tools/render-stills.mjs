/**
 * Renders the stills of the 3D kitchen used by the home page: the opening poster (first paint, and the picture
 * where WebGL or motion is off) and one still per build step (the no-motion list and the no-WebGL story).
 * They are pictures of the site's own 3D kitchen, so whenever the kitchen changes, render them again:
 *
 *   node tools/serve.mjs 3123 &           # the site, with its real headers
 *   node tools/render-stills.mjs [http://localhost:3123]
 *
 * Needs Playwright with Chrome (dev only, not a project dependency): PLAYWRIGHT=/path/to/playwright/index.mjs.
 * Writes PNGs to /tmp/kovo-stills; convert to WebP (quality ~82) into public/assets/build/.
 */
import fs from "node:fs";
const base = process.argv[2] || "http://localhost:3123";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const OUT = "/tmp/kovo-stills";
fs.mkdirSync(OUT, { recursive: true });

const SHOTS = [
  { name: "kitchen-hero", w: 1920, h: 1080, view: "hero", p: 1 },
  { name: "kitchen-hero-portrait", w: 860, h: 1720, view: "hero", p: 1 },
  { name: "step-1", w: 1200, h: 800, view: "sketch", p: 0.13 },
  { name: "step-2", w: 1200, h: 800, view: "build", p: 0.36 },
  { name: "step-3", w: 1200, h: 800, view: "build", p: 0.555 },
  { name: "step-4", w: 1200, h: 800, view: "island", p: 0.8 },
  { name: "step-5", w: 1200, h: 800, view: "hero", p: 1 }
];

const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/__stills.css">
<script type="module" src="/__stills.js"></script></head><body><canvas></canvas></body></html>`;
const CSS = "html,body{margin:0;height:100%;overflow:hidden}canvas{display:block;width:100vw;height:100vh}";
const JS = `import { createKitchen } from "/components/kitchen3d/kitchen3d.js";
const q = new URLSearchParams(location.search);
const k = await createKitchen(document.querySelector("canvas"), { quality: "high" });
k.setView(q.get("view")); k.setBuild(+q.get("p")); k.render();
window.ready = true;`;

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const s of SHOTS) {
  const page = await browser.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1 });
  await page.route("**/__stills.*", r => {
    const u = r.request().url();
    if (u.includes(".css")) return r.fulfill({ contentType: "text/css", body: CSS });
    if (u.includes(".js")) return r.fulfill({ contentType: "text/javascript", body: JS });
    return r.fulfill({ contentType: "text/html", body: PAGE });
  });
  await page.goto(`${base}/__stills.html?view=${s.view}&p=${s.p}`);
  await page.waitForFunction(() => window.ready, null, { timeout: 180000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${s.name}.png` });
  console.log("rendered", s.name);
  await page.close();
}
await browser.close();
