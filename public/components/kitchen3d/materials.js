/**
 * Materials for the 3D kitchen, built from the shared catalog (shared/kitchenCatalog.js).
 * Grayscale material maps (/assets/materials, made by tools/make_materials.py) are tinted here with each
 * option's two colours, so one wood map gives every wood, one marble map every marble.
 */
import * as T from "../../vendor/three-kit.js";
import { FINISHES } from "../../shared/kitchenCatalog.js";
import { hasEmbedded, embeddedBitmap } from "../embeddedImages.js";

const MAP_URL = name => `assets/materials/${name}.webp`;
const images = new Map();   // map name -> Promise<ImageBitmap | HTMLImageElement>
const textures = new Map(); // key -> { map, bump }
const materials = new Map();

/** Load a material map without tainting WebGL (works on the site and inside a sandboxed preview). */
export function loadMap(name) {
  if (!images.has(name)) {
    images.set(name, (async () => {
      if (hasEmbedded(MAP_URL(name))) return embeddedBitmap(MAP_URL(name));
      try {
        const res = await fetch(MAP_URL(name));
        if (!res.ok) throw new Error(res.status);
        return await createImageBitmap(await res.blob());
      } catch {
        return await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = MAP_URL(name); });
      }
    })());
  }
  return images.get(name);
}

const hex = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** Tint a map: colour = mix(color, color2, value * mix). Tile maps: R = tone, G = height (grout below .5). */
function tint(img, opt, size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  const d = ctx.getImageData(0, 0, size, size);
  const px = d.data;
  const a = hex(opt.color), b = hex(opt.color2 || opt.color), mix = opt.mix ?? 0.5;
  const bump = opt.tiles || opt.map?.startsWith("wood") || opt.map === "travertine" ? new Uint8ClampedArray(size * size * 4) : null;
  for (let i = 0; i < px.length; i += 4) {
    if (opt.tiles) {
      const tone = (px[i] / 255 - 0.5) * mix * 0.7, grout = px[i + 1] < 110;
      for (let k = 0; k < 3; k++) px[i + k] = grout ? b[k] : a[k] * (1 + tone);
    } else {
      const v = (px[i] / 255) * mix;
      if (bump) { const h = 255 - px[i]; bump[i] = bump[i + 1] = bump[i + 2] = h; bump[i + 3] = 255; }
      for (let k = 0; k < 3; k++) px[i + k] = a[k] + (b[k] - a[k]) * v;
    }
  }
  if (opt.tiles && bump) {
    // tile height comes straight from the map's G channel (read before tinting overwrote it)
    const src = document.createElement("canvas"); src.width = src.height = size;
    const sctx = src.getContext("2d", { willReadFrequently: true });
    sctx.drawImage(img, 0, 0, size, size);
    const g = sctx.getImageData(0, 0, size, size).data;
    for (let i = 0; i < g.length; i += 4) { bump[i] = bump[i + 1] = bump[i + 2] = g[i + 1]; bump[i + 3] = 255; }
  }
  ctx.putImageData(d, 0, 0);
  let bumpCanvas = null;
  if (bump) {
    bumpCanvas = document.createElement("canvas");
    bumpCanvas.width = bumpCanvas.height = size;
    bumpCanvas.getContext("2d").putImageData(new ImageData(bump, size, size), 0, 0);
  }
  return { color: c, bump: bumpCanvas };
}

function canvasTexture(canvas, srgb, repeat, aniso) {
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  return t;
}

/**
 * The surface for a catalog option.
 * opt: catalog option; finish: matte/satin/gloss for cabinet fronts; ctx: { aniso, size }.
 * UVs of every mesh are in metres, so repeat = 1 / opt.size gives true-to-scale grain, veins and tiles.
 */
export async function materialFor(opt, finish, ctx) {
  const key = `${opt.id}|${finish || ""}|${opt.map || ""}`;
  if (materials.has(key)) return materials.get(key);
  const fin = finish ? FINISHES[finish] : null;
  const params = {
    color: new T.Color(opt.map ? "#ffffff" : opt.color),
    roughness: opt.rough ?? fin?.rough ?? 0.5,
    metalness: opt.metal ?? 0,
    clearcoat: 0,
    clearcoatRoughness: 0.1
  };
  if (fin) {
    // A veneer keeps its own grain, the finish only changes the sheen
    params.roughness = opt.map ? Math.min(opt.rough ?? 0.58, fin.rough + 0.12) : fin.rough;
    params.clearcoat = fin.clear * (opt.map ? 0.6 : 1);
  }
  if (opt.polish) { params.clearcoat = opt.polish; params.clearcoatRoughness = 0.06; }
  if (opt.map) {
    const tkey = `${opt.id}|${opt.map}`;
    if (!textures.has(tkey)) {
      const img = await loadMap(opt.map);
      const { color, bump } = tint(img, opt, ctx.size);
      const rep = 1 / (opt.size || 1);
      textures.set(tkey, { map: canvasTexture(color, true, rep, ctx.aniso), bump: bump && canvasTexture(bump, false, rep, ctx.aniso) });
    }
    const tx = textures.get(tkey);
    params.map = tx.map;
    if (tx.bump) { params.bumpMap = tx.bump; params.bumpScale = opt.tiles ? 1.6 : 0.35; }
  }
  const m = new T.MeshPhysicalMaterial(params);
  materials.set(key, m);
  return m;
}

/** Fixed materials of the room and fittings. */
export async function baseMaterials(ctx) {
  const floorImg = await loadMap("floor-oak");
  const floorTex = canvasTexture(floorImg instanceof HTMLImageElement ? floorImg : toCanvas(floorImg), true, 1 / 1.1, ctx.aniso);
  const plaster = await materialFor({ id: "wall-plaster", color: "#E9E3DA", color2: "#D9D1C5", map: "concrete", mix: 0.35, size: 2.4, rough: 0.92 }, null, ctx);
  return {
    floor: new T.MeshPhysicalMaterial({ map: floorTex, roughness: 0.48, clearcoat: 0.15, clearcoatRoughness: 0.4 }),
    wall: plaster,
    ceiling: new T.MeshStandardMaterial({ color: "#F4F1EC", roughness: 0.95, emissive: "#4a453f" }),
    carcass: new T.MeshStandardMaterial({ color: "#5E5750", roughness: 0.7 }),       // warm grey melamine: the 3 mm gaps between fronts read as shadow lines
    raw: new T.MeshStandardMaterial({ color: "#D8CBB6", roughness: 0.8 }),           // raw board, seen while building
    plinth: new T.MeshStandardMaterial({ color: "#2A2725", roughness: 0.7 }),
    steel: new T.MeshPhysicalMaterial({ color: "#C9CBCC", metalness: 1, roughness: 0.28 }),
    blackGlass: new T.MeshPhysicalMaterial({ color: "#0E0E10", roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }),
    ceramic: new T.MeshPhysicalMaterial({ color: "#E9E4DA", roughness: 0.35, clearcoat: 0.6 }),
    ceramicDark: new T.MeshPhysicalMaterial({ color: "#5B4E44", roughness: 0.55 }),
    fabric: new T.MeshStandardMaterial({ color: "#E4DDD1", roughness: 1 }),
    legs: new T.MeshStandardMaterial({ color: "#1F1C1A", roughness: 0.55, metalness: 0.4 }),
    oak: await materialFor({ id: "decor-oak", color: "#C9A57A", color2: "#9A7650", map: "wood-flat", mix: 0.5, size: 0.5, rough: 0.6 }, null, ctx),
    glass: new T.MeshBasicMaterial({ color: "#FFFFFF", toneMapped: true }),
    frame: new T.MeshStandardMaterial({ color: "#2B2926", roughness: 0.5, metalness: 0.3 }),
    bulb: new T.MeshBasicMaterial({ color: "#FFE2B8" }),
    led: new T.MeshBasicMaterial({ color: "#FFD9A8" }),
    leaf: new T.MeshStandardMaterial({ color: "#56663F", roughness: 0.8, side: T.DoubleSide }),
    shadowLine: new T.MeshStandardMaterial({ color: "#1A1816", roughness: 0.9 }),
    ovenWindow: new T.MeshPhysicalMaterial({ color: "#1d1a17", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.02 }),
    hobRing: new T.MeshBasicMaterial({ color: "#47433f" }),
    leather: new T.MeshPhysicalMaterial({ color: "#6F4A33", roughness: 0.5, sheen: 0.4, sheenColor: new T.Color("#d7b08a"), sheenRoughness: 0.6 }),
    shade: new T.MeshPhysicalMaterial({ color: "#2A2520", metalness: 0.7, roughness: 0.38, side: T.DoubleSide }),
    lemon: new T.MeshStandardMaterial({ color: "#E2BE3E", roughness: 0.45 }),
    stem: new T.MeshStandardMaterial({ color: "#4B4535", roughness: 0.9 }),
    glassJar: new T.MeshPhysicalMaterial({ color: "#D9D4C7", roughness: 0.08, transparent: true, opacity: 0.45, clearcoat: 1 }),
    terracottaPot: new T.MeshStandardMaterial({ color: "#A8674A", roughness: 0.85 }),
    walnutDecor: await materialFor({ id: "decor-walnut", color: "#6E4A33", color2: "#3A2517", map: "wood-flat", mix: 0.55, size: 0.6, rough: 0.55 }, null, ctx)
  };
}

function toCanvas(bitmap) {
  const c = document.createElement("canvas");
  c.width = bitmap.width; c.height = bitmap.height;
  c.getContext("2d").drawImage(bitmap, 0, 0);
  return c;
}

/** A small swatch picture (data URL) of an option, for the designer's buttons. */
export async function swatchDataUrl(opt, size = 96) {
  if (!opt.map) return null;
  const img = await loadMap(opt.map);
  const { color } = tint(img, { ...opt, mix: opt.mix }, 256);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const zoom = Math.min(1, (opt.size ? 0.35 / opt.size : 0.5)) * 256;
  g.drawImage(color, 0, 0, zoom, zoom, 0, 0, size, size);
  return c.toDataURL("image/webp", 0.8);
}
