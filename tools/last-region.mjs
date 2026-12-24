/* A map colored in pencil on a sheet of squared paper, all but one region, and the crumpled sheets of the earlier tries.
   This is the picture of the blog on the homepage, assets/home-blog.webp. Node 22 or later, no dependencies.
   The map is cubic. The white region is a real dead end: its five neighbors already use all four colors, and Kempe's method
   of 1879 does not free any of them, as in the map that Heawood found in 1890. The script checks it before it draws.

   node tools/last-region.mjs out.png [samples] [scale]     a quick look by default: 16 samples, half size
   node tools/last-region.mjs out.png 72 2                  the published picture, 2400 by 1500, in a minute or two
   cwebp -q 86 -m 6 -sharp_yuv -resize 1200 750 out.png -o assets/home-blog.webp */
import {Worker, isMainThread, parentPort, workerData} from "node:worker_threads";
import {cpus} from "node:os";
import {deflateSync, crc32} from "node:zlib";
import {writeFileSync} from "node:fs";

const [out = "last-region.png", spp = "16", scale = "0.5"] = isMainThread ? process.argv.slice(2) : workerData.args;
const W = Math.round(1200 * scale), H = Math.round(750 * scale), RAD = Math.PI / 180;
const make = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const norm = v => { const l = Math.hypot(...v); return v.map(q => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* ---------- the things on the table, in centimeters ---------- */
const SHEET = {x: -2.6, y: -.9, turn: 4 * RAD}, SW = 272, SH = 204, STEP = .2, NX = SW / STEP + 1, NY = SH / STEP + 1;      // the sheet, and a grid of points on it, in millimeters
const CURL = [[1, 1, 12.2, .024], [-1, -1, 13.4, .018]];                                                                     // two corners that rise: which, from where, how much
const PENCILS = [[21.4, -10, .56, 147.5, 0], [13.9, -4.4, .5, 83, 3], [17, -3.2, .5, 90, 1], [19.9, -4.8, .5, 95, 2]];       // x, y and height of the back end, direction, color
const BALLS = [[-12.2, 11.7, 2.4, 5], [22.3, 6.4, 2.3, 8], [14.2, -10.4, 2.2, 12]], SOLIDS = 7, FACES = 22;                  // x, y, radius, seed
const EYE = {up: 60 * RAD, far: 92, aim: [3.15, 2.25, 0], zoom: 2.84};                                                      // wide margins: on a phone the coast eats into the picture
const lin = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const INK = lin("#1b2935"), PAGE = lin("#f8f3e6"), RULE = lin("#a9c6df"), WOOD = lin("#e9c795"), CAP = lin("#f3ead6"), TABLE = lin("#22375c");
const PIGMENT = ["#e8786b", "#efb92f", "#6fb668", "#549fd0"].map(lin), LACQUER = ["#d64f45", "#eba91c", "#3f9a4d", "#2a78b4"].map(lin);      // rose, yellow, green, blue

/* ---------- the map ----------
   Voronoi cells inside an ellipse, in millimeters from the center of the sheet. The rest is one more region, the sea, and it is blue. */
const SEED = 251, COLORS = [1, 0, 2, 1, 0, 2, 1, 3, 2, 0, 1, 3, -1, 2, 0, 2, 0, 0, 3, 1, 2, 2, 1, 2, 0, 3];
function island(seed, s = 35, rx = 112, ry = 74) {
  const r = make(seed), pts = [], M = 190, near = p => Math.hypot(p.x / rx, p.y / ry) < 1.7, long = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  for (let j = -6; j <= 6; j++) for (let i = -7; i <= 7; i++) pts.push({x: (i + (j & 1) / 2 + (r() - .5) * .8) * s, y: (j + (r() - .5) * .8) * s * .87});
  const clip = (P, f, n) => P.flatMap((a, i) => {
    const b = P[(i + 1) % P.length], u = f(a), v = f(b), cut = n => { const t = u / (u - v); return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, n}; };
    return u <= 0 ? v > 0 ? [a, cut(n)] : [a] : v <= 0 ? [cut(a.n)] : [];
  });
  const cell = (p, i) => {
    let P = [[-M, -M], [M, -M], [M, M], [-M, M]].map(([x, y]) => ({x, y, n: -1}));
    pts.forEach((q, j) => { if (j === i || long(p, q) > 3.6 * s) return; const dx = q.x - p.x, dy = q.y - p.y, m = (q.x ** 2 + q.y ** 2 - p.x ** 2 - p.y ** 2) / 2, f = v => v.x * dx + v.y * dy - m; if (P.some(v => f(v) > 0)) P = clip(P, f, j); });
    return P;
  };
  /* short sides are opened up, so that no four regions seem to meet */
  const pull = (a, b, d) => { if (a < 0 || b < 0) return; const p = pts[a], q = pts[b], l = long(p, q) || 1, x = (q.x - p.x) / l * d, y = (q.y - p.y) / l * d; p.x += x; p.y += y; q.x -= x; q.y -= y; };
  let cells = pts.map(cell);
  for (let t = 0, short = true; short && t < 90; t++) {
    short = false;
    cells.forEach((P, i) => { if (near(pts[i])) P.forEach((v, k) => { const w = P[(k + 1) % P.length], d = .42 * s - long(v, w); if (v.n < i || d <= 0) return; short = true; const c = P[(k + P.length - 1) % P.length].n; pull(i, v.n, d * .2 + .2); pull(c, w.n, -d * .2 - .2); }); });
    cells = pts.map(cell);
  }
  const ph = [r() * 6.28, r() * 6.28, r() * 6.28], mid = P => [P.reduce((t, v) => t + v.x, 0) / P.length, P.reduce((t, v) => t + v.y, 0) / P.length];
  const inside = ([x, y]) => { const a = Math.atan2(y / ry, x / rx); return Math.hypot(x / rx, y / ry) < 1 + .16 * (Math.sin(2 * a + ph[0]) * .5 + Math.sin(3 * a + ph[1]) * .6 + Math.sin(5 * a + ph[2]) * .4); };
  const land = cells.flatMap((P, i) => inside(mid(P)) ? [i] : []), id = new Map(land.map((c, k) => [c, k])), SEA = land.length;
  /* borders: one crooked line each, shared by the two regions */
  const crooked = (a, b, r) => { const dx = b[0] - a[0], dy = b[1] - a[1]; if (Math.hypot(dx, dy) < 2.2) return [b]; const o = (r() - .5) * .36, m = [(a[0] + b[0]) / 2 - dy * o, (a[1] + b[1]) / 2 + dx * o]; return [...crooked(a, m, r), ...crooked(m, b, r)]; };
  const at = new Map(), done = new Map(), lines = [], ring = land.map(() => []), shape = land.map(() => []), adj = Array.from({length: SEA + 1}, () => new Set());
  const corner = (P, i, k) => { const a = [i, P[k].n, P[(k + P.length - 1) % P.length].n].sort((x, y) => x - y).join(); if (!at.has(a)) at.set(a, {xy: [P[k].x, P[k].y], borders: 0}); return at.get(a); };
  land.forEach((i, a) => cells[i].forEach((v, k, P) => {
    const b = id.get(v.n) ?? SEA, from = corner(P, i, k), to = corner(P, i, (k + 1) % P.length), key = Math.min(i, v.n) + "," + Math.max(i, v.n);
    let line = done.get(key)?.toReversed();
    if (!line) { line = [from.xy, ...crooked(from.xy, to.xy, make(seed ^ Math.imul(i + 7, 7919) ^ Math.imul(v.n + 7, 104729)))]; done.set(key, line); lines.push({line, coast: b === SEA}); from.borders++; to.borders++; }
    ring[a].push(b); shape[a].push(...line.slice(0, -1)); adj[a].add(b); adj[b].add(a);
  }));
  return {lines, shape, ring, adj, corners: [...at.values()]};
}

/* Kempe's method for a region with five neighbors: a swap for the color seen between the two that match, or else one swap for each of these two. */
function stuck(adj, color, ring) {
  const swap = (c, i, a, b) => { const all = new Set([i]), d = [...c]; for (const k of all) for (const j of adj[k]) if (c[j] === a || c[j] === b) all.add(j); for (const k of all) d[k] = c[k] === a ? b : a; return d; };
  const free = c => new Set(ring.map(i => c[i])).size < 4, k = [0, 1, 2, 3, 4].find(k => color[ring[k]] === color[ring[(k + 2) % 5]]), [p, q, s, t, u] = [0, 1, 2, 3, 4].map(i => ring[(k + i) % 5]), [r, x, y, z] = [p, q, t, u].map(i => color[i]);
  return ![color, swap(color, q, x, y), swap(color, q, x, z), swap(swap(color, p, r, y), s, r, z), swap(swap(color, s, r, z), p, r, y)].some(free);
}

/* What is drawn at each point of the sheet: the region, how far the nearest border is, and how far the coast. */
function drawing() {
  const {lines, shape, ring, adj, corners} = island(SEED), white = COLORS.indexOf(-1), check = (ok, what) => { if (!ok) throw Error("The map is not the one it should be: " + what); };
  check(corners.every(c => c.borders <= 3), "more than three borders at a corner");                       // two are a bend of the coast
  check(adj.every((s, i) => [...s].every(j => COLORS[i] !== COLORS[j])), "two neighbors match");
  check(ring[white].length === 5 && stuck(adj, COLORS, ring[white]), "Kempe's method colors the white region");
  const region = new Int8Array(NX * NY).fill(-1), border = new Float32Array(NX * NY).fill(99), coast = new Float32Array(NX * NY).fill(99);
  shape.forEach((P, k) => { for (let j = 0; j < NY; j++) {
    const y = j * STEP - SH / 2, xs = P.flatMap((a, i) => { const b = P[(i + 1) % P.length]; return a[1] <= y !== b[1] <= y ? [a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])] : []; }).sort((p, q) => p - q);
    for (let i = 0; i < xs.length; i += 2) for (let x = Math.ceil((xs[i] + SW / 2) / STEP); x <= (xs[i + 1] + SW / 2) / STEP; x++) region[j * NX + x] = k;
  } });
  const stamp = (F, a, b, far) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], span = (k, size, n) => [Math.max(0, Math.floor((Math.min(a[k], b[k]) - far + size / 2) / STEP)), Math.min(n - 1, (Math.max(a[k], b[k]) + far + size / 2) / STEP)], [x0, x1] = span(0, SW, NX), [y0, y1] = span(1, SH, NY);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const x = i * STEP - SW / 2 - a[0], y = j * STEP - SH / 2 - a[1], t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy))); F[j * NX + i] = Math.min(F[j * NX + i], Math.hypot(x - dx * t, y - dy * t)); }
  };
  for (const l of lines) for (let i = 1; i < l.line.length; i++) { stamp(border, l.line[i - 1], l.line[i], 7); if (l.coast) stamp(coast, l.line[i - 1], l.line[i], 17); }
  return {region, border, coast};
}

/* ---------- the shapes, as triangles ---------- */
const rise = (x, y) => CURL.reduce((z, [a, b, from, k]) => { const d = Math.max(0, (a * x + b * y) * Math.SQRT1_2 - from); return z + k * d * d * (1 + .42 * d); }, .06 + .05 * Math.sin(x * .31 + 1) * Math.sin(y * .27 + .4));
function shapes() {
  const T = [], who = [], fold = [], faces = [], heights = [], add = (a, b, c, thing, face) => { T.push(...a, ...b.map((v, k) => v - a[k]), ...c.map((v, k) => v - a[k])); who.push(thing); fold.push(face); };
  const nx = 130, ny = 92, c = Math.cos(SHEET.turn), s = Math.sin(SHEET.turn), at = (i, j) => { const x = (i / nx - .5) * SW / 10, y = (j / ny - .5) * SH / 10; return [SHEET.x + x * c - y * s, SHEET.y + x * s + y * c, rise(x, y)]; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { add(at(i, j), at(i + 1, j), at(i + 1, j + 1), 0, 0); add(at(i, j), at(i + 1, j + 1), at(i, j + 1), 0, 0); }
  /* A crumpled sheet is a few solids with flat faces, one inside the other: ridges where two faces meet, valleys where two solids do. Finer creases go on top. */
  BALLS.forEach(([bx, by, R, seed], k) => {
    const r = make(seed), way = () => { const z = 2 * r() - 1, a = 6.2832 * r(), q = Math.sqrt(1 - z * z); return [q * Math.cos(a), q * Math.sin(a), z]; };
    for (let i = 0; i < SOLIDS * FACES; i++) {
      const n = way(), t = 6.2832 * r(), l = Math.hypot(n[0], n[1]) || 1, a = [-n[1] / l, n[0] / l, 0], b = cross(n, a), cs = Math.cos(t), sn = Math.sin(t);
      faces.push(...a.map((v, i) => v * cs + b[i] * sn), ...a.map((v, i) => b[i] * cs - v * sn), (r() - .5) * 190, (r() - .5) * 120, r() < .5 ? 1 : 0, ...n, .6 + .4 * r());      // every face shows its own part of the sheet, front or back
    }
    const creases = Array.from({length: 10}, (_, i) => { const f = 2.2 + 4.8 * i / 9; return [...way().map(v => v * f), r() * 2, .07 / f]; });
    const push = p => { const [far, face] = crease(faces, k, ...p), l = R * creases.reduce((h, [x, y, z, ph, a]) => { const t = p[0] * x + p[1] * y + p[2] * z + ph; return h + a * (Math.abs(((t % 2) + 2) % 2 - 1) - .5); }, far); return {p: p.map(v => v * l), face}; };
    const n = 100, pts = []; let low = 0;      // an octahedron, split and blown up
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) { const g = (i, j) => norm([sx * (n - i - j), sy * i, sz * j]); for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { pts.push([g(i, j), g(i + 1, j), g(i, j + 1)]); if (j < n - i - 1) pts.push([g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)]); } }
    const out = pts.map(t => [...t.map(p => push(p).p), push(norm([0, 1, 2].map(q => t[0][q] + t[1][q] + t[2][q]))).face]);
    for (const [a, b, c] of out) low = Math.min(low, a[2], b[2], c[2]);
    heights.push(-low * .965); for (const [a, b, c, face] of out) add(...[a, b, c].map(p => [p[0] + bx, p[1] + by, p[2] + heights[k]]), k + 1, face);
  });
  return {T: Float64Array.from(T), who: Uint8Array.from(who), fold: Uint16Array.from(fold), faces: Float64Array.from(faces), heights: Float64Array.from(heights)};
}
/* How far a crumpled sheet goes in a direction, and with which face. A face is 13 numbers: two axes, a place on the sheet, front or back, the plane. */
function crease(faces, k, x, y, z) {
  let far = 0, face = 0;
  for (let s = 0; s < SOLIDS; s++) { let l = 1.16, me = 0; for (let q = 0; q < FACES; q++) { const id = (k * SOLIDS + s) * FACES + q, o = id * 13, d = x * faces[o + 9] + y * faces[o + 10] + z * faces[o + 11]; if (d > .05 && faces[o + 12] / d < l) { l = faces[o + 12] / d; me = id; } } if (l > far) { far = l; face = me; } }
  return [far, face];
}
/* A tree of boxes over the triangles. */
function tree(T) {
  const n = T.length / 9, id = Uint32Array.from({length: n}, (_, i) => i), box = [], info = [], mid = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = T[i * 9 + k], b = a + T[i * 9 + 3 + k], c = a + T[i * 9 + 6 + k]; lo[i * 3 + k] = Math.min(a, b, c) - 1e-5; hi[i * 3 + k] = Math.max(a, b, c) + 1e-5; mid[i * 3 + k] = (a + b + c) / 3; }
  const build = (from, to) => {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], me = info.length / 2; info.push(0, 0);
    for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], lo[id[i] * 3 + k]); b[k + 3] = Math.max(b[k + 3], hi[id[i] * 3 + k]); }
    box.push(...b);
    if (to - from <= 4) { info[me * 2] = from; info[me * 2 + 1] = to - from; return me; }
    const e = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], k = e.indexOf(Math.max(...e)), m = from + to >> 1; id.set(id.slice(from, to).sort((p, q) => mid[p * 3 + k] - mid[q * 3 + k]), from);
    build(from, m); info[me * 2] = build(m, to); return me;
  };
  build(0, n); return {id, box: Float64Array.from(box), info: Int32Array.from(info)};
}

/* ---------- light ---------- */
function render({T, who, fold, faces, heights, id, box, info, region, border, coast, row}) {
  const img = new Float32Array(W * 3), rnd = make(row * 7919 + 1), stack = new Int32Array(96), cs = Math.cos(SHEET.turn), sn = Math.sin(SHEET.turn);
  const back = [0, -Math.cos(EYE.up), Math.sin(EYE.up)], eye = EYE.aim.map((v, i) => v + back[i] * EYE.far), f = back.map(v => -v), rt = norm(cross(f, [0, 0, 1])), up = cross(rt, f), sun = norm([-.6, -.3, .86]);

  /* the color of the paper at a point, in millimeters: squares, pencil strokes, ink */
  const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const read = (F, u, v) => { const x = (u + SW / 2) / STEP, y = (v + SH / 2) / STEP, i = Math.max(0, Math.min(NX - 2, x | 0)), j = Math.max(0, Math.min(NY - 2, y | 0)), p = x - i, q = y - j, o = j * NX + i; return (F[o] * (1 - p) + F[o + 1] * p) * (1 - q) + (F[o + NX] * (1 - p) + F[o + NX + 1] * p) * q; };
  const strokes = (u, v, k) => { const a = .92 + ((k * .618) % 1 - .5) * .42, s = u * Math.cos(a) + v * Math.sin(a), t = v * Math.cos(a) - u * Math.sin(a) + noise(s * .05 + k * 17, 3.5) * 5; return noise(s * .045 + k * 31, t * .52) * .62 + noise(s * .09 + k * 7, t * 1.15 + 50) * .38; };
  const c = [0, 0, 0], tint = (w, by) => { for (let k = 0; k < 3; k++) c[k] *= 1 + (by[k] - 1) * Math.max(0, Math.min(1, w)); };
  function page(u, v, front) {
    const fiber = .965 + .05 * noise(u * .9 + 300, v * .9); for (let k = 0; k < 3; k++) c[k] = PAGE[k] * fiber;
    tint(.75 * step(.26, .12, Math.min(Math.abs((u + 1000) % 5 - 2.5), Math.abs((v + 1000) % 5 - 2.5))), RULE);
    if (!front || Math.abs(u) > SW / 2 || Math.abs(v) > SH / 2) return;
    const r = region[Math.round((v + SH / 2) / STEP) * NX + Math.round((u + SW / 2) / STEP)], d = read(border, u, v), w = read(coast, u, v), tooth = noise(u * 2.1, v * 2.1) * .6 + noise(u * 4.3 + 40, v * 4.3) * .4;
    if (r < 0) tint(1.15 * (.65 + .5 * tooth) * Math.max(...[[2.9, .95], [6.6, .72], [11.4, .48]].map(([at, a]) => a * step(.62, .28, Math.abs(w - at + (noise(u * .16, v * .16) - .5) * 1.1)))), PIGMENT[3]);      // three lines of water along the coast
    else if (COLORS[r] >= 0) tint(.7 + (strokes(u, v, r) - .5) * .85 + (tooth - .5) * .5 + .42 * step(5.2, 1.6, d), PIGMENT[COLORS[r]]);
    const pen = (r < 0 || w < 1.4 ? .82 : .6) * (.86 + .3 * noise(u * .22, v * .22)), ink = step(pen + .14, pen - .14, d); for (let k = 0; k < 3; k++) c[k] += (INK[k] - c[k]) * ink;
  }

  /* What a ray hits: 0 the sheet, 1 to 3 the crumpled ones, 20 and more the pencils, 30 the table. On a pencil also the place along it, negative where it is sharpened, and the distance from its axis. */
  const LONG = 17.5, SLOPE = Math.tan(11.2 * RAD) ** 2, FLATS = [[0, 1], [Math.sqrt(.75), .5], [Math.sqrt(.75), -.5]];
  let hitT, hitI, hitF, nx, ny, nz, along, axis, t0, t1, side;
  const slab = (s, d, l, h, n) => { let p = (l - s) / d, q = (h - s) / d; if (p > q) [p, q] = [q, p]; if (p > t0) { t0 = p; side = d > 0 ? -n : n; } if (q < t1) t1 = q; };
  function cast(ox, oy, oz, dx, dy, dz, any) {
    hitT = 1e6; hitI = -1;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 0; stack[sp++] = 0;
    while (sp) {
      const m = stack[--sp], b = m * 6;
      let p = (box[b] - ox) * ix, q = (box[b + 3] - ox) * ix, near = p < q ? p : q, far = p < q ? q : p;
      p = (box[b + 1] - oy) * iy; q = (box[b + 4] - oy) * iy; near = Math.max(near, p < q ? p : q); far = Math.min(far, p < q ? q : p);
      p = (box[b + 2] - oz) * iz; q = (box[b + 5] - oz) * iz; near = Math.max(near, p < q ? p : q); far = Math.min(far, p < q ? q : p);
      if (far < near || far < 0 || near > hitT) continue;
      const k = info[m * 2 + 1];
      if (!k) { stack[sp++] = info[m * 2]; stack[sp++] = m + 1; continue; }
      for (let g = info[m * 2], e = g + k; g < e; g++) {
        const o = id[g] * 9, ax = T[o + 3], ay = T[o + 4], az = T[o + 5], bx = T[o + 6], by = T[o + 7], bz = T[o + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz;
        if (det > -1e-12 && det < 1e-12) continue;
        const tx = ox - T[o], ty = oy - T[o + 1], tz = oz - T[o + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
        const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) / det;
        if (t > 1e-4 && t < hitT) { hitT = t; hitI = who[id[g]]; if (any) return true; hitF = fold[id[g]]; nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx; }
      }
    }
    for (let i = 0; i < PENCILS.length; i++) {
      /* six flat sides cut by a cone, in the pencil's own frame: along it, across it, up */
      const [x, y, z, turn] = PENCILS[i], p0 = Math.cos(turn * RAD), p1 = Math.sin(turn * RAD), a0 = (ox - x) * p0 + (oy - y) * p1, a1 = dx * p0 + dy * p1, b0 = (oy - y) * p0 - (ox - x) * p1, b1 = dy * p0 - dx * p1, c0 = oz - z;
      t0 = -1e9; t1 = 1e9; side = 0; let cone = false; slab(a0, a1, 0, LONG - .16, 1); for (let k = 0; k < 3; k++) slab(b0 * FLATS[k][0] + c0 * FLATS[k][1], b1 * FLATS[k][0] + dz * FLATS[k][1], -.5, .5, k + 2);
      if (t1 <= t0) continue;
      const h0 = LONG - a0, qa = b1 * b1 + dz * dz - SLOPE * a1 * a1, qb = b0 * b1 + c0 * dz + SLOPE * h0 * a1, qc = b0 * b0 + c0 * c0 - SLOPE * h0 * h0, D = qb * qb - qa * qc;
      if (D < 0) { if (qa > 0) continue; }
      else {
        const e = Math.sqrt(D), r0 = Math.min((-qb - e) / qa, (-qb + e) / qa), r1 = Math.max((-qb - e) / qa, (-qb + e) / qa);
        if (qa > 0) { if (r0 > t0) { t0 = r0; cone = true; } t1 = Math.min(t1, r1); }                     // inside the cone between the two
        else if ((b0 + b1 * t0) ** 2 + (c0 + dz * t0) ** 2 > SLOPE * (h0 - a1 * t0) ** 2 + 1e-9) { t0 = r1 > t0 && r1 < t1 ? r1 : r0 > t0 && r0 < t1 ? r0 : 1e9; cone = true; }      // almost along the pencil: inside before the first and after the second
      }
      if (t1 <= t0 || t0 < 1e-4 || t0 >= hitT) continue;
      hitT = t0; hitI = 20 + i; if (any) return true;
      const a = a0 + a1 * t0, b = b0 + b1 * t0, h = c0 + dz * t0, k = Math.abs(side), s = Math.sign(side), na = cone ? SLOPE * (LONG - a) : k === 1 ? s : 0, nb = cone ? b : k > 1 ? FLATS[k - 2][0] * s : 0;
      along = cone ? -a : a; axis = Math.hypot(b, h); nx = p0 * na - p1 * nb; ny = p1 * na + p0 * nb; nz = cone ? h : k > 1 ? FLATS[k - 2][1] * s : 0;
    }
    if (dz < 0 && -oz / dz > 1e-4 && -oz / dz < hitT) { hitT = -oz / dz; hitI = 30; nx = ny = 0; nz = 1; }
    return hitI >= 0;
  }

  for (let px = 0; px < W; px++) {
    let R = 0, G = 0, B = 0;
    for (let s = 0; s < spp; s++) {
      const u = ((px + rnd()) / W * 2 - 1) * .8 / EYE.zoom, v = (1 - (row + rnd()) / H * 2) * .5 / EYE.zoom;
      let [dx, dy, dz] = norm([0, 1, 2].map(i => f[i] + rt[i] * u + up[i] * v)), [ox, oy, oz] = eye, w0 = 1, w1 = 1, w2 = 1;
      for (let bounce = 0; bounce < 5; bounce++) {
        if (!cast(ox, oy, oz, dx, dy, dz, false)) { const t = .5 + .5 * dz; R += w0 * (.72 + .2 * t) * .72; G += w1 * (.8 + .16 * t) * .72; B += w2 * (.95 + .1 * t) * .72; break; }
        const i = hitI, x = ox + dx * hitT, y = oy + dy * hitT, z = oz + dz * hitT; let gx = nx, gy = ny, gz = nz, shine = 0, col = c;
        if (i === 0) { const p = x - SHEET.x, q = y - SHEET.y, a = p * cs + q * sn, b = q * cs - p * sn, zx = (rise(a + .02, b) - rise(a - .02, b)) / .04, zy = (rise(a, b + .02) - rise(a, b - .02)) / .04; gx = zy * sn - zx * cs; gy = -zx * sn - zy * cs; gz = 1; page(a * 10, b * 10, true); }
        else if (i < 20) { const a = x - BALLS[i - 1][0], b = y - BALLS[i - 1][1], h = z - heights[i - 1], l = Math.hypot(a, b, h), face = crease(faces, i - 1, a / l, b / l, h / l)[1], o = face * 13; if (face !== hitF) { gx = faces[o + 9]; gy = faces[o + 10]; gz = faces[o + 11]; }      // on an edge the triangle may belong to the other face
          page((a * faces[o] + b * faces[o + 1] + h * faces[o + 2]) * 10 + faces[o + 6], (a * faces[o + 3] + b * faces[o + 4] + h * faces[o + 5]) * 10 + faces[o + 7], faces[o + 8]); }
        else if (i < 30) { const k = PENCILS[i - 20][4]; if (along < 0) col = axis < .19 ? PIGMENT[k].map(v => v * .8) : WOOD; else { col = along < .05 ? WOOD : along < 1.1 ? CAP : LACQUER[k]; shine = .045; } }
        else col = TABLE;
        let l = Math.hypot(gx, gy, gz), face = (gx * dx + gy * dy + gz * dz) / l; if (face > 0) { l = -l; face = -face; } gx /= l; gy /= l; gz /= l;
        ox = x + gx * 1e-3; oy = y + gy * 1e-3; oz = z + gz * 1e-3;
        const sx = sun[0] + (rnd() - .5) * .12, sy = sun[1] + (rnd() - .5) * .12, sz = sun[2] + (rnd() - .5) * .12, sl = Math.hypot(sx, sy, sz), lit = () => !cast(ox, oy, oz, sx / sl, sy / sl, sz / sl, true);
        if (shine && rnd() < shine + (1 - shine) * (1 + face) ** 5) {      // the lacquer shines a little
          dx -= gx * 2 * face + (rnd() - .5) * .1; dy -= gy * 2 * face + (rnd() - .5) * .1; dz -= gz * 2 * face + (rnd() - .5) * .1; l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
          const k = 9 * step(.97, .992, dx * sun[0] + dy * sun[1] + dz * sun[2]); if (k && lit()) { R += w0 * k; G += w1 * k; B += w2 * k; }
          continue;
        }
        w0 *= col[0]; w1 *= col[1]; w2 *= col[2];
        const k = (gx * sx + gy * sy + gz * sz) / sl; if (k > 0 && lit()) { R += w0 * k * 2.05; G += w1 * k * 1.9; B += w2 * k * 1.62; }
        const a = 6.28318 * rnd(), q = 2 * rnd() - 1, e = Math.sqrt(1 - q * q); dx = gx + e * Math.cos(a) + 1e-6; dy = gy + e * Math.sin(a) + 1e-6; dz = gz + q + 1e-6; l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      }
    }
    img[px * 3] = R / spp; img[px * 3 + 1] = G / spp; img[px * 3 + 2] = B / spp;
  }
  return img;
}

if (isMainThread) {
  const {T, ...rest} = shapes(), share = a => { const b = new a.constructor(new SharedArrayBuffer(a.byteLength)); b.set(a); return b; }, data = Object.fromEntries(Object.entries({T, ...rest, ...tree(T), ...drawing()}).map(([k, a]) => [k, share(a)]));
  const px = Buffer.alloc((W * 3 + 1) * H); let next = 0, done = 0; console.log(T.length / 9, "triangles"); console.time("trace");
  const tone = v => { v *= .74; v = v * (1 + v / 6) / (1 + v * .62); return Math.max(0, Math.min(255, Math.round(255 * v ** (1 / 2.2)))); };
  for (let k = 0; k < Math.max(1, cpus().length - 2); k++) {
    const w = new Worker(new URL(import.meta.url), {workerData: {data, args: [out, spp, scale]}});
    const feed = () => next < H ? w.postMessage(next++) : w.terminate(); feed();
    w.on("message", ({row, img}) => {
      for (let i = 0; i < W * 3; i++) px[row * (W * 3 + 1) + 1 + i] = tone(img[i]);
      if (++done === H) { console.timeEnd("trace"); const chunk = (t, b) => { const l = Buffer.alloc(4), e = Buffer.alloc(4), q = Buffer.concat([Buffer.from(t), b]); l.writeUInt32BE(b.length); e.writeUInt32BE(crc32(q)); return Buffer.concat([l, q, e]); }, h = Buffer.alloc(13); h.writeUInt32BE(W); h.writeUInt32BE(H, 4); h.set([8, 2, 0, 0, 0], 8);
        writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", h), chunk("IDAT", deflateSync(px)), chunk("IEND", Buffer.alloc(0))])); }
      feed();
    });
  }
} else parentPort.on("message", row => parentPort.postMessage({row, img: render({...workerData.data, row})}));
