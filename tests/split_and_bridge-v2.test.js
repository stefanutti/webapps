const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'split_and_bridge.html'), 'utf8');

/** The page keeps the map and its algorithms in a script of their own, which needs no page to run. */
function engine() {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  return new Function(`${source}; return { PlaneMap, hamilton, SHAPES, dual };`)();
}

const { PlaneMap, hamilton, SHAPES, dual } = engine();

/** A map grown from the dodecahedron, wall by wall; the same seed always gives the same map. */
function grown(seed, cells) {
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const map = PlaneMap.fromFaces(dual(SHAPES.icosa));
  while (map.F.length < cells) {
    const largest = Array.from({ length: 30 }, () => map.F[Math.floor(random() * map.F.length)])
      .reduce((a, f) => map.sides[f] > map.sides[a] ? f : a);
    const darts = map.darts(largest);
    const i = Math.floor(random() * darts.length);
    map.bridge(darts[i], 0.5, darts[(i + (darts.length >> 1)) % darts.length], 0.5);
  }
  return map;
}

/** Does this set of edges form one closed walk that meets every vertex once? */
function isCycleThroughEveryVertex(map, edges) {
  const walk = new Set(edges);
  if (walk.size !== map.V.length) return false;
  if (map.V.some((v) => map.around(v).filter((d) => walk.has(d >> 1)).length !== 2)) return false;
  let dart = [...walk][0] * 2;
  const first = map.org[dart];
  let steps = 0;
  do {
    const next = map.org[dart ^ 1];
    dart = map.around(next).find((d) => walk.has(d >> 1) && d !== (dart ^ 1));
    steps++;
  } while (map.org[dart] !== first && steps <= map.V.length);
  return steps === map.V.length;
}

test('a cycle announced by the page passes through every vertex once', () => {
  // on these maps the search used to announce a cycle that was not there, or to break off
  let found = 0;
  for (const seed of [188, 780, 1020, 2704, 3707, 5644]) {
    const map = grown(seed, 150);
    const { walk } = hamilton(map, 3000, Infinity);
    if (!walk) continue;
    found++;
    assert.ok(isCycleThroughEveryVertex(map, walk), `seed ${seed}`);
  }
  assert.ok(found >= 5, `cycles found on ${found} of 6 maps`);
});

test('a map survives the trip into its compact form and back', () => {
  const map = grown(1, 40);
  const { next, outer } = map.compact();
  const copy = PlaneMap.fromNext(next, outer);
  assert.equal(copy.F.length, map.F.length);
  assert.equal(copy.V.length, map.V.length);
  assert.deepEqual(copy.F.map((f) => copy.sides[f]).sort(), map.F.map((f) => map.sides[f]).sort());
});

test('a damaged map is refused at once', () => {
  const { next } = PlaneMap.fromFaces(dual(SHAPES.icosa)).compact();
  const spoiled = (change) => { const copy = Array.from(next); change(copy); return copy; };
  for (const [name, list] of Object.entries({
    'numbers written as text': spoiled((l) => { l[0] = String(l[0]); }),
    'a fraction': spoiled((l) => { l[1] += 0.5; }),
    'a list in place of a number': spoiled((l) => { l[2] = [l[2]]; }),
    'true in place of a number': spoiled((l) => { l[l.indexOf(1)] = true; }),
    'a number out of range': spoiled((l) => { l[3] = l.length; }),
    'the same number twice': spoiled((l) => { l[4] = l[5]; }),
    'an odd length': next.slice(1),
    'nothing at all': [],
  })) {
    assert.throws(() => PlaneMap.fromNext(list), /damaged/, name);
  }
});

test('a file with too many cells is turned away before any work', () => {
  const [source] = html.match(/function openText\(raw, name\) \{[\s\S]*?\n\}/);
  const said = [];
  const work = () => { throw new Error('the page should not have touched this file'); };
  const ROOM = Number(html.match(/ROOM = (\d+)/)[1]);
  const openText = new Function('say', 'showMap', 'importMap', 'PlaneMap', 'ROOM', `${source}; return openText;`)(
    (text) => said.push(text), work, work, { fromFaces: work }, ROOM);

  openText(JSON.stringify({ next: Array.from({ length: 6 * (ROOM + 1) - 12 }, (_, i) => i) }), 'compact');
  openText(JSON.stringify(Array.from({ length: ROOM + 1 }, (_, i) => [2 * i, 2 * i + 1])), 'many small cells');
  openText(JSON.stringify(Array.from({ length: 3 }, () => Array.from({ length: 6 * ROOM }, (_, i) => i))), 'few huge cells');
  assert.equal(said.length, 3);
  for (const text of said) assert.match(text, /This map has \d+ cells\. This page can draw up to/);
});

/** The drawing part of the page on a canvas that only takes note of what it is asked to fill. */
function painter(look = {}) {
  const drawing = html.slice(html.indexOf('const THEMES = {'), html.indexOf('function drawStage('));
  assert.ok(drawing.includes('function paint('), 'the page has a function that paints the map');
  const cells = html.match(/const edgeColor = .*/)[0];
  return new Function('PlaneMap', `
    const cutLine=(l,t)=>({p:[(l[0]+l[l.length-2])/2,(l[1]+l[l.length-1])/2]});
    const m=null, roundedDrawing=map=>map; // painter tests use intentionally synthetic, nonembedded geometry
    const ui = { theme: 'film', fill: 'four' }, look = { wall: 1, dot: 1, text: 1, dots: false, fnum: false, enum: false, vnum: false, ...${JSON.stringify(look)} };
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hexRgb = () => [200, 100, 50], paletteHex = () => '', TAIT = ['', 'red', 'yellow', 'blue'];
    class Path2D { moveTo() { this.moves = (this.moves || 0) + 1; } lineTo() {} quadraticCurveTo() {} closePath() { this.cell = true; } rect() { this.rectAdded = true; } }
    ${cells}
    ${drawing}
    return (map, options) => {
      const seen = { cells: 0, halo: false, haloClipped: false, oceanPaint: [], edges: [], strokes: [], dots: 0, labels: [], neutralFaces: [], neutralEdges: [] }, noted = {
        fill(p) { if (p && p.cell) { seen.cells++; if (this.fillStyle === '#f2f2f2') seen.neutralFaces.push(this.globalAlpha); } },
        fillRect(x,y,w,h) { seen.halo = true; if(options.ocean) seen.oceanPaint.push([x,y,w,h,this.fillStyle,this.globalAlpha]); },
        save() {}, restore() {}, clip(p, rule) { seen.haloClipped = p.cell && p.rectAdded && rule === 'evenodd'; },
        beginPath() {}, arc() { seen.dots++; }, strokeText() {}, fillText(s) { seen.labels.push(s); },
        stroke(p) { seen.edges.push(this.strokeStyle); if (p) seen.strokes.push({ color: this.strokeStyle, count: p.moves || 0 }); if (this.strokeStyle === '#e6e6e6') seen.neutralEdges.push({ count: p.moves || 0, alpha: this.globalAlpha }); },
        createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
      };
      paint(noted, map, { x: 0, y: 0, k: 90 }, { all: true, ...options });
      return { ...seen, edges: seen.edges.filter((c) => TAIT.includes(c)) };
    };
  `)(PlaneMap);
}

test('with colored edges the cells can be transparent, and show only when they are pointed out', () => {
  const map = PlaneMap.fromFaces(dual(SHAPES.icosa));
  map.V.forEach((v, i) => { map.x[v] = Math.cos(i); map.y[v] = Math.sin(i); });
  map.F.forEach((f, i) => { map.color[f] = i % 4; });
  map.line = (d) => [map.x[map.org[d]], map.y[map.org[d]], map.x[map.org[d ^ 1]], map.y[map.org[d ^ 1]]];
  const paint = painter();
  const inside = map.F.filter((f) => f !== map.outer);
  const chosen = inside.slice(0, 3);

  const colored = paint(map, { tait: true });
  assert.ok(colored.cells >= inside.length && colored.halo, 'by default the cells keep a pale color');

  const clear = paint(map, { tait: true, glass: true });
  assert.equal(clear.cells, 0);
  assert.equal(clear.halo, false, 'the outside is a cell too');
  assert.deepEqual(clear.edges, colored.edges, 'the edges are drawn as before');

  const pointed = paint(map, { tait: true, glass: true, dim: (f) => !chosen.includes(f) });
  assert.equal(pointed.cells / chosen.length, colored.cells / inside.length, 'only the chosen cells are painted');
});

test('the switch for transparent cells goes with the colored edges, and a color for the cells turns it off', () => {
  const edges = html.match(/<section class="task-card" id="colorDisplay">[\s\S]*?<\/section>/)[0];
  assert.match(edges, /id="tait"[\s\S]*<label class="between" hidden>Transparent cells<input type="checkbox" class="sw" id="glass" autocomplete="off">/);
  assert.match(html, /\$\('glass'\)\.parentElement\.hidden = !ui\.tait/);
  assert.match(html, /\$\('fillMode'\)\.addEventListener\('click',[\s\S]*?ui\.glass = false; showTait\(\)/);
});

test('color attempts are reproducible and validate every live face and edge', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { drawSeed, colorAttempt, validColors } = new Function(`${source}; return { drawSeed, colorAttempt, validColors };`)();
  const map = drawSeed();
  map.F.forEach((f, i) => map.color[f] = i);
  assert.ok(validColors(map));
  for (const bad of [-1, 4, NaN, 0.5, 1]) {
    const copy = map.clone(); copy.color[0] = bad;
    assert.equal(validColors(copy), false, String(bad));
  }
  const [a, b] = map.darts(map.F[0]);
  const r = map.bridge(a, .5, b, .5);
  const first = map.clone(), second = map.clone();
  const x = colorAttempt(first, r.face, 987), y = colorAttempt(second, r.face, 987);
  assert.ok(x.ok && y.ok);
  assert.ok(validColors(first) && validColors(second));
  assert.deepEqual(first.color, second.color);
  assert.deepEqual(x, y);
});

test('exhausted coloring records the input colors and exact failed map without mutating the diagnostic snapshot', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { drawSeed, colorAttempt, diagnosticMap, validColors, fail } = new Function(`${source}; return {
    drawSeed, colorAttempt, diagnosticMap, validColors,
    fail: () => { colorCell = (m, f) => { m.color[f] = -1; return null; }; colorAll = m => { m.F.forEach(f => m.color[f] = -1); return null; }; }
  };`)();
  const map = drawSeed(); map.F.forEach((f, i) => map.color[f] = i);
  const before = diagnosticMap(map);
  const [a, b] = map.darts(map.F[0]), r = map.bridge(a, .5, b, .5);
  const initialColors = map.color.slice();
  fail();
  const result = colorAttempt(map, r.face, 123);
  assert.equal(result.ok, false);
  assert.equal(result.seed, 123);
  assert.deepEqual(result.initialColors, initialColors);
  assert.equal(validColors(map), false);
  const failed = diagnosticMap(map);
  assert.equal(failed.color[r.face], -1);
  assert.equal(failed.fd.length, before.fd.length + 1);
  map.color[0] = 3;
  assert.equal(failed.color[0], -1, 'diagnostic stays independent of the working map');
  assert.equal(before.color[0], 0);
});

test('a failed bridge is rejected before rendering or committing the new map', () => {
  const [source] = html.match(/function build\(dA, sA, dB, sB, quiet\) \{[\s\S]*?\n\}/);
  const attempt = { ok: false, initialColors: [0, 1, 2, -1], seed: 10 };
  const failed = { edge: 5, face: 3, parent: 0, sizes: [3, 3] };
  const map = { F: [0, 1, 2], face: [0, 1, 0], sides: [2, 2, 2], bridge: () => failed, clone: () => ({}) };
  let diagnostic;
  const unexpected = () => { throw new Error('an invalid coloring was rendered or committed'); };
  const build = new Function('m', 'paintNew', 'rejectColoring', 'reload', 'commit', 'say', `
    const ROOM = 1200, SMALL = 300; let morph = null, reducing = null, reduceNote = '', growPending = false; const keep = () => {}; const acceptDrawing = () => true;
    ${source}; return build;
  `)(map, () => attempt, (m, attempts, operation) => { diagnostic = { m, attempts, operation }; }, unexpected, unexpected, unexpected);
  assert.equal(build(0, .5, 2, .5, false), null);
  assert.equal(diagnostic.m, map);
  assert.deepEqual(diagnostic.attempts, [attempt]);
  assert.deepEqual(diagnostic.operation, { kind: 'bridge', dA: 0, sA: .5, dB: 2, sB: .5, edge: 5, face: 3, parent: 0 });
});

test('Kempe counts include every loop and singleton face, and change after a swap', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { PlaneMap, prism, validColors, kempeComponentCount, twoFactor, swapCycle } = new Function(
    `${source}; return { PlaneMap, prism, validColors, kempeComponentCount, twoFactor, swapCycle };`
  )();
  const map = PlaneMap.fromFaces(prism(4));
  map.color = [0, 0, 1, 2, 1, 2]; // opposite faces have equal colors
  assert.ok(validColors(map));
  const edges = [[1, 2], [1, 3], [2, 3]];
  const faces = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  const edgeCounts = () => edges.map(p => kempeComponentCount(map, 'edges', ...p));
  const faceCounts = () => faces.map(p => kempeComponentCount(map, 'cells', ...p));
  assert.deepEqual(edgeCounts(), [2, 2, 2]);
  assert.deepEqual(faceCounts(), [1, 1, 2, 1, 2, 2]);
  swapCycle(map, twoFactor(map, 1, 2)[0]);
  assert.ok(validColors(map));
  assert.deepEqual(edgeCounts(), [2, 1, 1]);
  assert.deepEqual(faceCounts(), [1, 1, 2, 1, 1, 1]);
});

test('counts scale to a 2,000-vertex, 1,002-face map with hundreds of Kempe loops', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { PlaneMap, prism, validColors, kempeComponentCount } = new Function(
    `${source}; return { PlaneMap, prism, validColors, kempeComponentCount };`
  )();
  const map = PlaneMap.fromFaces(prism(1000));
  map.color = [0, 0, ...Array.from({length: 1000}, (_, i) => 1 + i % 2)];
  assert.equal(map.V.length, 2000);
  assert.equal(map.E.length, 3000);
  assert.equal(map.F.length, 1002);
  assert.ok(validColors(map));
  assert.deepEqual([[1, 2], [1, 3], [2, 3]].map(p => kempeComponentCount(map, 'edges', ...p)), [2, 500, 500]);
  assert.deepEqual([[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]].map(p => kempeComponentCount(map, 'cells', ...p)), [1, 1, 2, 1, 500, 500]);
});

test('Kempe exclusions hide cells and exclusive borders without changing numeric colors', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { PlaneMap, prism, validColors, edgeColor } = new Function(
    `${source}; return { PlaneMap, prism, validColors, edgeColor };`
  )();
  const map = PlaneMap.fromFaces(prism(4));
  map.color = [0, 0, 1, 2, 1, 2];
  map.V.forEach((v, i) => { map.x[v] = Math.cos(i); map.y[v] = Math.sin(i); });
  map.line = (d) => [map.x[map.org[d]], map.y[map.org[d]], map.x[map.org[d ^ 1]], map.y[map.org[d ^ 1]]];
  assert.ok(validColors(map));
  const saved = map.color.slice();
  const neutralFace = f => ![1, 2].includes(map.color[f]);
  const excludedFaces = map.F.filter(f => f !== map.outer && neutralFace(f)).length;
  const neutralEdge = e => edgeColor(map, e) === 3;
  const draw = painter();
  const cells = draw(map, { neutralFace });
  assert.ok(excludedFaces > 0);
  assert.equal(cells.neutralFaces.length, 0);
  assert.equal(cells.cells, 2 * (map.F.length - 1 - excludedFaces), 'only selected faces are filled');
  assert.equal(cells.halo, !neutralFace(map.outer));
  const outsideSelected = draw(map, { neutralFace: f => f !== map.outer });
  assert.equal(outsideSelected.cells, 0);
  assert.equal(outsideSelected.strokes[0].count, map.sides[map.outer]);
  assert.ok(outsideSelected.halo && outsideSelected.haloClipped, 'a selected ocean cannot tint excluded interiors');
  const insideSelected = draw(map, { neutralFace: f => f === map.outer });
  assert.equal(insideSelected.cells, 2 * (map.F.length - 1));
  assert.equal(insideSelected.halo, false, 'an excluded ocean has no halo');
  assert.deepEqual(draw(map, { tait: true, neutralEdge }).neutralEdges, [{ count: 4, alpha: 1 }]);
  assert.deepEqual(draw(map, { tait: true }).neutralEdges, []);
  assert.deepEqual(draw(map, {}).neutralFaces, []);
  // Focus on one bounded face. Every edge incident to it must stay visible, and all
  // other edges, Tait strokes, vertices and edge/vertex labels must be absent.
  const selected = map.F.find(f => f !== map.outer);
  const hidden = f => f !== selected;
  const border = map.E.filter(e => [map.face[2*e],map.face[2*e+1]].includes(selected));
  const vertices = new Set(border.flatMap(e => [map.org[2*e],map.org[2*e+1]]));
  assert.ok(border.length < map.E.length);
  const focused = painter({dots:true, vnum:true, enum:true})(map, {neutralFace:hidden,tait:true});
  assert.equal(focused.strokes[0].count,border.length);
  assert.equal(focused.strokes.filter(s=>['red','yellow','blue'].includes(s.color)).reduce((n,s)=>n+s.count,0),border.length);
  assert.equal(focused.dots,vertices.size);
  assert.deepEqual(focused.labels,[...border,...map.V.filter(v=>vertices.has(v))]);
  const cleared = painter({dots:true})(map, {});
  assert.equal(cleared.strokes[0].count,map.E.length);
  assert.equal(cleared.dots,map.V.length);
  assert.deepEqual(map.color, saved);
});

test('face label anchors stay inside concave and narrow cells, even when the centroid lies outside', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { labelSpot, insidePoly, polyCentroid } = new Function(
    `${source}; return { labelSpot, insidePoly, polyCentroid };`
  )();
  const u = [0,0,9,0,9,9,7,9,7,2,2,2,2,9,0,9];
  assert.equal(insidePoly(u, ...polyCentroid(u)), false);
  const thin = [0,0,10,9,10,9.12,0,.12];
  const bent = [0,0,10,0,10,.5,1,.5,1,7,.5,7,.5,1,0,1];
  for (const p of [u, thin, bent, [0,0,12,0,12,4,0,4]]) {
    const [x,y,clearance] = labelSpot(p);
    assert.ok(insidePoly(p,x,y), 'label anchor inside polygon');
    assert.ok(clearance > 0, 'clearance from the boundary');
  }
  assert.ok(labelSpot(u)[2] >= .9);
  assert.ok(labelSpot(thin)[2] > .035);
  assert.deepEqual(labelSpot([0,0,12,0,12,4,0,4]), [6,2,2]);
});

test('labels on a 1000-face map no longer switch to unverified polygon centroids', () => {
  const draw = html.slice(html.indexOf('function paint('), html.indexOf('const deep ='));
  assert.doesNotMatch(draw, /map\.F\.length\s*<\s*130/);
  assert.match(draw, /labelSpot\(labelOutline\(map, f\)\)/);
  assert.match(draw, /if \(px < 7 \* size\) continue/);
});

test('cell focus enumerates the real components, including isolated cells and the outer face', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { PlaneMap, prism, cellChains, kempeComponentCount, validColors } = new Function(
    `${source}; return { PlaneMap, prism, cellChains, kempeComponentCount, validColors };`
  )();
  const map = PlaneMap.fromFaces(prism(1000)); map.color = [0,0,...Array.from({length:1000},(_,i)=>1+i%2)];
  const saved = map.color.slice();
  assert.ok(validColors(map));
  for (const [a,b] of [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]]) {
    const components = cellChains(map,a,b), all = components.flat();
    assert.equal(components.length, kempeComponentCount(map,'cells',a,b));
    assert.deepEqual(all.slice().sort((x,y)=>x-y),map.F.filter(f=>[a,b].includes(map.color[f])));
    assert.equal(new Set(all).size,all.length);
    for (const c of components) for (const f of c) for (const g of map.neighbors(f)) if ([a,b].includes(map.color[g])) assert.ok(c.includes(g));
  }
  assert.equal(cellChains(map,1,3).length,500);
  assert.ok(cellChains(map,1,3).every(c=>c.length===1));
  assert.ok(cellChains(map,0,3).some(c=>c.includes(map.outer)));
  assert.deepEqual(map.color,saved);
});

test('Focus button is placed immediately after Clear in both mode controls', () => {
  assert.match(html, /id="clearKempe"[^>]*>Clear<\/button><button id="focusLoop"/);
  assert.match(html, /button\.textContent = edges \? 'Focus loop' : 'Focus chain'/);
});
test('Facts refresh is throttled, not starved by continuous fast growth; stop flushes the latest map', () => {
  const code = html.slice(html.indexOf('let factsTimer ='), html.indexOf('function changed()'));
  let now = 0, id = 0, runs = [], queue = new Map();
  const tick = t => { while (true) { const next = [...queue].filter(([, job]) => job.at <= t).sort((a,b) => a[1].at-b[1].at)[0]; if (!next) break; now = next[1].at; queue.delete(next[0]); next[1].run(); } now = t; };
  const make = new Function('performance', 'setTimeout', 'clearTimeout', 'record', `let growing = true, reducing = null, builder = null; const ui = {tab:'facts'}; ${code}
    function refreshFacts() { lastFactsRefresh = performance.now(); record(lastFactsRefresh); }
    return { scheduleFactsRefresh, stop(){growing = false; scheduleFactsRefresh()}, tab(t){ui.tab=t;cancelFactsRefresh();refreshFacts()} };`);
  const app = make({now:()=>now}, (run,delay)=>{const k=++id;queue.set(k,{at:now+delay,run});return k}, k=>queue.delete(k), t=>runs.push(t));
  app.tab('facts');
  for(let t=30;t<=3150;t+=30){tick(t);app.scheduleFactsRefresh();}
  assert.deepEqual(runs,[0,1000,2000,3000], 'three live updates despite frequent new walls');
  app.stop();tick(3180);assert.equal(runs.at(-1),3180);tick(5000);assert.equal(runs.length,5,'no orphaned timer after stop');
});

test('large-map rim-angle forces gently open an acute junction without altering adjacency or colors', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { PlaneMap, prism, Foam, findCrossing, validColors } = new Function(
    `${source}; return { PlaneMap, prism, Foam, findCrossing, validColors };`
  )();
  const n = 668, m = PlaneMap.fromFaces(prism(n)); m.outer = 1;
  m.color = [0,0,...Array.from({ length:n }, (_, i) => 1+i%2)];
  for (const u of m.V) {
    const inner = u < n, i = inner ? u : 2*n-1-u, a = 2*Math.PI*i/n;
    const r = inner ? 97 : 100 - (i === 0 ? 2.6 : 0);
    m.x[u] = r*Math.cos(a); m.y[u] = r*Math.sin(a);
  }
  if (m.area(m.outer)>0) for(const u of m.V) m.y[u] *= -1;
  assert.equal(m.F.length,670); assert.ok(validColors(m)); assert.equal(findCrossing(m),null);
  const foam = new Foam().load(m); foam.remesh(true);
  const topology = { org:m.org.slice(),next:m.next.slice(),face:m.face.slice(),color:m.color.slice() };
  const tip = 2*n-1, minAngle = () => {
    const a = m.around(tip).map(d=>{const p=m.line(d);return Math.atan2(p[3]-p[1],p[2]-p[0])}).sort((x,y)=>x-y);
    return Math.min(...a.map((v,i)=>(a[(i+1)%3]-v+2*Math.PI)%(2*Math.PI)));
  };
  const before=minAngle();
  assert.ok(before < Math.PI/3);
  foam.FX.fill(0); foam.FY.fill(0); foam.openRimAngles();
  assert.ok(foam.FX.some(x=>x!==0)||foam.FY.some(x=>x!==0));
  assert.ok(Math.abs(foam.FX.reduce((a,b)=>a+b,0))<1e-8);
  assert.ok(Math.abs(foam.FY.reduce((a,b)=>a+b,0))<1e-8);
  for(let i=0;i<10;i++) foam.advance(1);
  foam.push();
  assert.ok(minAngle()>before, 'acute angle opened');
  assert.equal(findCrossing(m),null); assert.ok(validColors(m));
  assert.deepEqual({ org:m.org,next:m.next,face:m.face,color:m.color },topology);
});

test('settling has a wall-clock deadline, smooth trailing decay, and preserves the visible map on freeze', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { Foam, PlaneMap, findCrossing, validColors, drawSeed, SETTLE_FULL, SETTLE_LIMIT } = new Function(
    `${source}; return { Foam, PlaneMap, findCrossing, validColors, drawSeed, SETTLE_FULL, SETTLE_LIMIT };`
  )();
  const map=drawSeed();map.color=[0,1,2];assert.ok(validColors(map));const foam=new Foam().load(map);
  const begin=1000;foam.restartSettle(begin);
  assert.equal(foam.settleScale(begin+SETTLE_FULL),1);
  assert.ok(Math.abs(foam.settleScale(begin+(SETTLE_FULL+SETTLE_LIMIT)/2)-.5)<1e-8);
  assert.equal(foam.settleScale(begin+SETTLE_LIMIT),0);
  assert.equal(foam.settleScale(begin+SETTLE_LIMIT+3000,true),1,'ongoing Grow is not cut off');
  foam.remesh(true); assert.equal(foam.settleStarted,begin,'remeshing does not restart the clock');
  foam.loosen(); const visible=JSON.stringify([map.x,map.y,map.pts,map.color,map.org,map.next]);
  // The internal target can differ from the last displayed, validated geometry.
  foam.X[0]+=.15; foam.VX.fill(1);
  assert.ok(foam.freeze());assert.equal(foam.heat,0);assert.equal(foam.sway,null);
  assert.equal(foam.motion,0);assert.ok(foam.VX.every(v=>v===0));assert.equal(foam.X[0],map.x[0]);
  assert.equal(JSON.stringify([map.x,map.y,map.pts,map.color,map.org,map.next]),visible);
  assert.equal(findCrossing(map),null);assert.ok(validColors(map));assert.equal(foam.freeze(),false);
  foam.stir();assert.equal(foam.resting,false);assert.equal(foam.motion,1);assert.equal(foam.heat,1);
});

test('settling deadline also fires without animation frames and never freezes newer growth or edits', () => {
  const code = html.slice(html.indexOf('function armSettleFinish()'), html.indexOf('function finishSettling()'));
  let now=0,id=0,stops=0,queue=new Map();
  const tick=t=>{while(true){const next=[...queue].filter(([,j])=>j.at<=t).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;queue.delete(next[0]);next[1].run();}now=t;};
  const make=new Function('performance','setTimeout','clearTimeout','record',`let settleWake=0,settleWakeStart=-Infinity,m={},growing=false,reducing=null,builder=null,morph=null,drag=null; const look={settle:true},foam={resting:false,settleStarted:0},SETTLE_LIMIT=4500;
    function finishSettling(){foam.resting=true;record();}
    ${code}
    return {armSettleFinish,newEdit(stamp){foam.resting=false;foam.settleStarted=stamp;armSettleFinish()},grow(){growing=true;armSettleFinish()},stop(stamp){growing=false;foam.settleStarted=stamp;armSettleFinish()}};`);
  const app=make({now:()=>now},(run,delay)=>{const k=++id;queue.set(k,{at:now+delay,run});return k},k=>queue.delete(k),()=>stops++);
  app.armSettleFinish();tick(4499);assert.equal(stops,0);app.newEdit(4499);tick(4500);assert.equal(stops,0,'old edit deadline cancelled');
  tick(8999);assert.equal(stops,1,'even without animation frames');
  app.newEdit(9000);app.grow();tick(20000);assert.equal(stops,1,'continuous growth has no stationary deadline');
  app.stop(20000);tick(24500);assert.equal(stops,2);
});

test('geometry rejects tangential contact, shared-ray overlaps and flipped junctions', () => {
  const [,source]=html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const {segmentConflict,badJunction,drawSeed,findCrossing,Foam}=new Function(source+';return {segmentConflict,badJunction,drawSeed,findCrossing,Foam}')();
  assert.ok(segmentConflict(0,0,2,0,1,1,1,0,0,1,2,3),'nonincident vertex on a wall');
  assert.ok(segmentConflict(0,0,2,0,0,0,1,0,0,1,0,2),'shared overlapping ray');
  assert.equal(segmentConflict(0,0,2,0,0,0,0,1,0,1,0,2),false,'legal shared endpoint');
  assert.ok(badJunction(0,0,1,0,0,1,-1,0),'reversed cyclic order');
  assert.equal(badJunction(0,0,1,0,-1,0,0,1),false);
  const m=drawSeed();assert.equal(findCrossing(m),null);
  const foam=new Foam().load(m);assert.equal(foam.tangled(),false);
  const rays=foam.junctions[0].rays, i=rays[0],j=rays[1];[foam.X[i],foam.X[j]]=[foam.X[j],foam.X[i]];[foam.Y[i],foam.Y[j]]=[foam.Y[j],foam.Y[i]];
  assert.ok(foam.tangled(),'illegal cyclic order blocked even if the vertex leaps');
});
test('a damaged drawing is repaired without changing graph or coloring, or left untouched', () => {
  const [,source]=html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const {drawSeed,findCrossing,repairDrawing,validColors}=new Function(source+';return {drawSeed,findCrossing,repairDrawing,validColors}')();
  const m=drawSeed();m.color=[0,1,2];
  // Pull the middle of one film through its neighbour. The topology has not changed.
  const e=m.E[0],p=m.pts[e];p[4]=1.25;p[5]=.02;
  assert.ok(findCrossing(m),'damaged original');
  const before=JSON.stringify(m),r=repairDrawing(m);
  assert.equal(JSON.stringify(m),before,'repair always works on an isolated candidate');
  assert.ok(r,'small drawing recovered');
  assert.equal(findCrossing(r),null);assert.ok(validColors(r));assert.deepEqual(r.next,m.next);assert.deepEqual(r.color,m.color);
});
test('renderer traces the exact checked polyline, including the end point',()=>{
  const [src]=html.match(/function trace\(p,l,move\) \{[\s\S]*?\n\}/);
  const trace=new Function(src+';return trace;')(),got=[];
  trace({moveTo:(...a)=>got.push(a),lineTo:(...a)=>got.push(a)},[0,0,1,2,3,4],true);
  assert.deepEqual(got,[[0,0],[1,2],[3,4]]);
});

test('rounded rendering is also validated and leaves the original geometry and topology untouched',()=>{
  const [,source]=html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const {drawSeed,roundedDrawing,findCrossing}=new Function(source+';return {drawSeed,roundedDrawing,findCrossing}')();
  const map=drawSeed(),before=JSON.stringify(map),r=roundedDrawing(map);
  assert.equal(findCrossing(r),null);assert.equal(JSON.stringify(map),before);assert.deepEqual(map.next,r.next);
  assert.ok(r.pts.some((p,e)=>p.length>map.pts[e].length),'rounding actually used');
});

test('four-color ocean uses its actual palette value, clipped to the exterior; excluded and glass faces stay clear', () => {
  const [, source] = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const { PlaneMap, prism, validColors } = new Function(source + '; return { PlaneMap, prism, validColors };')();

  const map = PlaneMap.fromFaces(prism(4));
  map.color = [0, 0, 1, 2, 1, 2];
  map.V.forEach((v, i) => { map.x[v] = Math.cos(i); map.y[v] = Math.sin(i); });
  map.line = (d) => [map.x[map.org[d]], map.y[map.org[d]], map.x[map.org[d ^ 1]], map.y[map.org[d ^ 1]]];
  assert.ok(validColors(map));
  const saved = map.color.slice();
  const options = { ocean: [390, 844], rgb: f => [[24,32,40],[100,120,140],[200,100,50],[30,40,50]][map.color[f]] };
  const expected = options.rgb(map.outer).join(',');
  const render = painter();
  const full = render(map, options);
  assert.deepEqual(full.oceanPaint.map(p=>p.slice(0,5)), [[0,0,390,844,`rgba(${expected},1)`]]);
  assert.ok(full.haloClipped);
  assert.equal(render(map,{...options, neutralFace:f=>f===map.outer}).oceanPaint.length,0);
  assert.equal(render(map,{...options,tait:true,glass:true}).oceanPaint.length,0);
  const outerOnly=render(map,{...options,neutralFace:f=>f!==map.outer});
  assert.equal(outerOnly.cells,0);
  assert.ok(outerOnly.haloClipped);
  assert.equal(outerOnly.oceanPaint[0][4],`rgba(${expected},1)`);
  assert.deepEqual(map.color,saved);
});

test('Kempe edge view hides all face and ocean paint even when a face is marked', () => {
  const map=PlaneMap.fromFaces(dual(SHAPES.icosa));
  map.V.forEach((v,i)=>{map.x[v]=Math.cos(i);map.y[v]=Math.sin(i);});
  map.F.forEach((f,i)=>{map.color[f]=i%4;});
  map.line=d=>[map.x[map.org[d]],map.y[map.org[d]],map.x[map.org[d^1]],map.y[map.org[d^1]]];
  const render=painter({dots:true});
  const result=render(map,{noFaceFill:true,tait:true,ocean:[390,844],dim:()=>false});
  assert.equal(result.cells,0);
  assert.equal(result.halo,false);
  assert.equal(result.oceanPaint.length,0);
  assert.ok(result.edges.length>0);
  assert.ok(result.dots>0);
});
test('Kempe overrides regular display without changing stored color preferences',()=>{
  assert.match(html,/const noFaceFill = ke \|\| \(kc && !live\)/);
  assert.match(html,/fourFaces = !!live \|\| \(!kc && !ke && ui\.fill === 'four'\)/);
  assert.match(html,/tait: ke \|\| \(!kc && ui\.tait\)/);
  assert.match(html,/radio\(\$\('fillMode'\), ui\.tool === 'kempe' \? 'none' : ui\.fill\)/);
  assert.match(html,/if \(ui\.tool === 'kempe'\) \{ ui\.tait = false; ui\.glass = false; setTool\('bridge'\); \}/);
});


test('long film repulsion finds near-contact away from every sample endpoint', () => {
  const [,source]=html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const {drawSeed,Foam,findCrossing,validColors,segDist}=new Function(source+';return {drawSeed,Foam,findCrossing,validColors,segDist}')();
  const map=drawSeed();map.y=[4,-4];map.color=[0,1,2];
  // A sparse, long central film. The right-hand film approaches it at its
  // midpoint, far from the only interior sample or either endpoint.
  map.pts[0]=[0,-3.9];map.pts[1]=[1,3,1e-6,0,1,-3];map.pts[2]=[-1,3,-1,0,-1,-3];
  assert.equal(findCrossing(map),null);assert.ok(validColors(map));
  const signature=JSON.stringify([map.next,map.org,map.face,map.color,map.x,map.y]);
  const foam=new Foam().load(map),i=foam.ei[1]+1;
  foam.contacts();
  assert.ok(foam.FX[i]>0,'the near point is repelled away from the long wall');
  assert.ok(Math.abs(foam.FX.reduce((a,b)=>a+b,0))<1e-8,'force conserved');
  assert.ok(foam.easePinches());
  assert.ok(map.pts[1][2]>.04,'visible clearance restored');
  assert.equal(findCrossing(map),null);assert.ok(validColors(map));
  assert.equal(JSON.stringify([map.next,map.org,map.face,map.color,map.x,map.y]),signature);
  assert.equal(foam.easePinches(),false,'a clear drawing stays unchanged');
});

test('near-contact repair is applied when opening and after settling, not during pan or painting',()=>{
  assert.match(html,/foam.load\(m\); foam.remesh\(true\); foam.easePinches\(\); foam.age = 150; commit/);
  assert.match(html,/if\(foam.resting\)foam.easePinches\(\);/);
});

test('local shape polishing straightens folded films and opens tight junctions without changing vertices or colors',()=>{
  const [,source]=html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  const {drawSeed,Foam,findCrossing,validColors,polyLength}=new Function(source+';return {drawSeed,Foam,findCrossing,validColors,polyLength}')();
  const map=drawSeed();map.y=[3,-3];map.color=[0,1,2];
  map.pts[0]=[0,2.4,.15,1.3,-.25,1.8,0,0,0,-1.5,0,-2.5];
  map.pts[1]=[.02,2.5,2,1.5,2,-1.5,1,-2.5];
  map.pts[2]=[-1,2,-2,1,-2,-1,-1,-2];
  assert.equal(findCrossing(map),null);assert.ok(validColors(map));
  const signature=JSON.stringify([map.next,map.org,map.face,map.color,map.x,map.y,map.pts.map(p=>p.length)]);
  const length=()=>polyLength(map.line(0));
  const angle=(a,b)=>{const u=map.line(a),v=map.line(b),x=u[2]-u[0],y=u[3]-u[1],p=v[2]-v[0],q=v[3]-v[1];return Math.atan2(Math.abs(x*q-y*p),x*p+y*q);};
  const rays=map.around(0), minAngle=()=>Math.min(angle(rays[0],rays[1]),angle(rays[0],rays[2]),angle(rays[1],rays[2]));
  const before=length(), acute=minAngle();
  const foam=new Foam().load(map);assert.ok(foam.polishShape(6));
  assert.ok(length()<before*.9,'the doubled-back film is shorter');
  assert.ok(minAngle()>acute+.2,'the pinched junction opens');
  assert.equal(findCrossing(map),null);assert.ok(validColors(map));assert.ok(map.area(map.outer)<0);
  assert.equal(JSON.stringify([map.next,map.org,map.face,map.color,map.x,map.y,map.pts.map(p=>p.length)]),signature);
});

test('settled geometry is polished in a cancellable worker, and only the unchanged step can accept it',()=>{
  assert.match(html,/const keep = \(\) => \{ cancelShapePolish\(\);/);
  assert.match(html,/function changed\(\) \{\n  cancelShapePolish\(\);/);
  assert.match(html,/shapeTimer=setTimeout\(\(\)=>\{if\(shapeWorker===worker\)cancelShapePolish\(\);\},6000\)/);
  assert.match(html,/m!==map\|\|cur!==step\|\|foam\.settleStarted!==stamp\|\|!foam\.resting\|\|!look\.settle/);
  assert.match(html,/if\(findCrossing\(map\)\|\|map\.area\(map\.outer\)>=0\)\{map\.pts=previous;return;\}/);
});
