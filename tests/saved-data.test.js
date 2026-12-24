const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (page) => fs.readFileSync(path.join(__dirname, '..', page), 'utf8');

/** The code of a page from one text up to another, which is left out. */
function cut(html, from, to) {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `the page should hold "${from}" and then "${to}"`);
  return html.slice(start, end);
}

/* ---------- Physiotherapy: what the page accepts from its storage, where a copy written by others can end up ---------- */

const physio = read('fisioterapia-v2.html');

function loadPhysio(stored, figure = null) {
  const code = cut(physio, 'const clamp = ', '\n') + '\n' + cut(physio, 'const DEF = {', 'function save()');
  const localStorage = { getItem: (key) => (key === 'fisio2' ? stored : figure) };
  return new Function('localStorage', `${code}\nreturn S;`)(localStorage);
}

const defaults = loadPhysio(null);

const honestCopy = () => ({
  ...structuredClone(defaults),
  fig: 'uomo',
  theme: 'dark',
  dose: { ponte: { sets: 4, reps: 12, kg: 2.5 } },
  note: { ponte: 'Elastico <verde>, 2 kg & "piano"' },
  mine: [{ id: 1700000000001, name: 'Mattina', ids: ['ponte', 'squadra'] }],
  ex: [{
    id: 'p1700000000000', name: 'Prova mia', area: 'ginocchio', day: '1', how: 'Così', cues: ['Piano'], pos: 'seduto', kit: ['elastico'],
    sets: 3, std: 1, ph: ['Vai', 'Torna'], reps: 10, side: 'alterna', dose: ['3 × 10 per lato'],
  }],
  log: [
    { ts: 1766400000000, dur: 22, name: 'Tutti', pre: 4, post: 2, eff: 'giusta', txt: 'Bene', hurt: ['squadra'], done: [{ id: 'ponte', n: 3, of: 3 }] },
    { ts: 1766500000000, dur: 9, name: 'Mattina', pre: null, post: null, eff: '', txt: '', hurt: [], done: [{ id: 'ponte', n: 1, of: 3 }] },
  ],
  pick: 'm1700000000001',
  skip: ['squadra'],
  run: { steps: [{ k: 'work', e: 'ponte', n: 1 }], ids: ['ponte'], name: 'Mattina', i: 0, pre: 3, t0: 1766500000000, act: 50, done: {}, hurt: [], el: 0 },
  set: { ...defaults.set, mode: 'mio', rest: 45, goal: 3, voice: false },
});

test('physiotherapy starts from the default data when nothing is stored', () => {
  assert.equal(defaults.fig, 'donna');
  assert.deepEqual(defaults.log, []);
  assert.deepEqual(loadPhysio('not JSON'), defaults);
  assert.deepEqual(loadPhysio('null'), defaults);
});

test('physiotherapy reads an honest copy back without changing anything', () => {
  assert.deepEqual(loadPhysio(JSON.stringify(honestCopy())), honestCopy());
  assert.equal(loadPhysio(JSON.stringify(honestCopy()), 'donna').fig, 'donna', 'the figure chosen in the older version wins');
});

test('physiotherapy lets no markup through where the page writes values as they are', () => {
  const markup = '"><img src=x onerror=alert(1)>';
  const copy = honestCopy();
  copy.mine[0].id = markup;
  copy.ex[0].id = markup;
  for (const key of ['sets', 'reps', 'kg', 'hold']) copy.ex[0][key] = markup;
  for (const key of ['dur', 'pre', 'post', 'eff']) copy.log[0][key] = markup;
  Object.assign(copy.log[0].done[0], { id: markup, n: markup, of: [markup] });
  for (const key of ['up', 'stay', 'down', 'rest', 'prep', 'goal']) copy.set[key] = markup;
  copy.dose.ponte = { sets: markup, reps: [markup], kg: { [markup]: 1 } };

  assert.ok(!JSON.stringify(loadPhysio(JSON.stringify(copy))).includes('<img'));
});

test('physiotherapy survives a damaged copy and keeps the good sessions', () => {
  const { log } = honestCopy();
  const damaged = {
    fig: 'zebra', theme: 7, dose: null, note: 'x', mine: [null, {}, { id: 1, name: 'Senza esercizi' }], ex: [{}, { id: 'a' }], skip: {}, run: { steps: 3 },
    flt: null, set: { rest: 'mezzo minuto', voice: 'sì', up: 1e9 }, prn: [],
    log: [log[0], null, {}, { ts: 'ieri', done: [] }, { ts: 1766400000001 }, { ...log[1], done: [null] }, log[1]],
  };
  const state = loadPhysio(JSON.stringify(damaged));

  assert.deepEqual(state.log, log);
  assert.deepEqual(state.set, { ...defaults.set, rest: 0, up: 999 });
  assert.deepEqual({ ...state, log: [], set: defaults.set }, defaults);
});

/* ---------- Aikido: two copies of the page open at once ---------- */

test('aikido adds to what another tab has saved in the meantime', () => {
  const html = read('aikido-v2.html');
  const code = cut(html, 'function cleanProgress(o){', '\n}\n') + '\n}\n' + cut(html, 'function edit(i, patch){', '\n');
  let stored = {};
  const store = { get: () => structuredClone(stored), set: (key, value) => { stored = structuredClone(value); } };
  const tab = new Function('store', 'SLUG', 'BYSLUG', `let P = {};\n${code}\nreturn edit;`);
  const [one, other] = [0, 1].map(() => tab(store, ['ikkyo', 'nikyo'], new Map([['ikkyo', 0], ['nikyo', 1]])));

  one(0, { s: 2, n: 'Gomito basso' });
  other(1, { s: 1 });
  one(1, { f: 1 });

  assert.deepEqual(stored, { ikkyo: { s: 2, n: 'Gomito basso' }, nikyo: { s: 1, f: 1 } });
});
