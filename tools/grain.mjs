/* The grains of wheat on the chessboard: 1 on the first square, 2 on the second, 4, 8, ... 32,768 on the sixteenth.
   All 65,535 grains are dropped one by one and roll until they rest, then the scene is path traced.
   This is the picture of Big O simulator on the homepage, assets/home-big-o-chessboard.webp. Node 22 or later, no dependencies.

   node tools/grain.mjs out.png [samples] [scale]     a quick look by default: 16 samples, half size
   node tools/grain.mjs out.png 160 2                 the published picture, 2400 by 1500, in a minute or two
   cwebp -q 86 -m 6 -sharp_yuv -resize 1200 750 out.png -o assets/home-big-o-chessboard.webp */
import {Worker, isMainThread, parentPort, workerData} from "node:worker_threads";
import {cpus} from "node:os";
import {deflateSync, crc32} from "node:zlib";
import {writeFileSync} from "node:fs";

const [out = "grain.png", spp = "16", scale = "0.5"] = isMainThread ? process.argv.slice(2) : workerData.args;
const W = Math.round(1200 * scale), H = Math.round(750 * scale), RIM = .42, LOW = -.4;
const make = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* ---------- dropping the grains ---------- */
function drop() {
  const rnd = make(11), A = .057, B = .0245, cell = .0125, X0 = -3, Y0 = -3.5, NX = 1240, NY = 1080, top = new Float32Array(NX * NY), G = [];
  const on = (x, y) => x > -RIM && x < 8 + RIM && y > -RIM && y < 8 + RIM;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) top[j * NX + i] = on(X0 + i * cell, Y0 + j * cell) ? 0 : LOW;
  const at = (x, y) => { const i = Math.round((x - X0) / cell), j = Math.round((y - Y0) / cell); return i < 0 || j < 0 || i >= NX || j >= NY ? LOW : top[j * NX + i]; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());
  for (let k = 0; k < 16; k++) {
    const n = 2 ** k, cx = k % 8 + .5, cy = (k >> 3) + .5, spread = n === 1 ? 0 : Math.min(.16, .05 + .022 * k);
    for (let g = 0; g < n; g++) {
      let x = cx + gauss() * spread, y = cy + gauss() * spread, turn = rnd() * 3.1416;
      if (n <= 8) { /* the first few lie side by side */ for (let t = 0; t < 300; t++) { if (G.every(q => Math.hypot(q.x - x, q.y - y) > .125)) break; x = cx + gauss() * .15; y = cy + gauss() * .15; } }
      for (let s = 0; s < 400; s++) {
        const here = at(x, y); let bx = 0, by = 0, low = here - .032; const o = rnd() * 6.2832;
        for (let q = 0; q < 8; q++) { const a = o + q * .7854, u = x + Math.cos(a) * .06, v = y + Math.sin(a) * .06, z = at(u, v); if (z < low) { low = z; bx = u; by = v; } }
        if (!bx && !by) break; x = bx; y = by;
      }
      const c = Math.cos(turn), s = Math.sin(turn), f = A * .7, z1 = at(x + c * f, y + s * f), z2 = at(x - c * f, y - s * f), z0 = at(x, y), n1 = at(x - s * B, y + c * B), n2 = at(x + s * B, y - c * B);
      const pitch = Math.max(-.7, Math.min(.7, Math.atan2(z1 - z2, 2 * f))), z = Math.max((z0 * 2 + z1 + z2 + n1 + n2) / 6, on(x, y) ? 0 : LOW) + B * .92 + Math.abs(Math.sin(pitch)) * .004;
      G.push({x, y, z, turn, pitch, size: .9 + rnd() * .2, tone: rnd()});
      for (let v = -A; v <= A; v += cell) for (let u = -A; u <= A; u += cell) { const p = (u * c + v * s) / A, q = (-u * s + v * c) / B, d = p * p + q * q; if (d < 1) { const i = Math.round((x + u - X0) / cell), j = Math.round((y + v - Y0) / cell); if (i >= 0 && j >= 0 && i < NX && j < NY) { const h = z + p * A * Math.tan(pitch) + B * Math.sqrt(1 - d); if (h > top[j * NX + i]) top[j * NX + i] = h; } } }
    }
  }
  /* Each grain as center + the matrix that turns it into a unit sphere. */
  const D = new Float64Array(G.length * 14);
  G.forEach((g, i) => { const c = Math.cos(g.turn), s = Math.sin(g.turn), cp = Math.cos(g.pitch), sp = Math.sin(g.pitch), a = A * g.size, b = B * g.size;
    const e = [[c * cp, s * cp, sp], [-s, c, 0], [-c * sp, -s * sp, cp]], r = [a, b, b * .95]; D.set([g.x, g.y, g.z, ...e.flatMap((v, k) => v.map(q => q / r[k])), g.tone, a], i * 14); });
  return D;
}

/* ---------- a tree of boxes over the grains ---------- */
function tree(D) {
  const n = D.length / 14, id = Uint32Array.from({length: n}, (_, i) => i), box = [], info = [];
  const build = (lo, hi) => {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], me = info.length / 2; info.push(0, 0);
    for (let i = lo; i < hi; i++) { const o = id[i] * 14, r = D[o + 13]; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], D[o + k] - r); b[k + 3] = Math.max(b[k + 3], D[o + k] + r); } }
    box.push(...b);
    if (hi - lo <= 3) { info[me * 2] = lo; info[me * 2 + 1] = hi - lo; return me; }
    const e = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], k = e.indexOf(Math.max(...e)), part = id.slice(lo, hi).sort((p, q) => D[p * 14 + k] - D[q * 14 + k]); id.set(part, lo);
    const m = lo + hi >> 1; build(lo, m); info[me * 2] = build(m, hi); return me;
  };
  build(0, n); return {id, box: Float64Array.from(box), info: Int32Array.from(info)};
}

/* ---------- light ---------- */
function render({D, id, box, info, rows}) {
  const img = new Float32Array(W * 3), stack = new Int32Array(64), rnd = make(rows * 7919 + 1);
  const lin = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2), hexes = {white: "#dfd2b8", green: "#447d5b", rim: "#74452b", table: "#22375c"}, col = Object.fromEntries(Object.entries(hexes).map(([k, v]) => [k, lin(v)])), gold = [lin("#f7cf62"), lin("#d9952f")];
  const norm = v => { const l = Math.hypot(...v); return v.map(q => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const eye = [1.3, -13.4, 11.6], aim = [4.42, 3.25, -.1], f = norm(aim.map((v, i) => v - eye[i])), rt = norm(cross(f, [0, 0, 1])), up = cross(rt, f), zoom = 2.42, sun = norm([-.62, -.35, .9]);
  let hitT, hitI, nx, ny, nz;
  const cast = (ox, oy, oz, dx, dy, dz, any, max) => {
    hitT = max; hitI = -1;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 0; stack[sp++] = 0;
    while (sp) {
      const m = stack[--sp], b = m * 6;
      let a0 = (box[b] - ox) * ix, a1 = (box[b + 3] - ox) * ix, lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      a0 = (box[b + 1] - oy) * iy; a1 = (box[b + 4] - oy) * iy; lo = Math.max(lo, Math.min(a0, a1)); hi = Math.min(hi, Math.max(a0, a1));
      a0 = (box[b + 2] - oz) * iz; a1 = (box[b + 5] - oz) * iz; lo = Math.max(lo, Math.min(a0, a1)); hi = Math.min(hi, Math.max(a0, a1));
      if (hi < Math.max(lo, 0) || lo > hitT) continue;
      const k = info[m * 2 + 1];
      if (!k) { stack[sp++] = info[m * 2]; stack[sp++] = m + 1; continue; }
      for (let q = info[m * 2], e = q + k; q < e; q++) {
        const o = id[q] * 14, px = ox - D[o], py = oy - D[o + 1], pz = oz - D[o + 2];
        const ax = D[o + 3] * px + D[o + 4] * py + D[o + 5] * pz, ay = D[o + 6] * px + D[o + 7] * py + D[o + 8] * pz, az = D[o + 9] * px + D[o + 10] * py + D[o + 11] * pz;
        const bx = D[o + 3] * dx + D[o + 4] * dy + D[o + 5] * dz, by = D[o + 6] * dx + D[o + 7] * dy + D[o + 8] * dz, bz = D[o + 9] * dx + D[o + 10] * dy + D[o + 11] * dz;
        const A = bx * bx + by * by + bz * bz, B = ax * bx + ay * by + az * bz, C = ax * ax + ay * ay + az * az - 1, d = B * B - A * C;
        if (d < 0) continue;
        const t = (-B - Math.sqrt(d)) / A;
        if (t > 1e-4 && t < hitT) { hitT = t; hitI = o; if (any) return true; nx = ax + t * bx; ny = ay + t * by; nz = az + t * bz; }
      }
    }
    /* the board, a box, and the table */
    const lo = [-RIM, -RIM, LOW], hi = [8 + RIM, 8 + RIM, 0], O = [ox, oy, oz], V = [dx, dy, dz]; let a = -1e9, z = 1e9, face = 0;
    for (let k = 0; k < 3; k++) { let p = (lo[k] - O[k]) / V[k], q = (hi[k] - O[k]) / V[k]; if (p > q) [p, q] = [q, p]; if (p > a) { a = p; face = k; } z = Math.min(z, q); }
    if (a < z && a > 1e-4 && a < hitT) { hitT = a; hitI = -2 - face; if (any) return true; }
    if (dz < 0) { const t = (LOW - oz) / dz; if (t > 1e-4 && t < hitT) { hitT = t; hitI = -9; if (any) return true; } }
    return hitI !== -1;
  };
  for (let px = 0; px < W; px++) {
    let R = 0, Gn = 0, Bl = 0;
    for (let s = 0; s < spp; s++) {
      const u = ((px + rnd()) / W * 2 - 1) * .62 / zoom, v = (1 - (rows + rnd()) / H * 2) * .3875 / zoom;
      let d = norm([0, 1, 2].map(i => f[i] + rt[i] * u * 1.2 + up[i] * v * 1.2)), o = eye, w = [1, 1, 1];
      for (let bounce = 0; bounce < 4; bounce++) {
        if (!cast(...o, ...d, false, 1e6)) { const t = .5 + .5 * d[2], sky = [.72 + .2 * t, .8 + .16 * t, .95 + .1 * t]; R += w[0] * sky[0] * .72; Gn += w[1] * sky[1] * .72; Bl += w[2] * sky[2] * .72; break; }
        const t = hitT, x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t, i = hitI; let n, c;
        if (i >= 0) { n = norm([0, 1, 2].map(k => D[i + 3 + k] * nx + D[i + 6 + k] * ny + D[i + 9 + k] * nz)); const q = D[i + 12]; c = gold[0].map((g, k) => g + (gold[1][k] - g) * q); }
        else if (i === -9) { n = [0, 0, 1]; c = col.table; }
        else { n = [0, 0, 0]; const k = -2 - i; n[k] = d[k] > 0 ? -1 : 1; const inn = x > 0 && x < 8 && y > 0 && y < 8; c = k === 2 && inn ? ((Math.floor(x) + Math.floor(y)) % 2 ? col.white : col.green) : col.rim; if (k === 2 && !inn && x > -.07 && x < 8.07 && y > -.07 && y < 8.07) c = col.white; }
        w = w.map((q, k) => q * c[k]);
        const p = [x + n[0] * 1e-3, y + n[1] * 1e-3, z + n[2] * 1e-3], sd = norm(sun.map(q => q + (rnd() - .5) * .16)), cs = n[0] * sd[0] + n[1] * sd[1] + n[2] * sd[2];
        if (cs > 0 && !cast(...p, ...sd, true, 1e6)) { R += w[0] * cs * 2.05; Gn += w[1] * cs * 1.9; Bl += w[2] * cs * 1.62; }
        const a = 6.28318 * rnd(), q = 2 * rnd() - 1, e = Math.sqrt(1 - q * q); d = norm([n[0] + e * Math.cos(a) + 1e-6, n[1] + e * Math.sin(a) + 1e-6, n[2] + q + 1e-6]); o = p;
      }
    }
    img[px * 3] = R / spp; img[px * 3 + 1] = Gn / spp; img[px * 3 + 2] = Bl / spp;
  }
  return img;
}

if (isMainThread) {
  console.time("drop"); const D = drop(); console.timeEnd("drop"); console.log(D.length / 14, "grains");
  const {id, box, info} = tree(D), shared = a => { const b = new a.constructor(new SharedArrayBuffer(a.byteLength)); b.set(a); return b; }, data = {D: shared(D), id: shared(id), box: shared(box), info: shared(info)};
  const px = Buffer.alloc((W * 3 + 1) * H); let next = 0, done = 0; console.time("trace");
  const tone = v => { v *= .86; v = v * (1 + v / 6) / (1 + v * .62); return Math.max(0, Math.min(255, Math.round(255 * v ** (1 / 2.2)))); };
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
} else parentPort.on("message", row => parentPort.postMessage({row, img: render({...workerData.data, rows: row})}));
