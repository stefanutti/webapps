const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'riemann-prime-numbers-v2.html'), 'utf8');

/** The page hands its heavy sums to a worker, whose code it keeps in one text. */
function workerFunctions() {
  const text = html.match(/const SRC = (`[\s\S]*?`);/);
  assert.ok(text, 'the page should keep the code of its worker in SRC');
  const source = new Function(`return ${text[1]}`)();
  let answer;
  const worker = new Function('postMessage', `let onmessage;${source};end = Date.now() + 30000;return { isP, fac, count, onmessage };`)((data) => { answer = data; });
  return { ...worker, ask: (data) => { worker.onmessage({ data }); return answer; } };
}

const { isP, fac, count, ask } = workerFunctions();

test('the prime test is not fooled by strong pseudoprimes', () => {
  // the smallest composites that pass for every prime base up to 37 and up to 41
  for (const n of [318665857834031151167461n, 3317044064679887385961981n]) {
    assert.equal(isP(n), false, `${n} is composite`);
    const factors = fac(n);
    assert.equal(factors.length, 2);
    assert.ok(factors.every((factor) => factor > 1n && isP(factor)));
    assert.equal(factors[0] * factors[1], n);
  }
});

test('the prime test agrees with trial division and with known primes', () => {
  for (let n = 0; n < 3000; n++) {
    let prime = n > 1;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
    assert.equal(isP(BigInt(n)), prime, String(n));
  }
  assert.equal(isP(2n ** 61n - 1n), true);
  assert.equal(isP(2n ** 67n - 1n), false);
});

test('the primes are counted exactly', () => {
  assert.deepEqual([1e3, 1e6, 1e9].map(count), [168, 78498, 50847534]);
});

test('the button for a product of twin primes offers one', () => {
  const [, value] = html.match(/\["A product of twin primes", "(\d+)"\]/);
  const [p, q] = fac(BigInt(value));
  assert.ok(isP(p) && isP(q));
  assert.equal(q - p, 2n);
  assert.equal(p * q, BigInt(value));
});

test('multiplying and factoring are timed for real', () => {
  for (const digits of [4, 4, 8]) {
    const { p, q, n, g, mul, ms } = ask({ k: 'rsa', d: digits });
    assert.equal(p * q, n);
    assert.ok(g === p || g === q);
    // a product that never changes is worked out once and for all by the compiler: the time was then almost nothing
    assert.ok(mul * 1e6 > 0.5, `one multiplication in ${mul * 1e6} ns`);
    assert.ok(ms > mul, `factoring took ${ms} ms`);
  }
});

const ZEROS = Array.from({ length: 60 }, (_, i) => 14.134725 + 2.5 * i);

/** The page's synthesizer and its chord, with an audio context, a document and a clock that only take notes. */
function synthesizer(session) {
  const cut = (from, last) => html.slice(html.indexOf(from), html.indexOf('\n', html.indexOf(last)));
  const contexts = [], notes = [], timers = new Map(), elements = {};
  let now = 0, ids = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), connect() {}, stop() {}, start() { notes.push(this.frequency.value); } });
  class AudioContext {
    constructor() { this.state = 'suspended'; this.currentTime = 0; this.declared = session?.type; contexts.push(this); }
    resume() { this.state = 'running'; }
    suspend() { this.state = 'suspended'; }
    createOscillator() { return node(); }
    createGain() { return node(); }
    createDynamicsCompressor() { return node(); }
  }
  const document = { hidden: false, addEventListener(type, act) { this[type] = act; } };
  const { pluck } = new Function('window', 'navigator', 'document', '$', 'G', 'setTimeout', 'clearTimeout', `
    let chord = null;
    ${cut('let AC, bus', 'function pluck(')}
    ${cut('const tune = ', '$("#wP").onclick')}
    return { pluck };
  `)({ AudioContext }, session ? { audioSession: session } : {}, document, (name) => (elements[name] ??= { value: '3' }), ZEROS,
    (act, wait) => { timers.set(++ids, { act, at: now + wait }); return ids; }, (id) => timers.delete(id));
  return {
    contexts, notes, pluck, press: () => elements['#wP'].onclick(),
    state: () => contexts.at(-1).state,
    show(visible) { document.hidden = !visible; document.visibilitychange(); },
    pass(ms) { now += ms; for (const [id, { act, at }] of [...timers]) if (at <= now) { timers.delete(id); act(); } },
  };
}

test('an iPhone switched to silent is told that the page plays, before its first sound', () => {
  const session = { type: 'auto' }, page = synthesizer(session);
  assert.equal(page.contexts.length, 0, 'no audio before a press');
  assert.equal(session.type, 'auto', 'the music of other apps is left alone until then');
  page.pluck(440);
  assert.equal(page.contexts[0].declared, 'playback');
  assert.equal(page.state(), 'running');

  const other = synthesizer();
  other.pluck(440);
  assert.deepEqual(other.notes, [440], 'browsers without audio sessions play as well');
});

test('the audio rests when nothing sounds and wakes up for the next note', () => {
  const page = synthesizer();
  page.pluck(440);
  page.pass(2000);
  page.pluck(440);
  page.pass(2000);
  assert.equal(page.state(), 'running', 'each note keeps it awake');
  page.pass(1000);
  assert.equal(page.state(), 'suspended');
  page.pluck(440);
  assert.equal(page.state(), 'running');
  assert.equal(page.contexts.length, 1);

  page.press();
  page.pass(60000);
  assert.equal(page.state(), 'running', 'the chord lasts as long as one wants');
  page.press();
  page.pass(3000);
  assert.equal(page.state(), 'suspended');
});

test('out of sight the page is silent, and only a chord goes on by itself at the return', () => {
  const page = synthesizer();
  page.show(false);
  page.show(true);
  assert.equal(page.contexts.length, 0);

  page.press();
  page.show(false);
  assert.equal(page.state(), 'suspended');
  const before = page.notes.length;
  page.pluck(440);
  assert.equal(page.notes.length, before, 'notes do not pile up to burst out together later');
  assert.equal(page.state(), 'suspended');
  page.show(true);
  assert.equal(page.state(), 'running');

  page.press();
  page.show(false);
  page.show(true);
  assert.equal(page.state(), 'suspended');
  page.pluck(440);
  assert.equal(page.state(), 'running');
});

test('the chord plays the frequencies the page announces', () => {
  const hertz = Number(html.match(/each γ multiplied by (\d+) Hz/)[1]);
  const page = synthesizer();
  page.press();
  assert.deepEqual(page.notes, ZEROS.map((zero) => zero * hertz));
  // the little speaker of a phone gives back next to nothing below 200 Hz
  assert.ok(page.notes[0] > 200);
});
