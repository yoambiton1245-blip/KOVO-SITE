"""
Material maps for the 3D kitchen (public/assets/materials/). Made by code, no photos: free of rights.

Each map is grayscale (or RGB with channels as noted) and is tinted in the browser with two colours per
material (components/kitchen3d/materials.js), so one wood map serves every wood colour, one marble map every marble.

  wood-flat.webp     flat-cut veneer with cathedral grain (oak, walnut, teak)        value = grain darkness
  wood-rift.webp     rift-cut veneer, straight fine grain (ash, rift oak)            value = grain darkness
  marble-bold.webp   wide flowing veins (Calacatta, Nero Marquina)                    value = vein strength
  marble-soft.webp   soft feathery veins (Carrara)                                    value = vein strength
  travertine.webp    banded stone with pores                                          value = band darkness
  concrete.webp      cloudy cement / microcement                                      value = cloud darkness
  terrazzo.webp      stone chips in a binder                                          value = chip darkness
  granite.webp       fine speckle                                                     value = speckle
  subway.webp        RGB: R = tile tone, G = height (grout low), 3:1 tiles in a running bond
  zellige.webp       RGB: R = glaze tone, G = height, square handmade tiles
  brushed.webp       brushed metal lines                                              value = line darkness
  floor-oak.webp     full-colour oak plank floor (the only fixed material)

Run:  python3 tools/make_materials.py   (numpy, pillow, opencv-python-headless)
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "public/assets/materials"
OUT.mkdir(parents=True, exist_ok=True)
N = 1024
rng = np.random.default_rng(7)


def noise(scale, size=N, seed=None):
    """Smooth value noise: random grid resized with cubic interpolation, tileable by wrapping."""
    r = np.random.default_rng(seed) if seed is not None else rng
    g = max(2, int(round(1 / scale)))  # scale = feature size as a fraction of the map
    base = r.random((g, g)).astype(np.float32)
    big = np.tile(base, (3, 3))
    up = cv2.resize(big, (size * 3, size * 3), interpolation=cv2.INTER_CUBIC)
    return up[size:2 * size, size:2 * size]


def fbm(scale, octaves=5, size=N, gain=.5, seed=None):
    out = np.zeros((size, size), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        out += amp * noise(scale / (2 ** o), size, None if seed is None else seed + o)
        tot += amp
        amp *= gain
    return out / tot


def norm(a):
    a = a - a.min()
    return a / (a.max() + 1e-6)


def save(name, arr, q=82):
    if arr.ndim == 2:
        img = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "L")
    else:
        img = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGB")
    img.save(OUT / name, "WEBP", quality=q, method=6)
    print(name, (OUT / name).stat().st_size)


yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N

# ---------- wood: flat cut (cathedral) ----------
def wood_flat(seed, rings_n=17.0, arch=2.6, cathedral=True):
    """Flat-cut veneer: the leaf is a slice through the log, slightly tilted, so the growth rings show as smooth
    nested arches (a cathedral) in the middle and straight grain towards the edges. The slice depth runs as a
    triangle wave down the leaf, so the map tiles (the arches mirror, like a book-matched veneer).
    Low contrast latewood, long pores and slow streaks: quiet, like an oiled walnut or oak front.
    cathedral=False: straight grain only."""
    r = np.random.default_rng(seed)
    warp = (fbm(.35, 4, seed=seed) - .5)
    cx = .5 + (fbm(.6, 2, seed=seed + 10)[:, :1] - .5) * .12
    dx = (xx - cx) * arch
    tri = 1 - np.abs(((yy * 2) % 2) - 1)                               # 0..1..0 down the leaf (tiles)
    depth = .2 + .3 * tri if cathedral else 2.0
    radius = np.sqrt(dx ** 2 + depth ** 2) + warp * .05
    # uneven growth: ring spacing wanders (a smooth random walk along the radius), and the band strength too
    knots = np.cumsum(r.uniform(.55, 1.45, 400)); knots = knots / knots[-1] * 400
    phase = np.interp(radius * rings_n, np.arange(400), knots)
    rings = phase % 1.0
    strength = .55 + .45 * np.interp(phase, np.arange(400), r.random(400))
    late = (.5 - .5 * np.cos(2 * np.pi * rings)) ** 3                # soft, symmetric latewood band
    pores = cv2.GaussianBlur(r.random((N, N)).astype(np.float32), (0, 0), sigmaX=.5, sigmaY=16)
    streak = cv2.GaussianBlur(r.random((N, N)).astype(np.float32), (0, 0), sigmaX=5, sigmaY=80)
    tone = fbm(.45, 3, seed=seed + 30)
    v = .3 * late * strength + .24 * norm(pores) ** 2 + .22 * norm(streak) + .24 * tone
    return .12 + .76 * norm(cv2.GaussianBlur(v, (0, 0), .6))


save("wood-flat.webp", wood_flat(1, rings_n=30.0, arch=2.2))

# ---------- wood: rift cut ----------
lines = rng.random(N).astype(np.float32)
lines = np.convolve(np.tile(lines, 3), np.ones(3) / 3, mode="same")[N:2 * N]
rift = np.tile(lines[None, :], (N, 1))
wob = (fbm(.4, 3) - .5) * 14
rift = np.stack([np.roll(rift[i], int(wob[i, 0])) for i in range(N)])
rift = cv2.GaussianBlur(rift, (0, 0), sigmaX=.7, sigmaY=10)
rift = norm(rift) ** 2.2 * .75 + norm(fbm(.45, 3)) * .25
save("wood-rift.webp", norm(rift))

# ---------- marble ----------
def marble(seed, n1, n2, warp, power, secondary, cloud_amt, breakup=.35):
    """Veins follow warped diagonal bands (n1, n2 = whole bands across the map, so it tiles): a sharp core with
    a soft halo that comes and goes along the vein, thin secondary veins across them, and a cloudy ground."""
    w1 = fbm(.5, 6, seed=seed) - .5
    w2 = fbm(.15, 5, seed=seed + 5) - .5
    t = xx * n1 + yy * n2 + w1 * warp + w2 * warp * .3
    s = 1 - np.abs(np.sin(np.pi * t))
    mask = np.clip((fbm(.4, 3, seed=seed + 20) - breakup) * 2.6, 0, 1)
    main = s ** power * mask
    halo = s ** (power / 4) * mask * .3
    t2 = xx * (n2 * 2) - yy * n1 + (fbm(.3, 6, seed=seed + 40) - .5) * warp * 1.6
    s2 = 1 - np.abs(np.sin(np.pi * t2))
    sec = s2 ** (power * 2.5) * np.clip((fbm(.3, 3, seed=seed + 60) - .45) * 3, 0, 1) * secondary
    cloud = (fbm(.5, 6, seed=seed + 90) - .5) * cloud_amt
    return np.clip(np.maximum(main, halo) + sec + cloud + .06, 0, 1)


save("marble-bold.webp", marble(11, 1, 2, 1.0, 4.5, .5, .22, .28))
save("marble-soft.webp", marble(21, 2, 3, .8, 18, .8, .35, .3) * .85)

# ---------- travertine ----------
band = fbm(.25, 4)[:, :1]
trav = np.tile(cv2.resize(band, (1, N)), (1, N))
trav = norm(np.sin((yy * 18 + (fbm(.5, 4) - .5) * 1.5) * np.pi) * .5 + .5) * .55 + norm(fbm(.2, 5)) * .3
pores = (rng.random((N, N)) > .9985).astype(np.float32)
pores = cv2.dilate(pores, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 3)))
pores = cv2.GaussianBlur(pores, (0, 0), 1.2)
save("travertine.webp", np.clip(trav + pores * .9, 0, 1))

# ---------- concrete / microcement ----------
save("concrete.webp", np.clip(norm(fbm(.45, 6)) * .85 + (rng.random((N, N)) * .08), 0, 1))

# ---------- terrazzo ----------
terr = np.full((N, N), .15, np.float32)
for _ in range(1400):
    x, y = rng.integers(0, N, 2)
    r = int(rng.choice([3, 4, 6, 9, 14], p=[.35, .3, .2, .1, .05]))
    pts = (np.array([[x, y]]) + rng.normal(0, r, (6, 2))).astype(np.int32)
    hull = cv2.convexHull(pts)
    cv2.fillConvexPoly(terr, hull, float(rng.choice([.35, .6, .85, 1.0])))
terr = np.clip(terr + (fbm(.3, 3) - .5) * .1, 0, 1)
save("terrazzo.webp", cv2.GaussianBlur(terr, (0, 0), .6))

# ---------- granite ----------
gr = rng.random((N, N)).astype(np.float32)
gr = norm(cv2.GaussianBlur(gr, (0, 0), 1.1)) ** 3 * .7 + norm(fbm(.3, 4)) * .3
save("granite.webp", gr)

# ---------- tiles ----------
def tiles(w, h, grout, bond, seed, glaze):
    r = np.random.default_rng(seed)
    tone = np.zeros((N, N), np.float32)
    height = np.ones((N, N), np.float32)
    rows = int(round(N / h))
    for j in range(rows + 1):
        off = (w / 2 if (bond and j % 2) else 0)
        cols = int(round(N / w)) + 2
        for i in range(-1, cols):
            x0, y0 = int(i * w + off), int(j * h)
            x1, y1 = int(x0 + w), int(y0 + h)
            t = r.uniform(.2, .8) if glaze else r.uniform(.4, .6)
            cx0, cx1, cy0, cy1 = max(x0, 0), min(x1, N), max(y0, 0), min(y1, N)
            if cx1 <= cx0 or cy1 <= cy0:
                continue
            tone[cy0:cy1, cx0:cx1] = t
            if 0 <= y0 < N:
                height[y0:min(y0 + grout, N), cx0:cx1] = 0
            if 0 <= x0 < N:
                height[cy0:cy1, x0:min(x0 + grout, N)] = 0
    tone = np.clip(tone + (fbm(w / N * 1.2, 4, seed=seed) - .5) * (.5 if glaze else .12), 0, 1)
    edge = cv2.GaussianBlur(height, (0, 0), 3 if glaze else 1.6)            # bevel / pillowed edges
    if glaze:
        edge = np.clip(edge + (fbm(w / N * .6, 3, seed=seed + 9) - .5) * .25, 0, 1)
    tone = np.where(height < .5, .5, tone)
    return np.dstack([tone, edge, np.zeros_like(tone)])


save("subway.webp", tiles(N / 4, N / 12, 4, True, 3, False))
save("zellige.webp", tiles(N / 8, N / 8, 4, False, 5, True))

# ---------- brushed metal ----------
br = rng.random((N, N)).astype(np.float32)
br = cv2.GaussianBlur(br, (0, 0), sigmaX=40, sigmaY=.5)
save("brushed.webp", norm(br) * .8 + .1)

# ---------- floor: natural oak planks, full colour ----------
plank_w = N // 6
floor = np.zeros((N, N, 3), np.float32)
base = np.array([0xC4, 0xA5, 0x7E], np.float32) / 255
dark = np.array([0x93, 0x73, 0x50], np.float32) / 255
woods = [wood_flat(3 + k, rings_n=22.0, arch=3.4) for k in range(3)]
for p in range(6):
    x0 = p * plank_w
    seg = np.roll(woods[p % 3], rng.integers(0, N), axis=0)[:, x0:x0 + plank_w]
    tone = rng.uniform(-.05, .05)
    k = .42
    col = base[None, None] * (1 - seg[..., None] * k) + dark[None, None] * (seg[..., None] * k)
    floor[:, x0:x0 + plank_w] = np.clip(col + tone, 0, 1)
    floor[:, x0:x0 + 1] *= .62                                  # plank joints
    floor[:, x0 + 1:x0 + 2] *= .85
    cut = rng.integers(0, N)
    floor[cut:cut + 2, x0:x0 + plank_w] *= .7
save("floor-oak.webp", floor, q=80)
