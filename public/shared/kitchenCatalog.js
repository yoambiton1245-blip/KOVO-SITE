/**
 * Kitchen designer catalog: every selectable option.
 * Shared by the frontend (rendering + UI) and the backend (validating saved designs).
 *
 * Material fields:
 *   color     sRGB hex of the material
 *   texture   grayscale detail map name in /assets/designer/textures (optional)
 *   strength  how strongly the texture modulates the color (0..1)
 *   scale     texture density (bigger = smaller pattern)
 *   original  true = keep the photo as it is
 *   family    the group an option is listed under in the designer (counters and backsplashes)
 *
 * To add an option: add an entry here. To add a category: add it to CATEGORIES and to the
 * kitchen's `areas` in frontend/config/designer/kitchens.js.
 */

export const FINISHES = Object.freeze({
  matte: { label: "מט", contrast: 0.9, sheen: 0, detail: 0.22, rough: 0.72, clear: 0 },
  satin: { label: "סאטן", contrast: 1.0, sheen: 0.18, detail: 0.28, rough: 0.42, clear: 0.25 },
  gloss: { label: "מבריק", contrast: 1.12, sheen: 0.45, detail: 0.32, rough: 0.16, clear: 1 }
});

/*
 * 3D material fields (components/kitchen3d): map = material map in /assets/materials (tinted in the browser),
 * color2 = grain / vein / grout colour, mix = how strongly the map shows, rough / metal = surface,
 * size = metres covered by one map tile, polish = clear coat for polished stone.
 * The 2D photo designer (fallback without WebGL) uses color + texture/strength/scale only.
 */
const lacquer = (id, label, color) => ({ id, label, group: "color", color });
const veneer = (id, label, color, color2, map = "wood-flat", extra = {}) =>
  ({ id, label, group: "wood", color, color2, map, mix: 0.48, size: 1.15, rough: 0.58, ...extra });

const CABINET_MATERIALS = [
  { id: "original", label: "המקורי", group: "color", original: true },
  lacquer("lacquer-white", "לבן", "#EEEDE8"),
  lacquer("lacquer-cream", "שמנת", "#E6DCCB"),
  lacquer("lacquer-linen", "פשתן", "#DCD2C1"),
  lacquer("lacquer-cashmere", "קשמיר", "#CBBBA4"),
  lacquer("lacquer-greige", "גרייג׳", "#B3A99A"),
  lacquer("lacquer-stone", "אפור אבן", "#A7A196"),
  lacquer("lacquer-taupe", "טאופ", "#857869"),
  lacquer("lacquer-smoke", "אפור עשן", "#6C6B68"),
  lacquer("lacquer-anthracite", "אנתרציט", "#3B3D3F"),
  lacquer("lacquer-charcoal", "פחם", "#262423"),
  lacquer("lacquer-sage", "מרווה", "#9EA58E"),
  lacquer("lacquer-olive", "ירוק זית", "#6A6E4C"),
  lacquer("lacquer-forest", "ירוק יער", "#2E4034"),
  lacquer("lacquer-teal", "כחול טורקיז עמוק", "#2F5157"),
  lacquer("lacquer-steel", "כחול פלדה", "#5D7180"),
  lacquer("lacquer-navy", "כחול לילה", "#2A3550"),
  lacquer("lacquer-clay", "חימר", "#B98E78"),
  lacquer("lacquer-terracotta", "טרקוטה", "#A35F43"),
  lacquer("lacquer-bordeaux", "בורדו", "#6E1D2A"),
  lacquer("lacquer-mustard", "חרדל", "#B88E3E"),
  veneer("oak-bleached", "אלון מולבן", "#D9C6A8", "#B39878", "wood-flat", { mix: 0.45 }),
  veneer("oak-natural", "אלון טבעי", "#C29A6E", "#8E6A45", "wood-flat", { texture: "wood-rift", strength: 0.5, scale: 1.4 }),
  veneer("oak-rift", "אלון ריפט", "#BD9668", "#8C6943", "wood-rift"),
  veneer("ash", "אש בהיר", "#D3C09F", "#A88E68", "wood-rift", { mix: 0.5 }),
  veneer("teak", "טיק", "#9C6B41", "#5E3D22"),
  veneer("oak-smoked", "אלון מעושן", "#7B5B42", "#4A3424", "wood-flat", { texture: "wood-rift", strength: 0.55, scale: 1.4 }),
  veneer("walnut", "אגוז אמריקאי", "#6E4A33", "#3A2517", "wood-flat", { texture: "wood-grain", strength: 0.45, scale: 1.2 }),
  veneer("walnut-dark", "אגוז כהה", "#3F2B20", "#21150E", "wood-flat", { texture: "wood-grain", strength: 0.5, scale: 1.2 }),
  veneer("oak-black", "אלון שחור", "#2E2824", "#14110F", "wood-rift", { mix: 0.6 })
];

const stone = (id, label, color, color2, map, extra = {}) =>
  ({ id, label, color, color2, map, mix: 0.9, size: 1.6, rough: 0.22, polish: 0.6, ...extra });

const COUNTER_MATERIALS = [
  { id: "original", label: "המקורי", original: true },
  stone("quartz-white", "קוורץ לבן", "#ECEAE5", "#D9D6D0", "concrete", { mix: 0.25, rough: 0.3, polish: 0.3, texture: "concrete", strength: 0.08, scale: 1, family: "קוורץ" }),
  stone("quartz-cream", "קוורץ שמנת", "#E4DCCD", "#CFC5B3", "granite", { mix: 0.35, rough: 0.3, polish: 0.3, family: "קוורץ" }),
  stone("calacatta", "שיש קלקטה", "#EDE9E2", "#8F8A84", "marble-bold", { texture: "marble", strength: 1, scale: 0.9, family: "שיש" }),
  stone("calacatta-gold", "קלקטה זהב", "#EFEBE3", "#B39A6B", "marble-bold", { family: "שיש" }),
  stone("carrara", "שיש קררה", "#E6E5E2", "#9A9C9F", "marble-soft", { family: "שיש" }),
  stone("nero-marquina", "נרו מרקינה", "#1C1C1D", "#E9E7E2", "marble-soft", { mix: 0.75, family: "שיש" }),
  stone("verde", "שיש ירוק", "#1F3328", "#C9D3C9", "marble-bold", { mix: 0.8, family: "שיש" }),
  stone("travertine", "טרוורטין", "#D8C7AA", "#A88F6C", "travertine", { mix: 0.55, rough: 0.55, polish: 0, family: "אבן טבעית" }),
  stone("granite-black", "גרניט שחור", "#2B2A29", "#6A6866", "granite", { mix: 0.6, texture: "granite", strength: 0.6, scale: 2, family: "אבן טבעית" }),
  stone("concrete", "בטון", "#9D988F", "#6F6B64", "concrete", { mix: 0.6, rough: 0.75, polish: 0, texture: "concrete", strength: 0.7, scale: 1, family: "בטון, פורצלן וטרצו" }),
  stone("porcelain-dark", "פורצלן כהה", "#4A4744", "#2E2C2A", "concrete", { mix: 0.5, rough: 0.6, polish: 0, family: "בטון, פורצלן וטרצו" }),
  stone("terrazzo", "טרצו", "#DAD3C8", "#6E655B", "terrazzo", { mix: 0.7, rough: 0.35, texture: "terrazzo", strength: 0.7, scale: 1.2, family: "בטון, פורצלן וטרצו" }),
  stone("stainless", "נירוסטה", "#C3C5C6", "#8E9193", "brushed", { mix: 0.35, rough: 0.32, metal: 1, polish: 0, size: 0.6, family: "נירוסטה ועץ" }),
  veneer("oak-block", "עץ אלון מלא", "#B98C60", "#86613E", "wood-rift", { texture: "wood-rift", strength: 0.45, scale: 1.6, group: undefined, family: "נירוסטה ועץ" })
];

const tile = (id, label, color, color2, map, extra = {}) =>
  ({ id, label, color, color2, map, tiles: true, mix: 0.5, size: 0.6, rough: 0.2, ...extra });

const BACKSPLASH_MATERIALS = [
  { id: "original", label: "המקורי", original: true },
  tile("subway-white", "סאבווי לבן", "#ECE8E0", "#CFC9BF", "subway", { mix: 0.25, texture: "subway", strength: 0.9, scale: 1.6, family: "אריחים" }),
  tile("subway-sage", "סאבווי מרווה", "#A9B39E", "#DAD6CC", "subway", { mix: 0.3, family: "אריחים" }),
  tile("zellige-white", "זליג׳ לבן", "#E7E0D3", "#CFC6B6", "zellige", { mix: 0.6, size: 0.8, texture: "zellige", strength: 0.8, scale: 1.4, family: "אריחים" }),
  tile("zellige-green", "זליג׳ ירוק", "#5C7A65", "#D6D0C4", "zellige", { mix: 0.7, size: 0.8, texture: "zellige", strength: 0.9, scale: 1.4, family: "אריחים" }),
  tile("zellige-blue", "זליג׳ כחול", "#3E5D73", "#D6D0C4", "zellige", { mix: 0.7, size: 0.8, family: "אריחים" }),
  tile("zellige-terracotta", "זליג׳ טרקוטה", "#B06F50", "#D9CDBD", "zellige", { mix: 0.65, size: 0.8, family: "אריחים" }),
  stone("calacatta", "שיש קלקטה", "#EDE9E2", "#8F8A84", "marble-bold", { texture: "marble", strength: 1, scale: 0.6, family: "שיש ואבן" }),
  stone("calacatta-gold", "קלקטה זהב", "#EFEBE3", "#B39A6B", "marble-bold", { family: "שיש ואבן" }),
  stone("carrara", "שיש קררה", "#E6E5E2", "#9A9C9F", "marble-soft", { family: "שיש ואבן" }),
  stone("nero-marquina", "נרו מרקינה", "#1C1C1D", "#E9E7E2", "marble-soft", { mix: 0.75, family: "שיש ואבן" }),
  stone("travertine", "טרוורטין", "#D8C7AA", "#A88F6C", "travertine", { mix: 0.55, rough: 0.55, polish: 0, family: "שיש ואבן" }),
  stone("plaster", "טיח חלק", "#E9E3DA", "#D9D1C5", "concrete", { mix: 0.35, size: 2.4, rough: 0.92, polish: 0, texture: "concrete", strength: 0.2, scale: 1, family: "טיח, בטון וטרצו" }),
  stone("microcement", "מיקרוטופינג", "#B7AEA2", "#8E867B", "concrete", { mix: 0.55, rough: 0.8, polish: 0, texture: "concrete", strength: 0.6, scale: 0.8, family: "טיח, בטון וטרצו" }),
  stone("terrazzo", "טרצו", "#DAD3C8", "#6E655B", "terrazzo", { mix: 0.7, rough: 0.35, texture: "terrazzo", strength: 0.7, scale: 1.2, family: "טיח, בטון וטרצו" })
];

const metal = (id, label, color, extra = {}) => ({ id, label, color, metal: 1, rough: 0.35, ...extra });

export const CATEGORIES = Object.freeze({
  upper: {
    label: "ארונות עליונים",
    hasFinish: true,
    options: CABINET_MATERIALS
  },
  lower: {
    label: "ארונות תחתונים",
    hasFinish: true,
    options: CABINET_MATERIALS
  },
  island: {
    label: "אי",
    hasFinish: true,
    options: CABINET_MATERIALS
  },
  counter: {
    label: "משטח עבודה",
    hasFinish: false,
    finish: "satin",
    options: COUNTER_MATERIALS
  },
  handles: {
    label: "ידיות",
    hasFinish: false,
    finish: "gloss",
    options: [
      { id: "original", label: "ללא ידיות", original: true },
      metal("brass", "פליז מוברש", "#B9914F", { texture: "brushed", strength: 0.4, scale: 3 }),
      metal("steel", "נירוסטה", "#BFC1C2", { texture: "brushed", strength: 0.4, scale: 3 }),
      metal("copper", "נחושת", "#B4704F", { texture: "brushed", strength: 0.4, scale: 3 }),
      metal("black-matte", "שחור מט", "#1C1C1C", { metal: 0.6, rough: 0.6 }),
      metal("white", "לבן", "#E9E7E2", { metal: 0, rough: 0.5 })
    ]
  },
  backsplash: {
    label: "חיפוי קיר",
    hasFinish: false,
    finish: "satin",
    options: BACKSPLASH_MATERIALS
  }
});

/** Ready-made combinations. A style only sets values; the user can change anything afterwards. */
export const STYLES = Object.freeze([
  { id: "warm-modern", label: "מודרני חם", state: { upper: ["lacquer-cream", "matte"], lower: ["walnut", "matte"], island: ["walnut", "matte"], counter: "quartz-white", handles: "original", backsplash: "original" } },
  { id: "scandi", label: "סקנדינבי בהיר", state: { upper: ["lacquer-white", "matte"], lower: ["oak-natural", "matte"], island: ["oak-natural", "matte"], counter: "quartz-white", handles: "steel", backsplash: "subway-white" } },
  { id: "dark-luxury", label: "יוקרה כהה", state: { upper: ["lacquer-charcoal", "satin"], lower: ["walnut-dark", "satin"], island: ["walnut-dark", "satin"], counter: "calacatta", handles: "brass", backsplash: "calacatta" } },
  { id: "mediterranean", label: "ים תיכוני", state: { upper: ["lacquer-cream", "matte"], lower: ["lacquer-olive", "matte"], island: ["lacquer-olive", "matte"], counter: "terrazzo", handles: "brass", backsplash: "zellige-green" } },
  { id: "industrial", label: "תעשייתי", state: { upper: ["lacquer-stone", "matte"], lower: ["lacquer-charcoal", "matte"], island: ["lacquer-charcoal", "matte"], counter: "concrete", handles: "black-matte", backsplash: "microcement" } },
  { id: "kovo-bordeaux", label: "בורדו KOVO", state: { upper: ["lacquer-cream", "satin"], lower: ["lacquer-bordeaux", "satin"], island: ["lacquer-bordeaux", "satin"], counter: "calacatta", handles: "brass", backsplash: "original" } },
  { id: "forest-brass", label: "ירוק יער ופליז", state: { upper: ["oak-rift", "matte"], lower: ["lacquer-forest", "matte"], island: ["lacquer-forest", "satin"], counter: "calacatta-gold", handles: "brass", backsplash: "zellige-white" } },
  { id: "oak-marble", label: "אלון ושיש", state: { upper: ["oak-bleached", "matte"], lower: ["oak-bleached", "matte"], island: ["oak-rift", "matte"], counter: "carrara", handles: "original", backsplash: "carrara" } },
  { id: "noir", label: "שחור על שחור", state: { upper: ["oak-black", "matte"], lower: ["lacquer-charcoal", "matte"], island: ["oak-black", "matte"], counter: "nero-marquina", handles: "black-matte", backsplash: "nero-marquina" } },
  { id: "terracotta-sun", label: "טרקוטה ושמש", state: { upper: ["lacquer-linen", "matte"], lower: ["lacquer-terracotta", "matte"], island: ["teak", "matte"], counter: "travertine", handles: "brass", backsplash: "zellige-terracotta" } },
  { id: "coastal", label: "כחול חופי", state: { upper: ["lacquer-white", "matte"], lower: ["lacquer-steel", "satin"], island: ["ash", "matte"], counter: "quartz-white", handles: "steel", backsplash: "zellige-blue" } }
]);

/** The kitchen as it is shown first. */
export const DEFAULT_STATE = Object.freeze({
  upper: ["original", "matte"], lower: ["original", "matte"], island: ["original", "matte"], counter: "original", handles: "original", backsplash: "original"
});

export const findOption = (category, id) => CATEGORIES[category]?.options.find(o => o.id === id);

/**
 * The 3D kitchen has no photo to keep, so "המקורי" there is the KOVO signature kitchen: these real options.
 * Handles stay "original" (no handles). The 3D designer shows the real names instead of "המקורי".
 */
/**
 * Kitchen sizes the 3D designer can show (components/kitchen3d LAYOUTS has the geometry under the same ids).
 * Illustrations of a layout, not measurements or prices: every KOVO kitchen is planned for its own room.
 */
export const SIZES = Object.freeze({
  compact: { label: "קומפקטי", desc: "שני ארונות גבוהים ואי קטן עם שני מושבים" },
  family: { label: "משפחתי", desc: "שלושה ארונות גבוהים ואי עם שלושה מושבים" },
  signature: { label: "סיגנצ'ר", desc: "קיר ארונות מלא ואי ארוך עם ארבעה מושבים" }
});
export const DEFAULT_SIZE = "family";

export const SIGNATURE = Object.freeze({
  upper: "lacquer-cashmere", lower: "walnut", island: "walnut", counter: "calacatta", handles: "original", backsplash: "plaster"
});

/** A design state with every "original" choice replaced by the signature option (finishes are kept). */
export function withSignature(state) {
  const out = {};
  for (const [cat, def] of Object.entries(CATEGORIES)) {
    const v = state?.[cat] ?? DEFAULT_STATE[cat];
    if (def.hasFinish) out[cat] = [v[0] === "original" ? SIGNATURE[cat] : v[0], v[1] || "matte"];
    else out[cat] = v === "original" ? SIGNATURE[cat] : v;
  }
  return out;
}

/**
 * Validate a design state (used by the backend before saving).
 * Returns a normalized copy or null if anything is unknown.
 */
export function normalizeDesignState(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const out = {};
  for (const [cat, def] of Object.entries(CATEGORIES)) {
    const v = input[cat];
    if (def.hasFinish) {
      if (!Array.isArray(v) || v.length !== 2) return null;
      if (!findOption(cat, v[0]) || !Object.hasOwn(FINISHES, v[1])) return null;
      out[cat] = [v[0], v[1]];
    } else {
      if (typeof v !== "string" || !findOption(cat, v)) return null;
      out[cat] = v;
    }
  }
  const extra = Object.keys(input).filter(k => !Object.hasOwn(CATEGORIES, k));
  return extra.length ? null : out;
}
