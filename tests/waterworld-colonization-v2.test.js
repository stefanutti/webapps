const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'waterworld-colonization-v2.html'), 'utf8');
const SEVEN = ['555', '556', '557', '558', '559', '566', '567'];

function cut(from, to) {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end >= 0, `the page has a part from "${from}" to "${to}"`);
  return html.slice(start, end);
}

/**
 * The construction of the page with the section that counts the triples, on a page made of nothing.
 * The same seed always grows the same island.
 */
function island(seed) {
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const page = { triples: { append() {} }, paneColour: { hidden: false }, largeOcean: {} };
  const body = { solo: false, classList: { contains: (name) => body[name] } };
  const make = (tag, attributes) => ({
    ...attributes,
    lastChild: { textContent: '0' },
    setAttribute(name, value) { this[name] = String(value); },
  });

  return new Function('$', 'say', 'make', 'document', 'Math', `
    ${cut('/* ---------- constants of the construction', '/* ============================================================\n   GEOMETRY FOR THE GPU')}
    ${cut('let corners=[]', 'function drawOverlay')}
    ${cut('const fmt=', '\n')}
    ${cut('const tripleBtns=', '/* ---------- palettes')}
    reset();
    return {
      grow(regions) { while (faces.length < regions && stepForward()); },
      close() { closing = true; while (!closeDone && stepForward()); },
      sides: () => [...faces.map((f) => f.n), coast.length],
      junctions: cornerList, marked: cornerOn, buttons: tripleBtns, count: syncTriples,
      shown: () => Object.fromEntries([...tripleBtns].map(([t, b]) => [t, +b.lastChild.textContent.replace(/,/g, '')])),
      page: $, body: document.body,
    };
  `)((id) => page[id], () => {}, make, { body }, Object.create(Math, { random: { value: random } }));
}

/** How many junctions of each triple the marks are drawn from. */
function counted(map) {
  return Object.fromEntries(SEVEN.map((t) => [t, map.junctions().filter((j) => j.signature === t).length]));
}

test('the unavoidable sets have their own section below the Kempe chains, and have left the log', () => {
  const pane = cut('<div class="pane" id="paneColour"', '<div id="bench">');
  assert.match(pane, /<section id="legendBox"><\/section>\s*<section>\s*<h2>Unavoidable sets<\/h2>\s*<div class="triples" id="triples"/);
  assert.match(cut("if(scheme==='four'){\n    box.append", "}else if(scheme==='degree')"), /'Kempe chains'\)\);[\s\S]*syncFourBox\(\);\s*$/);
  assert.doesNotMatch(cut('<section id="log"', '</section>'), /triple|junctions where/i);
});

test('the seven triples are all those that can be unavoidable', () => {
  // 1/a + 1/b + 1/c > 1/2, in whole numbers
  const possible = [];
  for (let a = 5; a <= 12; a++) {
    for (let b = a; b <= 40; b++) {
      for (let c = b; c <= 400; c++) if (2 * (a * b + b * c + c * a) > a * b * c) possible.push(`${a}${b}${c}`);
    }
  }
  assert.deepEqual(possible, SEVEN);
  assert.deepEqual([...island(1).buttons.keys()], SEVEN);
});

test('a map with no region under five sides has at least one of them', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const map = island(seed);
    map.grow(40 * seed);
    map.close();
    map.count();

    const sides = map.sides();
    assert.ok(Math.min(...sides) >= 5, `seed ${seed}: the closed map has no small region`);
    assert.equal(map.junctions().length, 2 * sides.length - 4, `seed ${seed}: three regions at every junction`);
    const sum = map.junctions().reduce((s, { degrees: [a, b, c] }) => s + 1 / a + 1 / b + 1 / c - 1 / 2, 0);
    assert.ok(Math.abs(sum - 2) < 1e-9, `seed ${seed}: the sum over the junctions is ${sum}`);
    assert.ok(Object.values(map.shown()).some((n) => n > 0), `seed ${seed}: one of the seven is there`);
  }
});

test('each button tells how many junctions it marks, also after a change made out of sight', () => {
  const map = island(7);
  map.grow(300);
  map.count();
  const before = map.shown();
  assert.deepEqual(before, counted(map));

  for (const [hide, show] of [
    [() => { map.page('paneColour').hidden = true; }, () => { map.page('paneColour').hidden = false; }],
    [() => { map.body.solo = true; }, () => { map.body.solo = false; }],
  ]) {
    const old = map.shown();
    hide();
    map.grow(map.sides().length + 100);
    map.count();
    assert.deepEqual(map.shown(), old, 'nothing is counted while the section cannot be seen');
    show();
    map.count();
    assert.deepEqual(map.shown(), counted(map));
    assert.notDeepEqual(map.shown(), old);
  }
  const n = map.shown()[556];
  assert.equal(map.buttons.get('556')['aria-label'], `5, 5 and 6 sides: ${n} junctions`);
});

test('triples are marked and unmarked one by one', () => {
  const map = island(3);
  const press = (triple) => map.buttons.get(triple).onclick();
  press('555');
  press('567');
  assert.deepEqual([...map.marked], ['555', '567']);
  assert.equal(map.buttons.get('555')['aria-pressed'], 'true');
  press('555');
  assert.deepEqual([...map.marked], ['567']);
  assert.equal(map.buttons.get('555')['aria-pressed'], 'false');
});
