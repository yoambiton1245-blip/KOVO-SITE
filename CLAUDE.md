# KOVO website – notes for Claude Code

KOVO is a **kitchens-only** business (custom kitchens) in Katzrin / Golan Heights. Owner: Or Biton (אור ביטון).
The site is Hebrew, RTL. The owner writes in Hebrew, is not a programmer – answer in simple Hebrew, do technical steps yourself,
and when he must click something, give one step at a time.

## Structure
- `public/` – the website (vanilla ES modules, no build step). Entry `index.html` + `main.js`, styles `styles/main.css`.
- `api/leads.js` – the only Vercel Function: contact form → email via Gmail SMTP. `lib/` – validation, sanitizing, email, `guard.js` (blocks posts from other sites).
- `public/shared/` – constants + kitchen catalog, the single copy used by the browser and by `lib/` (a test checks there is no second copy).
- `public/config/site.config.js` – **the single source** for phone, WhatsApp, Instagram and email. The HTML repeats them only where scripts can't reach (tel: links, JSON-LD); `test/contact.test.js` checks they all match.
- `public/config/projects.js` – gallery items. `small` + `width` give the browser an 800px version (`*-800.webp`) for phones.
- Fonts are self-hosted in `public/assets/fonts/` (variable woff2, Hebrew + Latin, OFL licences next to them). No Google Fonts: the CSP allows `'self'` only.
- The hero video was removed (Dec 2026, owner approved) and replaced by the 3D kitchen story. The old files are still in `assets/video/` but nothing uses them.

## Commands
- `npm test` – tests (node:test). Must pass before any push.
- `npm run preview` – local site + form API on http://localhost:3000 (the email is printed, not sent).

## Workflow (agreed with the owner)
1. Work on a branch, never directly on `main`.
2. Test: `npm test`, local preview on desktop and mobile (375px), no console errors, no horizontal scroll.
3. Push the branch only with the owner's OK → Vercel Preview URL → show it to the owner.
4. Merge to `main` (= live site) only after the owner explicitly approves.

## Cache
`/assets/*` is cached for one day. To replace a photo, video or font immediately, give the new file a **new name** and update the reference.
JS and CSS are always revalidated, so code changes show up at once.

## Vercel settings outside the code
- Environment Variables: `SMTP_USER`, `SMTP_PASS` (Gmail app password), `LEAD_EMAIL_TO` – all for `Kovo.kitchen1@gmail.com`. Never in the repo.
- Firewall: one rate-limit rule on `POST /api/leads` (per IP). The function itself also rejects cross-site posts and has a honeypot.
- Node.js is pinned in `package.json` (`engines`) and `.nvmrc`.

## Fixed facts – do not change without the owner asking
- Phone, calls and WhatsApp: 055-503-5890 (`+972555035890`) · Instagram: https://www.instagram.com/kovo.kitchen/ · Email: Kovo.kitchen1@gmail.com
- Site address until a custom domain exists: https://kovo-site.vercel.app (canonical, sitemap, robots, JSON-LD; a test checks no other domain appears).
- Hero headline, "הסיפור שלנו" and the three testimonials are the owner's exact text (real, approved) – keep verbatim.
- Logo: burgundy K mark `#630209` on light grounds, cream on dark grounds, never on a tile.
- Gallery photos are stock inspiration images, labeled as such (section note + lightbox caption) until real KOVO photos arrive.
- Never invent business facts: address, business number, warranty, prices, delivery times, opening hours.
- Don't change the overall design, colours, typography or menu unless asked. Keep accessibility and the strict CSP (no inline scripts/styles, no outside hosts).

## Design language (redesign, Nov 2026)
- Minimal editorial / architecture-studio feel. Neutrals only: paper `#F7F4EF`, sand `#EEE8DF`, stone, ink `#1B1916`. Burgundy appears only in the logo.
- Frank Ruhl Libre (light weights) for display, Assistant for body. Hairlines instead of boxes and cards, generous white space.
- One primary call to action per area. Section labels "01 —— name".
- Home order (Dec 2026): story (hero headline over the 3D kitchen, then "איך נולד מטבח" in 5 steps) → designer (01) → projects (02: head, horizontal reel, filters + grid) → story/about → process → testimonials → contact → footer. A chapter index (`nav.chapters`) shows on wide screens with motion.

## Cinematic layer (Dec 2026, owner's request)
- `public/boot.js` (tiny blocking script in `<head>`) sets `html.motion` unless the visitor prefers reduced motion or Save-Data, and `html.play-intro` for the opening curtain (once per visit, never on links with `#…`).
- Opening (end of `story()` in cinema.js): the curtain (`.intro`, two halves + a hairline that is also the loader) waits for the 3D kitchen (at most ~2.9 s, at least 1.3 s), then opens like a cinema gate; the camera travels in from the far end of the dark room (`VIEWS.entrance`), the exposure comes up, the pendants switch on, then the headline rises. If 3D is not ready in time the poster plays a shorter version. A scroll or key press speeds it up 4x. CSS fallbacks clear the curtain and the dark layer if a script stalls.
- Scroll feel (owner, Dec 2026: "smooth, immediate, never stuck"): ONE Lenis (`lerp 0.1`, `wheelMultiplier 1`, `autoRaf: false`), stepped by GSAP's ticker, calling `ScrollTrigger.update`; touch stays native. Don't stack smoothing: with Lenis on, scrubs are `true` or small (`scrub(withLenis, native)` in cinema.js: story 0.5, reel 0.4); a 1+ second scrub on top of Lenis made the page feel stuck. Build scene 720svh.
- One animation loop: no `requestAnimationFrame` loops in cinema.js. The story camera drift is a GSAP ticker callback, and kitchen3d renders on the ticker (`createKitchen(..., { ticker: gsap.ticker })`) only when something changed (setters skip unchanged values). The shadow map is redrawn at most ~30/s while building, plus once when motion stops.
- Reel (`reel()` in cinema.js, replaced the 4-photo showcase): projects with `reel: n` in config/projects.js become large panels on one horizontal track moved by vertical scroll (to the right: RTL). Panel effects (clip reveal, depth scale, photo parallax, caption fade) are computed from the track position, no layout reads while scrolling. Section height is set from the track width on every refresh.
- `public/components/cinema.js` does all motion with **GSAP 3 + ScrollTrigger** and **Lenis** (mouse/trackpad only; touch keeps native scrolling), self-hosted in `public/vendor/` (CSP: no outside hosts). Free GSAP standard licence (gsap.com/standard-license), Lenis MIT.
- Pinned scenes are CSS `position: sticky` inside tall sections (`.reel`, `.build`), not ScrollTrigger pin spacers. Every scene has a static layout without `.motion` (reduced motion, no script, libraries failed) – check both.
- Story scene (`.story` in index.html, `story()` in cinema.js): one sticky stage (`.story-stage`) behind the hero and the build steps. ONE scrubbed GSAP timeline drives the whole story (camera path, build progress, mist, veil, step texts), so every property has a single owner; don't add a second timeline that writes the same things.
- Stills: `public/assets/build/kitchen-hero*.webp` (poster) and `step-1..5.webp` are renders of the same 3D kitchen, made by `PLAYWRIGHT=<path to playwright/index.mjs> node tools/render-stills.mjs` (PNG into /tmp/kovo-stills, then convert to WebP q82). They are the poster, the reduced-motion layout and the fallback when 3D is off. Re-render if the kitchen changes.
- The designer section slides up over the end of the build scene (negative top margin under `.motion`).
- Split text wraps words in `.sw > .sw-i` spans; the exact text is unchanged (hero headline, story, testimonials stay verbatim).
- Only transform / opacity / clip-path are animated. Magnetic buttons (`data-magnetic`) only for a fine pointer. No custom cursor: the owner wants the normal mouse pointer (Dec 2026).
- `cinema.js` re-measures all triggers when the page height changes (ResizeObserver), so gallery loading/filters never break the pinned scenes.
- Gallery layout comes from `size` in `config/projects.js` (feature / wide / tall / half / small); the first 8 show, the rest behind "לכל הפרויקטים".
- Text over the hero video must keep AA contrast on the brightest frames; re-measure if the shade or hero text changes.

## 3D kitchen (Dec 2026)
- `public/components/kitchen3d/kitchen3d.js` builds a procedural kitchen with three.js (PBR materials, soft studio environment, sun through the window with shadows, GTAO on high quality). Used by the home story and by the designer. `materials.js` turns the catalog options into materials; texture maps are in `assets/materials/`, made by `python3 tools/make_materials.py`.
- `three-kit.js` in `public/vendor/` is a minified bundle of the three.js parts we use (see `tools/three-kit/entry.js` to rebuild). It loads only when 3D starts (dynamic import), never on the first paint.
- `support.js`: `canUse3D()` needs WebGL2 and no Save-Data. If 3D fails once, `mark3DFailed()` keeps it off for the visit and the site falls back to the stills and the 2D photo designer.
- Quality "high" only on a fine pointer, width ≥ 900 and 4+ cores; pixel ratio is capped at 1.5; the story lowers quality one step at a time when the average frame is slower than ~50 fps (`degrade()`: 1.25x, 1x, then no ambient occlusion). No backdrop-filter over the live 3D (header, chapters, caption use solid tints).
- Everything 3D is labelled as a visualisation ("הדמיית תלת־ממד להמחשה"), never as a real KOVO project.

## Kitchen designer
- With 3D (`canUse3D()`): the designer shows the 3D kitchen with all six areas, grouped counter/backsplash families, view buttons and drag-to-look. "original" options map to `SIGNATURE` in `shared/kitchenCatalog.js` (`withSignature`). Without 3D it uses the photo engine below.
- Kitchen sizes (3D only): `SIZES` in kitchenCatalog.js (labels) = `LAYOUTS` in kitchen3d.js (geometry: left wall, tall columns, island, stools, pendants, camera tweaks). `k.setLayout(id)` rebuilds the scene in place; three pendant lights always exist so a size change never recompiles shaders. The size travels in design links (format version 3) and in the WhatsApp message. Sizes are illustrations, never measurements or prices.
- Every 3D change (material, style, size) dissolves: the old frame is copied to `.stage-fade` and faded out. Choosing a tab moves the camera to that area (`TAB_VIEW`); `.stage-caption` names the open tab's choice.
- Photo: `public/assets/designer/kitchen-walnut-island.webp` (1200x800, the owner's photo). Areas are PNG masks in `assets/designer/masks/` (outline + colour rules, so stools, faucet, lamp and counter objects are never repainted).
- 2D photo engine: only areas the photo has are offered (`kitchen.areas`); this kitchen is handle-less, so no "handles" tab there.
- "Save and link" keeps nothing on a server: the choices are written into the link (`?d=1.<style>.<upper>.<lower>...#design`, see `public/shared/designLink.js`). Only `.` and `:` as separators – WhatsApp turns `~`/`*`/`_` into formatting. Changing option ids breaks old links; bump `VERSION` if the format changes.
- `components/hashAnchor.js` keeps `#design` on screen while the gallery above it loads (otherwise shared links land on the gallery).
- The renderer (`engine.js`) caches per-area light maps and painted pixels; output must stay pixel-identical when optimising.
- Mobile: the preview is pinned (sticky) and kept small; the before/after button must not use `touch-action: none` (it blocked page scrolling).
- No WhatsApp emoji in prefilled messages: the wa.me redirect corrupts them.
