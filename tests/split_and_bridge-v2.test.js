const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'split_and_bridge-v2.html'), 'utf8');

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
