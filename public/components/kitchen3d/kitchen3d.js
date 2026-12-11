/**
 * KOVO 3D kitchen: a procedural, physically lit kitchen (three.js, public/vendor/three-kit.js).
 * Used by the home page story (it draws itself as a sketch and is built piece by piece on scroll)
 * and by the kitchen designer (every surface takes any option from shared/kitchenCatalog.js).
 *
 *   const k = await createKitchen(canvas, { quality: "high" | "low", ticker: gsap.ticker });
 *   k.setState(designState)  -> Promise (materials load lazily)
 *   k.setBuild(0..1)         0 = empty room with a line sketch, 1 = finished and lit
 *   k.setView("hero" | "sketch" | "build" | "designer" | "island", [to, t])
 *   k.setPointer(x, y)       -1..1, a small parallax
 *   k.setExposure(0..1)      the opening fades up from a dark room
 *   k.snapshot()             -> Promise<Blob> (a JPEG of the current frame)
 *   k.dispose()
 *
 * Coordinates are metres: y up, back wall at z = 0, the window wall at x = 2.9, the camera looks towards -z.
 */
import * as T from "../../vendor/three-kit.js";
import { findOption, DEFAULT_STATE, withSignature } from "../../shared/kitchenCatalog.js";
import { materialFor, baseMaterials } from "./materials.js";

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeBack = t => { const c = 1.25; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- camera views: a target, a direction towards the camera and the area that must fit ---------- */
const VIEWS = {
  // the opening shot: from the far end of the room (lights low), the camera travels in to "hero"
  entrance: { target: [0.3, 1.2, 1.2],   dir: [-0.14, 0.07, 1], fov: 30, w: 7.4, h: 4.0,  wp: 4.0, maxDist: 9.6 },
  hero:     { target: [0.2, 1.08, 1.3],   dir: [-0.40, 0.11, 1], fov: 30, w: 5.9, h: 2.75, wp: 3.0 },
  sketch:   { target: [0.0, 0.9, 1.3],    dir: [-0.55, 0.8, 1],  fov: 32, w: 6.0, h: 3.6,  wp: 3.4 },
  build:    { target: [0.05, 1.0, 1.25],  dir: [-0.50, 0.38, 1], fov: 30, w: 6.0, h: 3.0,  wp: 3.3 },
  designer: { target: [0.2, 1.12, 1.2],   dir: [-0.18, 0.12, 1], fov: 30, w: 5.5, h: 2.6,  wp: 3.1 },
  island:   { target: [0.9, 0.95, 2.1],   dir: [-0.55, 0.42, 1], fov: 30, w: 3.4, h: 1.9,  wp: 2.4 },
  wall:     { target: [0.7, 1.35, 0.3],   dir: [-0.12, 0.04, 1], fov: 30, w: 4.4, h: 2.5,  wp: 2.4 },
  tall:     { target: [-1.6, 1.25, 0.6],  dir: [0.35, 0.05, 1],  fov: 30, w: 3.2, h: 2.7,  wp: 2.2 },
  top:      { target: [0, 0, 3.0],        dir: [0, 1, 0.02],     fov: 40, w: 6.4, h: 7.0,  wp: 6 }
};

/* ---------- the same kitchen in three sizes (the designer offers them; the home page story uses "family") ----------
   x0: the left wall. tall: the tall units from the left wall to the base run, as [kind, x0, x1, handle side].
   island: its footprint; stools and pendants: x positions; decor: "full" | "light"; views: camera changes. */
export const LAYOUTS = {
  compact: {
    x0: -2.1,
    tall: [["fridge", -2.1, -1.5, "v-right"], ["oven", -1.5, -0.9]],
    island: { x0: 0.05, x1: 1.75, z0: 1.7, z1: 2.4 },
    stools: [0.5, 1.3], pendants: [0.45, 1.35], decor: "light",
    views: {
      designer: { target: [0.45, 1.1, 1.2], w: 5.0 },
      tall: { target: [-1.5, 1.25, 0.6], w: 2.6 },
      island: { target: [0.9, 0.95, 2.05], w: 2.9 },
      hero: { target: [0.45, 1.08, 1.3], w: 5.2 }
    }
  },
  family: {
    x0: -2.9,
    tall: [["fridge", -2.9, -2.1, "v-right"], ["oven", -2.1, -1.5], ["pantry", -1.5, -0.9, "v-left"]],
    island: { x0: -0.35, x1: 2.15, z0: 1.6, z1: 2.5 },
    stools: [0.2, 0.9, 1.6], pendants: [0.35, 1.45], decor: "full",
    views: {}
  },
  signature: {
    x0: -3.5,
    tall: [["pantry", -3.5, -2.9, "v-right"], ["fridge", -2.9, -2.1, "v-right"], ["oven", -2.1, -1.5], ["pantry", -1.5, -0.9, "v-left"]],
    island: { x0: -0.6, x1: 2.3, z0: 1.55, z1: 2.55 },
    stools: [-0.15, 0.55, 1.25, 1.95], pendants: [0.0, 0.85, 1.7], decor: "full",
    views: {
      designer: { target: [-0.3, 1.12, 1.25], w: 7.0 },
      tall: { target: [-2.2, 1.25, 0.6], w: 3.9 },
      island: { target: [0.85, 0.95, 2.1], w: 4.0 },
      hero: { target: [-0.1, 1.08, 1.3], w: 6.6 }
    }
  }
};

export async function createKitchen(canvas, { quality = "high", layout = "family", ticker = null } = {}) {
  const high = quality === "high";
  const renderer = new T.WebGLRenderer({ canvas, antialias: !high, alpha: false, powerPreference: "high-performance" });
  // Pixels are the cost of every frame (ambient occlusion runs per pixel): 1.5 is sharp on a retina screen and a
  // third cheaper than 1.75. degrade() lowers it further on a computer that cannot keep up.
  const DPR = window.devicePixelRatio || 1;
  renderer.setPixelRatio(Math.min(DPR, 1.5));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new T.Scene();
  scene.background = new T.Color("#d9d2c7");
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(lightStudio(), 0.03).texture;
  scene.environmentIntensity = 1;

  const camera = new T.PerspectiveCamera(30, 1, 0.1, 40);
  const ctx = { aniso: Math.min(8, renderer.capabilities.getMaxAnisotropy()), size: high ? 1024 : 512 };
  const M = await baseMaterials(ctx);

  /* ---------- helpers ---------- */
  const slots = { upper: [], lower: [], island: [], counter: [], backsplash: [], handles: [], faucet: [] };
  const stages = [];          // build animation: { node, kind, a, b, ... }
  const sketch = [];          // line sketch, as flat [x1,y1,z1,x2,y2,z2, ...]
  let seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  /** Write UVs in metres from world position, so every surface is true to scale and continuous across parts. */
  function worldUV(geo, ox, oy, oz, grainX = false) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + ox, y = p.getY(i) + oy, z = p.getZ(i) + oz;
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      let u, v;
      if (ay >= ax && ay >= az) { u = x; v = z; if (grainX) { u = z; v = x; } }
      else if (ax >= az) { u = z; v = y; if (grainX) { u = y; v = z; } }
      else { u = x; v = y; if (grainX) { u = y; v = x; } }
      uv.setXY(i, u + 0.5, v + 0.5);
    }
    uv.needsUpdate = true;
  }

  function addSketchBox(x0, y0, z0, x1, y1, z1) {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    const e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (const [a, b] of e) sketch.push(...c[a], ...c[b]);
  }

  /**
   * A box from world bounds. opts: round (bevel radius), slot, grainX, parent (a group), shadow flags, sketch.
   */
  function box(x0, y0, z0, x1, y1, z1, mat, opts = {}) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const r = opts.round ? Math.min(opts.round, w / 2.2, h / 2.2, d / 2.2) : 0;
    const geo = r > 0 ? new T.RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d);
    worldUV(geo, cx, cy, cz, opts.grainX);
    const mesh = new T.Mesh(geo, mat || M.carcass);
    const parent = opts.parent || world;
    mesh.position.set(cx - (parent.userData.px || 0), cy - (parent.userData.py || 0), cz - (parent.userData.pz || 0));
    mesh.castShadow = opts.cast !== false;
    mesh.receiveShadow = opts.receive !== false;
    parent.add(mesh);
    if (opts.slot) slots[opts.slot].push(mesh);
    if (opts.sketch) addSketchBox(x0, y0, z0, x1, y1, z1);
    return mesh;
  }

  /**
   * A one-sided rectangle. axis/sign = the direction it faces; (a0..a1, b0..b1) its extent on the other two axes
   * (x or z first, then y; for "y" faces: x then z); c = its position on the axis.
   */
  function face(axis, sign, a0, a1, b0, b1, c, mat) {
    const geo = new T.PlaneGeometry(a1 - a0, b1 - b0);
    if (axis === "x") geo.rotateY(sign * Math.PI / 2);
    else if (axis === "y") geo.rotateX(-sign * Math.PI / 2);
    else if (sign < 0) geo.rotateY(Math.PI);
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
    if (axis === "x") geo.translate(c, cb, ca);
    else if (axis === "y") geo.translate(ca, c, cb);
    else geo.translate(ca, cb, c);
    worldUV(geo, 0, 0, 0);
    const mesh = new T.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    world.add(mesh);
    return mesh;
  }

  /** A group whose origin (pivot) is a world point; children are placed with world coordinates. */
  function pivot(px, py, pz, parent = world) {
    const g = new T.Group();
    g.position.set(px - (parent.userData.px || 0), py - (parent.userData.py || 0), pz - (parent.userData.pz || 0));
    g.userData = { px, py, pz };
    parent.add(g);
    return g;
  }

  function stage(node, kind, a, b, extra = {}) {
    stages.push({ node, kind, a, b, base: node.position.clone(), ...extra });
  }

  /* ---------- what every size shares ---------- */
  const WIN = { z0: 1.15, z1: 3.15, y0: 0.95, y1: 2.45 };
  const GAP = 0.003, FT = 0.02;         // gap between fronts, front thickness
  const BASE = { x0: -0.9, x1: 2.9, top: 0.87, d: 0.6 };
  const UP = { x0: -0.9, x1: 1.3, y0: 1.5, y1: 2.4, d: 0.36 };
  const outsideMat = new T.MeshBasicMaterial({ map: gardenTexture(), toneMapped: true });
  outsideMat.color.setScalar(2.2);   // brighter than the room, like daylight in a photo
  // Pendant lights: always three in the scene (unused ones dark), so changing size never recompiles the shaders
  const pendantLights = [0, 1, 2].map(() => { const l = new T.PointLight("#ffcf98", 0, 3.2, 2); scene.add(l); return l; });
  const pendants = [];        // { bulb, light } of the current build
  const owned = [];           // materials made per build (bulbs, books): disposed with it
  let world = null, layoutId = null, layoutViews = {};
  let ledBar = null, sketchGeo = null, sketchMat = null, sketchLines = null, sketchCount = 0;
  let carcassIndex = 0, frontIndex = 0;

  function disposeWorld() {
    if (!world) return;
    pendantLights.forEach(l => scene.add(l));                 // take the lights out of the old pendants
    scene.remove(world);
    world.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    owned.splice(0).forEach(m => m.dispose());
    sketchMat?.dispose();
    Object.values(slots).forEach(list => { list.length = 0; });
    stages.length = 0; sketch.length = 0; pendants.length = 0;
    carcassIndex = frontIndex = 0; seed = 1;
    world = null;
  }

  function buildWorld(L) {
  world = new T.Group();
  scene.add(world);
  layoutViews = L.views || {};

  /* ---------- the room ---------- */
  const ROOM = { x0: L.x0, x1: 2.9, z1: 12, h: 2.7 };  // long enough for the opening shot from the far end
  box(ROOM.x0 - 0.2, -0.05, -0.2, ROOM.x1 + 0.2, 0, ROOM.z1, M.floor, { cast: false });
  // Walls and ceiling are one-sided planes facing into the room: from a high camera the room opens like a doll's
  // house, while the sun (outside) still sees their back faces and casts the window's light and shadow.
  face("z", 1, ROOM.x0, ROOM.x1, 0, ROOM.h, 0, M.wall);                         // back wall
  face("x", 1, 0, ROOM.z1, 0, ROOM.h, ROOM.x0, M.wall);                         // left wall
  const ceiling = face("y", -1, ROOM.x0, ROOM.x1, 0, ROOM.z1, ROOM.h, M.ceiling); // ceiling
  const RX = ROOM.x1;
  face("x", -1, 0, ROOM.z1, 0, WIN.y0, RX, M.wall);                               // right wall around the window
  face("x", -1, 0, ROOM.z1, WIN.y1, ROOM.h, RX, M.wall);
  face("x", -1, 0, WIN.z0, WIN.y0, WIN.y1, RX, M.wall);
  face("x", -1, WIN.z1, ROOM.z1, WIN.y0, WIN.y1, RX, M.wall);
  face("y", -1, RX, RX + 0.18, WIN.z0, WIN.z1, WIN.y1, M.wall);                   // window reveals
  face("z", 1, RX, RX + 0.18, WIN.y0, WIN.y1, WIN.z0, M.wall);
  face("z", -1, RX, RX + 0.18, WIN.y0, WIN.y1, WIN.z1, M.wall);
  // window frame (slim black steel) with one mullion and a stone sill
  const F = 0.045, fx0 = RX + 0.11, fx1 = RX + 0.16, RX1 = RX + 0.18;
  box(fx0, WIN.y0, WIN.z0, fx1, WIN.y0 + F, WIN.z1, M.frame);
  box(fx0, WIN.y1 - F, WIN.z0, fx1, WIN.y1, WIN.z1, M.frame);
  box(fx0, WIN.y0, WIN.z0, fx1, WIN.y1, WIN.z0 + F, M.frame);
  box(fx0, WIN.y0, WIN.z1 - F, fx1, WIN.y1, WIN.z1, M.frame);
  const midZ = (WIN.z0 + WIN.z1) / 2;
  box(fx0, WIN.y0, midZ - 0.02, fx1, WIN.y1, midZ + 0.02, M.frame);
  box(RX - 0.03, WIN.y0 - 0.03, WIN.z0 - 0.05, RX + 0.12, WIN.y0, WIN.z1 + 0.05, M.ceramic);
  // the view outside: a soft garden in late sun
  const outside = new T.Mesh(new T.PlaneGeometry(14, 7), outsideMat);
  outside.position.set(RX + 3.2, 1.6, 2.2);
  outside.rotation.y = -Math.PI / 2;
  world.add(outside);
  // skirting
  box(ROOM.x0, 0, 0.62, ROOM.x0 + 0.012, 0.07, ROOM.z1, M.wall, { cast: false });
  // ceiling downlights
  for (const [x, z] of [[(L.x0 - 0.9) / 2, 1.1], [0.0, 1.0], [1.9, 1.0], [L.island.x0 - 0.65, 3.6], [2.0, 3.6]]) {
    const d = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.01, 24), M.bulb);
    d.position.set(x, ROOM.h - 0.004, z);
    world.add(d);
  }

  /* ---------- tall units (left): fridge, ovens, pantry ---------- */
  const TALL = { x0: L.x0, x1: -0.9, top: 2.4, d: 0.6 };

  function carcass(x0, x1, y0, y1, d, hangFromTop = false) {
    const g = pivot((x0 + x1) / 2, hangFromTop ? y1 : 0, 0);
    if (!hangFromTop) box(x0 + 0.06, 0, 0.0, x1 - 0.06, 0.1, d - 0.06, M.plinth, { parent: g, cast: false });
    box(x0, hangFromTop ? y0 : 0.1, 0, x1, y1, d, M.carcass, { parent: g, sketch: true });
    const i = carcassIndex++;
    stage(g, "growY", 0.14 + i * 0.008, 0.26 + i * 0.008);
    return g;
  }

  /** A cabinet front (door or drawer). handle: "v-left" | "v-right" | "h" | null */
  function front(x0, y0, x1, y1, z, slot, handle) {
    const g = pivot((x0 + x1) / 2, (y0 + y1) / 2, z + FT / 2);
    box(x0 + GAP, y0 + GAP, z, x1 - GAP, y1 - GAP, z + FT, null, { parent: g, round: 0.0025, slot });
    if (handle) handleBar(g, x0, y0, x1, y1, z + FT, handle);
    const i = frontIndex++;
    stage(g, "pop", 0.32 + (i % 30) * 0.0045, 0.41 + (i % 30) * 0.0045, { dz: 0.35 });
    return g;
  }

  function handleBar(g, x0, y0, x1, y1, z, kind) {
    const len = kind === "h" ? Math.min(0.32, (x1 - x0) * 0.55) : Math.min(0.26, (y1 - y0) * 0.4);
    const bar = new T.Mesh(new T.CylinderGeometry(0.0065, 0.0065, len, 16), M.steel);
    const legs = [];
    for (let k = 0; k < 2; k++) legs.push(new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.03, 10), M.steel));
    const hz = z + 0.03 - g.userData.pz;
    if (kind === "h") {
      const cy = (y1 - 0.06) - g.userData.py;
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, cy, hz);
      legs.forEach((l, k) => { l.rotation.x = Math.PI / 2; l.position.set((k ? 1 : -1) * (len / 2 - 0.02), cy, hz - 0.015); });
    } else {
      const cx = (kind === "v-left" ? x0 + 0.045 : x1 - 0.045) - g.userData.px;
      // tall doors: at hand height; upper doors: near the bottom; base doors: near the top
      const wy = y0 >= 1.4 ? y0 + 0.06 + len / 2 : y1 - y0 > 1 ? Math.min(1.05, y1 - 0.1 - len / 2) : y1 - 0.06 - len / 2;
      const cy = wy - g.userData.py;
      bar.position.set(cx, cy, hz);
      legs.forEach((l, k) => { l.rotation.x = Math.PI / 2; l.position.set(cx, cy + (k ? 1 : -1) * (len / 2 - 0.02), hz - 0.015); });
    }
    for (const m of [bar, ...legs]) { m.castShadow = true; g.add(m); slots.handles.push(m); }
  }

  // fridge, oven and pantry columns
  for (const [kind, x0, x1, side = "v-left"] of L.tall) {
    carcass(x0, x1, 0, TALL.top, TALL.d);
    if (kind === "oven") {
      front(x0, 0.1, x1, 0.56, TALL.d, "lower", "h");
      const ovens = pivot((x0 + x1) / 2, 1.0, TALL.d);
      appliance(ovens, x0, 0.56, x1, 1.16, TALL.d, true);
      appliance(ovens, x0, 1.16, x1, 1.58, TALL.d, false);
      stage(ovens, "pop", 0.66, 0.74, { dz: 0.2 });
      front(x0, 1.58, x1, TALL.top, TALL.d, "lower", "v-left");
    } else {
      front(x0, 0.1, x1, 1.42, TALL.d, "lower", side);
      front(x0, 1.42, x1, TALL.top, TALL.d, "lower", side);
    }
  }
  // bulkhead above the tall units and the uppers
  box(TALL.x0, TALL.top, 0, TALL.x1, ROOM.h, TALL.d + 0.02, M.wall, { cast: true });
  box(UP.x0, UP.y1, 0, UP.x1, ROOM.h, UP.d + 0.02, M.wall, { cast: true });

  function appliance(g, x0, y0, x1, y1, z, big) {
    box(x0 + GAP, y0 + GAP, z, x1 - GAP, y1 - GAP, z + 0.024, M.blackGlass, { parent: g, round: 0.002 });
    box(x0 + 0.02, y1 - 0.075, z + 0.024, x1 - 0.02, y1 - 0.06, z + 0.03, M.steel, { parent: g });   // top trim
    box(x0 + 0.05, y1 - 0.11, z + 0.045, x1 - 0.05, y1 - 0.095, z + 0.06, M.steel, { parent: g, round: 0.005 }); // handle
    box(x0 + 0.06, y0 + 0.06, z + 0.0241, x1 - 0.06, y1 - (big ? 0.16 : 0.13), z + 0.0245, M.ovenWindow, { parent: g, cast: false });
  }

  /* ---------- base run (back wall) with a sink ---------- */
  const SINK = { x0: 1.55, x1: 2.15, z0: 0.11, z1: 0.5 };
  const baseUnits = [
    [-0.9, -0.1, "drawers3"], [-0.1, 0.7, "drawers2"], [0.7, 1.3, "door"], [1.3, 2.3, "doors"], [2.3, 2.9, "drawers3"]
  ];
  for (const [x0, x1, kind] of baseUnits) {
    carcass(x0, x1, 0, BASE.top, BASE.d);
    const z = BASE.d, y0 = 0.1, y1 = BASE.top - 0.012;
    if (kind === "drawers3") {
      const a = y0 + (y1 - y0) * 0.42, b = y0 + (y1 - y0) * 0.75;
      front(x0, y0, x1, a, z, "lower", "h"); front(x0, a, x1, b, z, "lower", "h"); front(x0, b, x1, y1, z, "lower", "h");
    } else if (kind === "drawers2") {
      const a = y0 + (y1 - y0) * 0.55;
      front(x0, y0, x1, a, z, "lower", "h"); front(x0, a, x1, y1, z, "lower", "h");
    } else if (kind === "door") {
      front(x0, y0, x1, y1, z, "lower", "h");
    } else {
      const m = (x0 + x1) / 2;
      front(x0, y0, m, y1, z, "lower", "v-right"); front(m, y0, x1, y1, z, "lower", "v-left");
    }
  }

  /* ---------- counters (stone slabs, cut around the sink) ---------- */
  const CT = { y0: BASE.top, y1: BASE.top + 0.03, z1: BASE.d + 0.02 };
  function slab(x0, x1, z0, z1, pivotX, parentArgs = {}) {
    return box(x0, CT.y0, z0, x1, CT.y1, z1, null, { slot: "counter", grainX: true, round: 0.0025, sketch: true, ...parentArgs });
  }
  const backCounter = pivot(BASE.x0, CT.y0, 0.3);
  slab(BASE.x0, SINK.x0, 0, CT.z1, 0, { parent: backCounter });
  slab(SINK.x1, BASE.x1, 0, CT.z1, 0, { parent: backCounter });
  slab(SINK.x0, SINK.x1, 0, SINK.z0, 0, { parent: backCounter });
  slab(SINK.x0, SINK.x1, SINK.z1, CT.z1, 0, { parent: backCounter });
  stage(backCounter, "growX", 0.5, 0.62);
  // sink basin (under-mounted steel) and a tall faucet
  const sinkG = pivot((SINK.x0 + SINK.x1) / 2, CT.y0, (SINK.z0 + SINK.z1) / 2);
  const sd = 0.2, sy = CT.y0 - sd;
  box(SINK.x0, sy, SINK.z0, SINK.x1, sy + 0.01, SINK.z1, M.steel, { parent: sinkG });
  box(SINK.x0 - 0.01, sy, SINK.z0, SINK.x0, CT.y0, SINK.z1, M.steel, { parent: sinkG });
  box(SINK.x1, sy, SINK.z0, SINK.x1 + 0.01, CT.y0, SINK.z1, M.steel, { parent: sinkG });
  box(SINK.x0, sy, SINK.z0 - 0.01, SINK.x1, CT.y0, SINK.z0, M.steel, { parent: sinkG });
  box(SINK.x0, sy, SINK.z1, SINK.x1, CT.y0, SINK.z1 + 0.01, M.steel, { parent: sinkG });
  faucet(sinkG, (SINK.x0 + SINK.x1) / 2, SINK.z0 - 0.06);
  stage(sinkG, "pop", 0.7, 0.78, { dy: 0.25 });

  function faucet(g, x, z) {
    const lx = x - g.userData.px, lz = z - g.userData.pz, ly = CT.y1 - g.userData.py;
    const baseM = new T.Mesh(new T.CylinderGeometry(0.026, 0.03, 0.05, 28), M.steel);
    baseM.position.set(lx, ly + 0.025, lz);
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(lx, ly + 0.04, lz), new T.Vector3(lx, ly + 0.3, lz), new T.Vector3(lx, ly + 0.4, lz + 0.05),
      new T.Vector3(lx, ly + 0.38, lz + 0.16), new T.Vector3(lx, ly + 0.3, lz + 0.2)
    ]);
    const neck = new T.Mesh(new T.TubeGeometry(curve, 64, 0.012, 16, false), M.steel);
    const lever = new T.Mesh(new T.CylinderGeometry(0.007, 0.007, 0.09, 12), M.steel);
    lever.rotation.z = Math.PI / 2.6;
    lever.position.set(lx + 0.05, ly + 0.17, lz);
    for (const m of [baseM, neck, lever]) { m.castShadow = true; g.add(m); slots.faucet.push(m); }
  }

  /* ---------- backsplash, upper cabinets, open shelves ---------- */
  const splash = pivot(0, CT.y1, 0.005);
  box(BASE.x0, CT.y1, 0, UP.x1, UP.y0, 0.012, null, { parent: splash, slot: "backsplash", sketch: true });
  box(UP.x1, CT.y1, 0, BASE.x1, ROOM.h, 0.012, null, { parent: splash, slot: "backsplash" });
  stage(splash, "growY", 0.54, 0.66);

  for (let i = 0; i < 4; i++) {
    const x0 = UP.x0 + i * 0.55, x1 = x0 + 0.55;
    carcass(x0, x1, UP.y0, UP.y1, UP.d, true);
    front(x0, UP.y0, x1, UP.y1, UP.d, "upper", i % 2 ? "v-left" : "v-right");
  }
  // finished end panel and the LED line under the uppers
  const endPanel = pivot(UP.x1, UP.y1, UP.d / 2);
  box(UP.x1, UP.y0 - 0.0, 0, UP.x1 + 0.02, UP.y1, UP.d + FT, null, { parent: endPanel, slot: "upper" });
  stage(endPanel, "growY", 0.42, 0.5, { flip: true });
  ledBar = box(UP.x0 + 0.03, UP.y0 - 0.006, UP.d - 0.06, UP.x1 - 0.03, UP.y0, UP.d - 0.045, M.led, { cast: false, receive: false });
  // shelves with lights, plates, vases and books
  const shelves = pivot(2.1, 1.6, 0.13);
  for (const y of [1.72, 2.12]) {
    box(UP.x1 + 0.08, y, 0.012, BASE.x1, y + 0.04, 0.27, M.oak, { parent: shelves, grainX: true, round: 0.003, sketch: true });
  }
  decorShelves(shelves);
  stage(shelves, "pop", 0.68, 0.78, { dy: 0.1 });

  /* ---------- the island: waterfall stone, fluted front, induction ---------- */
  const IS = { ...L.island, top: 0.87, o: 0.36 };
  const IZ = (IS.z0 + IS.z1) / 2;
  const islandBody = pivot((IS.x0 + IS.x1) / 2, 0, IZ);
  box(IS.x0 + 0.06, 0, IS.z0 + 0.06, IS.x1 - 0.06, 0.1, IS.z1 - 0.06, M.plinth, { parent: islandBody, cast: false });
  box(IS.x0, 0.1, IS.z0, IS.x1, IS.top, IS.z1, M.carcass, { parent: islandBody, sketch: true });
  stage(islandBody, "growY", 0.24, 0.36);
  // working side (faces the back run): drawers
  const nUnits = Math.max(2, Math.round((IS.x1 - IS.x0) / 0.83)), uw = (IS.x1 - IS.x0) / nUnits;
  for (let u = 0; u < nUnits; u++) {
    const x0 = IS.x0 + u * uw, x1 = x0 + uw;
    const a = 0.1 + (IS.top - 0.1) * 0.5;
    frontIsland(x0, 0.1, x1, a); frontIsland(x0, a, x1, IS.top - 0.012);
  }
  function frontIsland(x0, y0, x1, y1) {
    const g = pivot((x0 + x1) / 2, (y0 + y1) / 2, IS.z0 - FT / 2);
    box(x0 + GAP, y0 + GAP, IS.z0 - FT, x1 - GAP, y1 - GAP, IS.z0, null, { parent: g, round: 0.0025, slot: "island" });
    const i = frontIndex++;
    stage(g, "pop", 0.36 + (i % 12) * 0.006, 0.46 + (i % 12) * 0.006, { dz: -0.3 });
  }
  // seating side: fluted panel
  const flutes = pivot((IS.x0 + IS.x1) / 2, 0, IS.z1);
  const fw = 0.05;
  for (let x = IS.x0 + 0.004; x + fw <= IS.x1 + 0.001; x += fw + 0.004) {
    box(x, 0.0, IS.z1, Math.min(x + fw, IS.x1), IS.top, IS.z1 + 0.022, null, { parent: flutes, round: 0.009, slot: "island" });
  }
  stage(flutes, "growY", 0.4, 0.52);
  // counter + waterfall ends
  const wf = 0.04, ctTop = IS.top + 0.05;
  const islandTop = pivot(IS.x0, ctTop, IZ + 0.2);
  box(IS.x0 - wf, IS.top, IS.z0 - 0.02, IS.x1 + wf, ctTop, IS.z1 + IS.o, null, { parent: islandTop, slot: "counter", grainX: true, round: 0.003, sketch: true });
  stage(islandTop, "growX", 0.52, 0.64);
  for (const [x0, x1] of [[IS.x0 - wf, IS.x0], [IS.x1, IS.x1 + wf]]) {
    const g = pivot(x0, IS.top, IZ + 0.2);
    box(x0, 0, IS.z0 - 0.02, x1, IS.top, IS.z1 + IS.o, null, { parent: g, slot: "counter", round: 0.003, sketch: true });
    stage(g, "growY", 0.58, 0.67, { flip: true });
  }
  // induction hob, flush
  const hx = IS.x0 + 0.5;
  const hob = pivot(hx, ctTop, 2.0);
  box(hx - 0.32, ctTop, 1.73, hx + 0.32, ctTop + 0.004, 2.25, M.blackGlass, { parent: hob, round: 0.002, cast: false });
  for (const [x, z, r] of [[-0.17, 1.86, 0.08], [-0.17, 2.11, 0.065], [0.15, 1.86, 0.065], [0.15, 2.11, 0.085]]) {
    const ring = new T.Mesh(new T.TorusGeometry(r, 0.0015, 6, 48), M.hobRing);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.0045, z - 2.0);
    hob.add(ring);
  }
  stage(hob, "pop", 0.7, 0.78);
  decorIsland();

  /* ---------- stools and pendants ---------- */
  L.stools.forEach((x, i) => {
    const g = pivot(x, 0, IS.z1 + 0.62);
    stool(g);
    g.rotation.y = (i - (L.stools.length - 1) / 2) * 0.06;
    stage(g, "pop", 0.74 + i * 0.02, 0.84 + i * 0.02, { dz: 0.5 });
  });
  L.pendants.forEach((x, i) => {
    const g = pivot(x, ROOM.h, IZ);
    pendants.push(pendant(g, pendantLights[i]));
    stage(g, "drop", 0.78 + i * 0.03, 0.9 + i * 0.03);
  });

  function stool(g) {
    const seat = new T.Mesh(new T.CylinderGeometry(0.19, 0.18, 0.06, 40), M.leather);
    seat.position.y = 0.665;
    const cushion = new T.Mesh(new T.TorusGeometry(0.175, 0.03, 12, 40), M.leather);
    cushion.rotation.x = Math.PI / 2;
    cushion.position.y = 0.665;
    const back = new T.Mesh(new T.TorusGeometry(0.16, 0.012, 8, 32, Math.PI * 0.9), M.legs);
    back.position.set(0, 0.86, 0);
    back.rotation.set(0, 0, Math.PI * 0.05);
    const parts = [seat, cushion];
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2;
      const leg = new T.Mesh(new T.CylinderGeometry(0.011, 0.013, 0.66, 10), M.legs);
      leg.position.set(Math.cos(a) * 0.15, 0.33, Math.sin(a) * 0.15);
      leg.rotation.set(Math.sin(a) * 0.09, 0, -Math.cos(a) * 0.09);
      parts.push(leg);
    }
    const ring = new T.Mesh(new T.TorusGeometry(0.155, 0.008, 8, 40), M.legs);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.26;
    parts.push(ring);
    for (const m of parts) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
  }

  function pendant(g, light) {
    const drop = 0.95;
    const cord = new T.Mesh(new T.CylinderGeometry(0.003, 0.003, drop, 6), M.legs);
    cord.position.y = -drop / 2;
    const pts = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new T.Vector2(0.012 + Math.sin(t * Math.PI / 2) * 0.19, -t * t * 0.02 - t * 0.17)); }
    const shade = new T.Mesh(new T.LatheGeometry(pts, 48), M.shade);
    shade.position.y = -drop;
    const cap = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.02, 20), M.shade);
    cap.position.y = -0.01;
    const bulbMat = M.bulb.clone();
    owned.push(bulbMat);
    const bulb = new T.Mesh(new T.SphereGeometry(0.035, 20, 12), bulbMat);
    bulb.position.y = -drop - 0.12;
    light.position.set(0, -drop - 0.16, 0);
    for (const m of [cord, shade, cap]) { m.castShadow = true; g.add(m); }
    g.add(bulb, light);
    return { bulb, light };
  }

  /* ---------- decor ---------- */
  function decorIsland() {
    const dx = IS.x1 - 0.8;
    const g = pivot(dx, ctTop, 2.15);
    // fruit bowl
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new T.Vector2(0.03 + Math.sin(t * Math.PI / 2) * 0.13, Math.pow(t, 1.6) * 0.08)); }
    const bowl = new T.Mesh(new T.LatheGeometry(pts, 40), M.ceramicDark);
    bowl.material = M.ceramicDark;
    bowl.position.set(0.25, 0, -0.05);
    g.add(bowl);
    for (const [x, z, r] of [[0.22, -0.07, 0.035], [0.29, -0.02, 0.034], [0.24, 0.0, 0.033], [0.3, -0.09, 0.032]]) {
      const lemon = new T.Mesh(new T.SphereGeometry(r, 20, 14), M.lemon);
      lemon.scale.set(1, 0.9, 1.15);
      lemon.position.set(x, 0.045 + r * 0.6, z);
      g.add(lemon);
    }
    g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    stage(g, "pop", 0.82, 0.9, { dy: 0.15 });
    if (L.decor !== "full") return;     // small island: the hob needs the room
    // a board and a vase with branches
    const board = box(dx - 0.38, ctTop, 2.0, dx - 0.02, ctTop + 0.02, 2.28, M.oak, { parent: g, round: 0.006 });
    board.castShadow = true;
    const vpts = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14; vpts.push(new T.Vector2(0.045 + Math.sin(t * Math.PI) * 0.05 - t * 0.02, t * 0.3)); }
    const vase = new T.Mesh(new T.LatheGeometry(vpts, 32), M.ceramic);
    vase.position.set(-0.55, 0, 0.05);
    g.add(vase);
    branches(g, -0.55, 0.28, 0.05);
    g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  }

  function branches(g, x, y, z) {
    for (let k = 0; k < 5; k++) {
      const a = k * 1.3 + 0.3, lean = 0.18 + (k % 3) * 0.07;
      const p0 = new T.Vector3(x, y - 0.05, z);
      const p1 = new T.Vector3(x + Math.cos(a) * lean * 0.5, y + 0.25 + k * 0.03, z + Math.sin(a) * lean * 0.5);
      const p2 = new T.Vector3(x + Math.cos(a) * lean, y + 0.45 + (k % 2) * 0.08, z + Math.sin(a) * lean);
      const stem = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([p0, p1, p2]), 12, 0.003, 5), M.stem);
      g.add(stem);
      for (let j = 0; j < 7; j++) {
        const t = 0.35 + j * 0.09;
        const p = new T.CatmullRomCurve3([p0, p1, p2]).getPoint(Math.min(t, 1));
        const leaf = new T.Mesh(new T.SphereGeometry(0.022, 8, 6), M.leaf);
        leaf.scale.set(1, 0.25, 0.55);
        leaf.position.copy(p).add(new T.Vector3((j % 2 ? 1 : -1) * 0.02, 0, 0.01));
        leaf.rotation.set(j * 0.7, a + j, 0.4);
        g.add(leaf);
      }
    }
  }

  function decorShelves(g) {
    const add = m => { m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    const px = g.userData.px, py = g.userData.py, pz = g.userData.pz;
    // a stack of plates on the lower shelf
    for (let i = 0; i < 6; i++) {
      const p = add(new T.Mesh(new T.CylinderGeometry(0.12, 0.1, 0.014, 40), M.ceramic));
      p.position.set(1.75 - px, 1.76 + i * 0.016 + 0.007 - py, 0.15 - pz);
    }
    // bowls, vase, books
    const vpts = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14; vpts.push(new T.Vector2(0.06 + Math.sin(t * Math.PI * 0.9) * 0.05 - t * t * 0.05, t * 0.26)); }
    const vase = add(new T.Mesh(new T.LatheGeometry(vpts, 32), M.ceramicDark));
    vase.position.set(2.5 - px, 1.76 - py, 0.14 - pz);
    const jar = add(new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 0.14, 28), M.glassJar));
    jar.position.set(2.2 - px, 1.83 - py, 0.13 - pz);
    const colors = ["#6E1D2A", "#D9CDB8", "#3B3D3F", "#A88E68", "#E9E4DA"];
    let bx = 1.55;
    colors.forEach((c, i) => {
      const w = 0.03 + (i % 2) * 0.012, h = 0.2 + (i % 3) * 0.03;
      const bookMat = new T.MeshStandardMaterial({ color: c, roughness: 0.8 });
      owned.push(bookMat);
      const b = add(new T.Mesh(new T.BoxGeometry(w, h, 0.17), bookMat));
      b.position.set(bx - px, 2.16 + h / 2 - py, 0.14 - pz);
      if (i === 4) { b.rotation.z = -0.25; b.position.x += 0.04; }
      bx += w + 0.004;
    });
    const bowl = add(new T.Mesh(new T.CylinderGeometry(0.09, 0.05, 0.07, 32), M.ceramic));
    bowl.position.set(2.35 - px, 2.195 - py, 0.14 - pz);
    // a small plant on the counter by the window
    const pot = add(new T.Mesh(new T.CylinderGeometry(0.07, 0.055, 0.14, 28), M.terracottaPot));
    pot.position.set(2.62 - px, CT.y1 + 0.07 - py, 0.24 - pz);
    for (let k = 0; k < 14; k++) {
      const leaf = add(new T.Mesh(new T.SphereGeometry(0.045, 10, 8), M.leaf));
      const a = k * 2.4;
      leaf.scale.set(0.5, 0.18, 1);
      leaf.position.set(2.62 - px + Math.cos(a) * 0.06, CT.y1 + 0.17 + (k % 4) * 0.03 - py, 0.24 - pz + Math.sin(a) * 0.06);
      leaf.rotation.set(0.5 + (k % 3) * 0.3, a, 0.3);
    }
    // cutting boards leaning on the splash
    const b1 = add(new T.Mesh(new T.BoxGeometry(0.34, 0.46, 0.02), M.oak));
    b1.position.set(-0.45 - px, CT.y1 + 0.23 - py, 0.06 - pz);
    b1.rotation.x = -0.12;
    const b2 = add(new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.02, 40), M.walnutDecor));
    b2.rotation.x = Math.PI / 2 - 0.12;
    b2.position.set(-0.2 - px, CT.y1 + 0.18 - py, 0.08 - pz);
  }

  /* ---------- the line sketch ---------- */
  sketchGeo = new T.BufferGeometry();
  sketchGeo.setAttribute("position", new T.Float32BufferAttribute(sketch, 3));
  sketchMat = new T.LineBasicMaterial({ color: "#630209", transparent: true, opacity: 1, depthTest: false });
  sketchLines = new T.LineSegments(sketchGeo, sketchMat);
  sketchLines.renderOrder = 10;
  world.add(sketchLines);
  sketchCount = sketch.length / 3;
  }

  layoutId = LAYOUTS[layout] ? layout : "family";
  buildWorld(LAYOUTS[layoutId]);

  /* ---------- light ---------- */
  const sun = new T.DirectionalLight("#fff1dc", 3.2);
  sun.position.set(8.2, 4.5, 0.0);
  sun.target.position.set(0.2, 0, 2.6);
  scene.add(sun, sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, near: 1, far: 20 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.015;
  sun.shadow.radius = high ? 3 : 2;
  const leds = [];
  for (let i = 0; i < 3; i++) {
    const l = new T.PointLight("#ffd29a", 0, 1.6, 2);
    l.position.set(UP.x0 + 0.37 + i * 0.73, UP.y0 - 0.05, UP.d - 0.1);
    scene.add(l);
    leds.push(l);
  }

  /* ---------- post processing (desktop): ambient occlusion ---------- */
  let composer = null, gtao = null;
  if (high) {
    const rt = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 });
    composer = new T.EffectComposer(renderer, rt);
    composer.addPass(new T.RenderPass(scene, camera));
    gtao = new T.GTAOPass(scene, camera, 1, 1);
    gtao.blendIntensity = 1;
    gtao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.8, thickness: 1.5, scale: 1.5, samples: 12 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
    composer.addPass(gtao);
    composer.addPass(new T.OutputPass());
  }

  /* ---------- state ---------- */
  let build = 1, lightsOn = 1, exposure = 1;
  const viewOf = name => ({ ...(VIEWS[name] || VIEWS.hero), ...(layoutViews[name] || {}) });
  const view = { fromName: "hero", toName: "hero", from: viewOf("hero"), to: viewOf("hero"), t: 0 };
  const pointer = { x: 0, y: 0 }, orbit = { yaw: 0, pitch: 0 }, shift = { x: 0, y: 0 };
  let width = 1, height = 1, dirty = true, shadowsDirty = true, raf = 0, disposed = false;
  let lastShadow = -1e9, shadowTimer = 0;

  function applyBuild() {
    const p = build;
    for (const s of stages) {
      const e = seg(p, s.a, s.b);
      const n = s.node;
      n.visible = e > 0.0005;
      if (!n.visible) continue;
      switch (s.kind) {
        case "growY": n.scale.y = Math.max(0.001, easeInOut(e)); break;
        case "growX": n.scale.x = Math.max(0.001, easeInOut(e)); break;
        case "pop": {
          const k = easeBack(e);
          n.scale.setScalar(Math.max(0.001, k));
          n.position.set(s.base.x, s.base.y + (s.dy || 0) * (1 - easeOut(e)), s.base.z + (s.dz || 0) * (1 - easeOut(e)));
          break;
        }
        case "drop": n.position.y = s.base.y + 1.2 * (1 - easeOut(e)); break;
      }
    }
    // the sketch draws itself, then fades as the real parts arrive
    const draw = seg(p, 0.0, 0.13);
    sketchGeo.setDrawRange(0, Math.floor(sketchCount * easeOut(draw) / 2) * 2);
    sketchMat.opacity = 0.9 * (1 - seg(p, 0.3, 0.6));
    sketchLines.visible = draw > 0 && sketchMat.opacity > 0.01;
    ledBar.visible = p > 0.5;
    applyLights();
    shadowsDirty = true;
  }

  function applyLights() {
    const L = lightsOn * seg(build, 0.86, 1);
    sun.intensity = lerp(5.5, 7, L);
    sun.color.set("#fff6ea").lerp(new T.Color("#ffd9a8"), L);
    scene.environmentIntensity = lerp(1.0, 0.85, L);
    renderer.toneMappingExposure = lerp(1.04, 1.0, L) * exposure;
    for (const l of leds) l.intensity = 0.9 * L;
    M.led.color.set("#4a4440").lerp(new T.Color("#fff0d6"), L);
    for (const l of pendantLights) l.intensity = 0;
    for (const p of pendants) { p.light.intensity = 1.6 * L; p.bulb.material.color.set("#6b6258").lerp(new T.Color("#fff4dc"), L); }
  }

  const _t = new T.Vector3(), _d = new T.Vector3(), _up = new T.Vector3(0, 1, 0);
  function applyCamera() {
    const a = view.from, b = view.to, t = easeInOut(clamp01(view.t));
    const tgt = _t.set(...a.target).lerp(new T.Vector3(...b.target), t);
    const dir = _d.set(...a.dir).normalize().lerp(new T.Vector3(...b.dir).normalize(), t);
    dir.applyAxisAngle(_up, pointer.x * 0.05 + orbit.yaw);
    dir.y += pointer.y * 0.03 + orbit.pitch;
    dir.normalize();
    const fov = lerp(a.fov, b.fov, t);
    const aspect = width / height;
    const portrait = aspect < 0.9;
    const vfov = portrait ? Math.min(48, fov * 1.5) : fov;
    const tanV = Math.tan(T.MathUtils.degToRad(vfov / 2));
    let dist;
    if (portrait) {
      // narrow screens: fit the width that matters, let the room run off the top and bottom
      dist = Math.min(10.5, lerp(a.wp, b.wp, t) / (2 * tanV * aspect));
      tgt.y -= 0.12;
    } else {
      dist = Math.max(lerp(a.w, b.w, t) / (2 * tanV * aspect), lerp(a.h, b.h, t) / (2 * tanV));
    }
    if (a.maxDist || b.maxDist) dist = Math.min(dist, lerp(a.maxDist || dist, b.maxDist || dist, t)); // stay inside the room
    camera.fov = vfov;
    camera.aspect = aspect;
    camera.position.copy(tgt).addScaledVector(dir, dist);
    camera.lookAt(tgt);
    // shift the picture (leave room for text) without moving the camera
    if (shift.x || shift.y) camera.setViewOffset(width, height, shift.x * width, shift.y * height, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  let lastState = DEFAULT_STATE;
  async function setState(state = DEFAULT_STATE) {
    lastState = state;
    const ids = withSignature(state);
    const cab = async cat => materialFor(findOption(cat, ids[cat][0]), ids[cat][1], ctx);
    const [upper, lower, island, counter, splashM, handles] = await Promise.all([
      cab("upper"), cab("lower"), cab("island"),
      materialFor(findOption("counter", ids.counter), null, ctx),
      materialFor(findOption("backsplash", ids.backsplash), null, ctx),
      ids.handles !== "original" ? handleMaterial(findOption("handles", ids.handles)) : null
    ]);
    if (disposed) return;
    const assign = (list, m) => list.forEach(x => { x.material = m; });
    assign(slots.upper, upper); assign(slots.lower, lower); assign(slots.island, island);
    assign(slots.counter, counter); assign(slots.backsplash, splashM);
    slots.handles.forEach(x => { x.visible = !!handles; if (handles) x.material = handles; });
    assign(slots.faucet, handles && handles.metalness > 0.5 ? handles : M.steel);
    invalidate();
  }

  const handleMats = new Map();
  function handleMaterial(opt) {
    if (!handleMats.has(opt.id)) {
      handleMats.set(opt.id, new T.MeshPhysicalMaterial({ color: opt.color, metalness: opt.metal ?? 1, roughness: opt.rough ?? 0.35, clearcoat: opt.metal ? 0 : 0.3 }));
    }
    return handleMats.get(opt.id);
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width)); height = Math.max(1, Math.round(r.height));
    renderer.setSize(width, height, false);
    if (composer) {
      const pr = renderer.getPixelRatio();
      composer.setPixelRatio(pr);
      composer.setSize(width, height);
    }
    applyCamera();
    invalidate();
  }

  // The shadow map is a whole extra pass over the scene. While the kitchen is being built by the scroll it changes on
  // every frame, so it is redrawn at most ~30 times a second, plus once more when the motion stops.
  function shadowPass(force) {
    if (!shadowsDirty) return;
    const now = performance.now();
    if (force || now - lastShadow >= 32) {
      renderer.shadowMap.needsUpdate = true; shadowsDirty = false; lastShadow = now;
      clearTimeout(shadowTimer); shadowTimer = 0;
    } else if (!shadowTimer) {
      shadowTimer = setTimeout(() => { shadowTimer = 0; if (shadowsDirty) invalidate(); }, 40);
    }
  }
  function render(force = true) {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (disposed) return;
    applyCamera();
    shadowPass(force);
    if (composer) composer.render(); else renderer.render(scene, camera);
    dirty = false;
  }
  // With a ticker (GSAP's), the kitchen draws at the end of the same tick that moved the scroll and the timelines:
  // one loop for the whole page. Without one it schedules its own frame.
  const onTick = () => { if (dirty && !disposed) render(false); };
  if (ticker) ticker.add(onTick);
  function invalidate() {
    dirty = true;
    if (!ticker && !raf && !disposed) raf = requestAnimationFrame(() => { raf = 0; render(false); });
  }
  // degrade() steps: fewer pixels first (the ambient occlusion keeps its look), then no ambient occlusion
  const LEVELS = high ? [() => setPR(1.25), () => setPR(1), () => dropAO()] : [() => setPR(1.25), () => setPR(1)];
  let level = 0;
  function setPR(v) { renderer.setPixelRatio(Math.min(DPR, v)); }
  function dropAO() { if (composer) { composer.dispose?.(); composer = null; gtao = null; } }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  applyBuild();
  await setState(DEFAULT_STATE);
  // compile every material before the first frame, so the first scroll does not stutter
  renderer.compile(scene, camera);

  return {
    canvas, scene, camera, renderer, gtao,
    setState,
    setBuild(p) { const v = clamp01(p); if (v !== build) { build = v; applyBuild(); invalidate(); } },
    setLights(v) { v = clamp01(v); if (v !== lightsOn) { lightsOn = v; applyLights(); invalidate(); } },
    setExposure(v) { v = Math.max(0, v); if (v !== exposure) { exposure = v; applyLights(); invalidate(); } },
    setView(from, to = from, t = 0) {
      let changed = t !== view.t;
      if (from !== view.fromName) { view.fromName = from; view.from = viewOf(from); changed = true; }
      if (to !== view.toName) { view.toName = to; view.to = viewOf(to); changed = true; }
      if (changed) { view.t = t; invalidate(); }
    },
    /** Rebuild the kitchen in another size ("compact" | "family" | "signature"), keeping its materials. */
    async setLayout(id) {
      if (!LAYOUTS[id] || id === layoutId) return;
      disposeWorld();
      layoutId = id;
      buildWorld(LAYOUTS[id]);
      view.from = viewOf(view.fromName); view.to = viewOf(view.toName);
      applyBuild();
      await setState(lastState);
      renderer.compile(scene, camera);
      invalidate();
    },
    get layout() { return layoutId; },
    setPointer(x, y) { if (x !== pointer.x || y !== pointer.y) { pointer.x = x; pointer.y = y; invalidate(); } },
    // changes too small to see do not cost a frame
    setOrbit(yaw, pitch = 0) {
      if (Math.abs(yaw - orbit.yaw) > 2e-5 || Math.abs(pitch - orbit.pitch) > 2e-5) { orbit.yaw = yaw; orbit.pitch = pitch; invalidate(); }
    },
    /** Move the picture by a fraction of the frame (x > 0 moves the kitchen left, y > 0 moves it up). */
    setShift(x, y = 0) { if (x !== shift.x || y !== shift.y) { shift.x = x; shift.y = y; invalidate(); } },
    get quality() { return composer ? "high" : "low"; },
    /** One step lighter: fewer pixels, then no ambient occlusion (called when frames are too slow). */
    degrade() {
      if (level >= LEVELS.length) return;
      LEVELS[level++]();
      resize();
    },
    get level() { return level; },
    get levels() { return LEVELS.length; },
    render() { render(); },
    invalidate,
    resize,
    async snapshot(type = "image/jpeg", q = 0.9) {
      render();
      return await new Promise(ok => canvas.toBlob(ok, type, q));
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (ticker) ticker.remove(onTick);
      clearTimeout(shadowTimer);
      ro.disconnect();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      composer?.dispose?.();
      renderer.dispose();
    }
  };
}

/**
 * The light that fills the room (image-based lighting, reflections): a studio shaped like the kitchen, with a big
 * bright window on the right (where the real window is), the open living space behind the camera, a soft ceiling
 * and a warm floor bounce. Rendered once into an environment map.
 */
function lightStudio() {
  const env = new T.Scene();
  const mat = (c, k = 1) => { const m = new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }); m.color.multiplyScalar(k); return m; };
  const room = new T.Mesh(new T.BoxGeometry(11, 5, 14), new T.MeshBasicMaterial({ color: "#6f675e", side: T.BackSide }));
  room.position.set(0, 2.5, 3);
  env.add(room);
  const panel = (w, h, m, x, y, z, ry = 0, rx = 0) => {
    const p = new T.Mesh(new T.PlaneGeometry(w, h), m);
    p.position.set(x, y, z); p.rotation.set(rx, ry, 0); env.add(p);
  };
  panel(14, 11, mat("#c2ae95", 0.95), 0, 0.02, 3, 0, -Math.PI / 2);         // warm floor bounce
  panel(4, 2.2, mat("#fff4e4", 9), 5.45, 2.2, 2.0, -Math.PI / 2);           // the window
  panel(6, 2.5, mat("#fff8ee", 2.2), 5.45, 2.2, 6.5, -Math.PI / 2);          // more daylight further along that wall
  panel(9, 3, mat("#fbf1e2", 1.5), 0, 2.4, 9.9, Math.PI);                    // living space behind the camera
  panel(7, 9, mat("#f6efe6", 1.1), 0, 4.95, 3, 0, Math.PI / 2);              // ceiling
  return env;
}

/** A soft garden view behind the window: a painted gradient with blurred foliage (no photo needed). */
function gardenTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, "#fbf4e6"); sky.addColorStop(0.45, "#f6ead2"); sky.addColorStop(0.62, "#c9c39f"); sky.addColorStop(1, "#8e8a63");
  g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
  g.filter = "blur(10px)";
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 70; i++) {
    const x = r() * 512, y = 120 + r() * 120, rad = 20 + r() * 50;
    g.fillStyle = `rgba(${90 + r() * 60 | 0},${100 + r() * 50 | 0},${60 + r() * 30 | 0},${0.35 + r() * 0.4})`;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  g.filter = "none";
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
