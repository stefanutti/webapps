const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'big-o-simulator-v1.html'), 'utf8');
const SCRIPT = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

/** The whole page script, on a page and an audio clock that only take notes. */
function open({ session } = {}) {
  class Element {
    constructor(dataset = {}) { Object.assign(this, { dataset, on: {}, attributes: {}, style: { setProperty() {} }, classList: { add() {}, toggle() {} }, children: [], innerHTML: '', textContent: '' }); }
    addEventListener(type, act) { this.on[type] = act; }
    setAttribute(name, value) { this.attributes[name] = value; }
    querySelectorAll() { return []; }
    append() {}
    replaceChildren() {}
  }
  const elements = {}, timers = new Map(), ticks = [], gains = [], contexts = [];
  let buttons = [], clock = 0, ids = 0;
  const speeds = [...html.matchAll(/<input type="radio" name="power" value="(\d+)"( checked)?/g)].map(([, value, checked]) => Object.assign(new Element(), { value, checked: Boolean(checked) }));
  const document = {
    hidden: false, on: {}, addEventListener: Element.prototype.addEventListener,
    getElementById: (id) => (elements[id] ??= new Element()),
    createElement: () => new Element(), createTextNode: (text) => text,
    querySelectorAll(selector) {
      if (selector === 'input[name=power]') return speeds;
      if (selector !== '.hear') return [];
      return buttons = [...elements.results.innerHTML.matchAll(/class="hear" data-id="(\w+)"/g)].map(([, id]) => new Element({ id }));
    },
  };
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(value) { this.value = value; } });
  class AudioContext {
    constructor() { this.state = 'suspended'; this.time = 0; this.declared = session?.type; contexts.push(this); }
    get currentTime() { return this.time; }
    resume() { this.state = 'running'; }
    suspend() { this.state = 'suspended'; }
    createGain() { const node = { gain: param(), connect() {} }; gains.push(node); return node; }
    createDynamicsCompressor() { return { connect() {} }; }
    createOscillator() { return { frequency: param(), connect() {}, stop() {}, start(at) { ticks.push({ at, now: this.now(), hertz: this.frequency.value }); }, now: () => this.time }; }
  }
  const later = (repeat) => (act, wait) => { timers.set(++ids, { act, wait, at: clock + wait, repeat }); return ids; };
  const forget = (id) => timers.delete(id);
  const inside = new Function('document', 'window', 'navigator', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', `${SCRIPT};return { classes, sounds };`)(
    document, { AudioContext }, session ? { audioSession: session } : {}, later(false), forget, later(true), forget);
  const page = {
    ...inside, contexts, ticks, gains, speeds,
    buttons: () => buttons.map((button) => button.attributes['aria-label']),
    text: () => `${elements['hear-what'].textContent} ${elements['hear-count'].textContent}`.replace(/\u00a0/g, ' ').trim(),
    shown: () => !elements.hear.hidden,
    choose(speed) { speeds.find((radio) => radio.value === String(speed)).on.change(); },
    size(n) { elements['n-slider'].on.input({ target: { value: String(n) } }); },
    press(id) { elements.results.on.click({ target: { closest: () => buttons.find((button) => button.dataset.id === id) } }); },
    show(visible) { document.hidden = !visible; document.on.visibilitychange(); },
    /** Time goes by; with `stuck` the sound card goes on while the page answers nothing. */
    pass(ms, stuck = false) {
      for (let left = ms; left > 0; left -= 5) {
        clock += 5;
        for (const context of contexts) if (context.state === 'running') context.time += 0.005;
        if (!stuck) for (const [id, timer] of [...timers]) if (timer.at <= clock && timers.has(id)) { if (timer.repeat) timer.at = clock + timer.wait; else timers.delete(id); timer.act(); }
      }
    },
    /** What has been struck since the last question. */
    struck: () => ticks.splice(0),
  };
  return page;
}

const { classes, sounds } = open();
const cost = (id, n) => Math.max(1, Math.round(classes.find((c) => c.id === id).fn(n)));
const elementsOf = (id, n, most = 6000) => Array.from({ length: Math.min(most, cost(id, n)) }, (_, k) => sounds[id][1](k, n));

test('the page is silent until one chooses the computer slow enough to hear', () => {
  const page = open();
  assert.deepEqual(page.speeds.filter((radio) => radio.checked).map((radio) => radio.value), ['1000000000']);
  assert.match(html, /<div id="hear" hidden>/);
  assert.match(html, /<p class="note" id="hear-how" hidden>/);
  page.size(80);
  page.pass(1000);
  assert.equal(page.contexts.length, 0);
  assert.deepEqual(page.buttons(), []);

  page.size(50);
  page.choose(20);
  assert.ok(page.shown());
  assert.deepEqual(page.buttons(), ['Play O(1)', 'Play O(log n)', 'Play O(√n)', 'Stop O(n)', 'Play O(n log n)', 'Play O(n²)', 'Play O(n³)', 'Play O(2ⁿ)', 'Play O(n!)']);
  page.pass(3000);
  const scale = page.struck();
  assert.equal(scale.length, 50);
  assert.ok(scale.every(({ hertz }, k) => k === 0 || hertz > scale[k - 1].hertz), 'O(n) is a rising scale, from the first element to the last');
  assert.equal(page.text(), 'O(n): every element, once. 50 operations in 2.5 s.');
});

test('every class strikes as many ticks as it has operations, 20 a second', () => {
  const page = open();
  page.size(5);
  page.choose(20);
  for (const { id, label } of classes) {
    page.press(id);
    page.struck();
    page.press(id);
    page.press(id);
    page.pass(cost(id, 5) * 50 + 200);
    const ticks = page.struck();
    assert.equal(ticks.length, cost(id, 5), label);
    ticks.forEach(({ at }, k) => assert.ok(k === 0 || Math.abs(at - ticks[k - 1].at - 0.05) < 1e-9, `${label}: tick ${k} is late`));
    assert.match(page.text(), new RegExp(`${cost(id, 5)} operations? in `));
    assert.ok(page.buttons().every((name) => name.startsWith('Play')), 'at the end nothing is playing');
  }
});

test('each tick works on an element that exists', () => {
  for (const { id } of classes) for (const n of [2, 3, 5, 7, 8, 13, 50, 64, 99, 100]) {
    for (const element of elementsOf(id, n)) assert.ok(Number.isInteger(element) && element >= 1 && element <= n, `${id}, n = ${n}: element ${element}`);
  }
});

test('the passes over the elements are true passes', () => {
  const all = (n) => Array.from({ length: n }, (_, i) => i + 1);
  for (const n of [2, 5, 8, 50, 100]) {
    assert.deepEqual(elementsOf('linear', n), all(n));
    const pass = (id, number) => elementsOf(id, n, 1e6).slice(number * n, (number + 1) * n);
    assert.deepEqual(pass('quad', n - 1), all(n));
    assert.deepEqual(pass('cube', n - 1), all(n));
    for (let level = 0; level < Math.floor(Math.log2(n)); level++) {
      assert.deepEqual(pass('nlog', level).sort((a, b) => a - b), all(n), `n = ${n}: merging pass ${level} takes every element once`);
    }
  }
  assert.deepEqual(elementsOf('nlog', 8).slice(16), [1, 5, 2, 6, 3, 7, 4, 8], 'the last pass weaves the two halves together');
});

test('the binary search starts from the middle and jumps half as far at every step', () => {
  for (let n = 2; n <= 100; n++) {
    const path = elementsOf('log', n), jumps = [n / 2, ...path.slice(1).map((element, k) => Math.abs(element - path[k]))];
    assert.ok(Math.abs(path[0] - n / 2) <= 1, `n = ${n}: ${path}`);
    jumps.forEach((jump, k) => assert.ok(k === 0 || Math.abs(jump - jumps[k - 1] / 2) <= 1, `n = ${n}: ${path}`));
  }
});

test('the subsets are all there, each once', () => {
  for (const n of [2, 3, 6, 10]) {
    const seen = new Set(), inside = new Set(), moves = elementsOf('exp', n);
    moves.forEach((element, k) => {
      if (k) inside.has(element) ? inside.delete(element) : inside.add(element);
      seen.add([...inside].sort((a, b) => a - b).join());
    });
    assert.equal(seen.size, 2 ** n);
    assert.equal(moves.filter((element) => element === n).length, 1, 'the last element changes only once');
  }
});

test('the orderings follow Heap\'s algorithm, one swap each', () => {
  for (const n of [2, 3, 4, 6]) {
    const order = Array.from({ length: n }, (_, i) => i), counters = order.map(() => 0), seen = new Set([order.join()]), moved = [1];
    for (let i = 1; i < n;) {
      if (counters[i] < i) {
        const j = i % 2 ? counters[i] : 0;
        [order[i], order[j]] = [order[j], order[i]];
        seen.add(order.join());
        moved.push(i + 1);
        counters[i]++;
        i = 1;
      } else counters[i++] = 0;
    }
    assert.equal(seen.size, cost('fact', n));
    assert.deepEqual(elementsOf('fact', n), moved);
  }
});

test('a press stops the sound, and only one class plays at a time', () => {
  const page = open();
  page.choose(20);
  page.press('quad');
  page.pass(1000);
  assert.equal(page.text(), 'O(n²): all the elements, once for each element. 20 of 2,500 operations, 2.07 min to go.');
  page.press('quad');
  assert.equal(page.text(), 'O(n²): all the elements, once for each element. Stopped after 20 of 2,500 operations, 2.07 min to go.');
  page.struck();
  page.pass(2000);
  assert.equal(page.struck().length, 0);
  page.size(60);
  page.pass(2000);
  assert.equal(page.struck().length, 0, 'once stopped, a new n does not start it again');
  assert.equal(page.text(), '');

  const made = page.gains.length;
  page.press('exp');
  const volume = page.gains[made].gain;
  page.pass(500);
  page.struck();
  assert.equal(volume.value, 1);
  page.press('sqrt');
  assert.equal(volume.value, 0, 'the class that was playing falls silent');
  assert.deepEqual(page.buttons().filter((name) => name.startsWith('Stop')), ['Stop O(√n)']);
  page.pass(1000);
  assert.equal(page.struck().length, cost('sqrt', 60));
});

test('a new n plays the class again from its first element', () => {
  const page = open();
  page.choose(20);
  page.press('quad');
  page.pass(700);
  page.struck();
  page.size(100);
  page.pass(300);
  assert.deepEqual(page.struck().slice(0, 4).map(({ hertz }) => Math.round((hertz / 220) ** (1 / 0.45))), [1, 2, 3, 4]);
  assert.match(page.text(), / of 10,000 operations/);

  page.choose(1000000);
  assert.equal(page.shown(), false);
  assert.deepEqual(page.buttons(), []);
  page.struck();
  page.size(40);
  page.pass(1000);
  assert.equal(page.struck().length, 0);
});

test('a page that falls behind goes on in time, without a burst of late ticks', () => {
  const page = open();
  page.choose(20);
  page.struck();
  page.press('quad');
  page.pass(500);
  page.pass(1500, true);
  page.pass(500);
  const ticks = page.struck();
  assert.ok(ticks.length > 18);
  ticks.forEach(({ at, now }, k) => {
    assert.ok(at >= now, `tick ${k} is struck in the past`);
    assert.ok(k === 0 || at - ticks[k - 1].at > 0.05 - 1e-9, `ticks ${k - 1} and ${k} come together`);
  });
});

test('an iPhone is told that the page plays; out of sight the sound waits; when nothing sounds the audio rests', () => {
  const session = { type: 'auto' }, page = open({ session });
  assert.equal(session.type, 'auto');
  page.choose(20);
  assert.equal(page.contexts[0].declared, 'playback');

  page.press('quad');
  page.pass(1000);
  const before = page.text();
  page.show(false);
  assert.equal(page.contexts[0].state, 'suspended');
  page.pass(60000);
  assert.equal(page.text(), before);
  page.show(true);
  assert.equal(page.contexts[0].state, 'running');
  page.pass(1000);
  const [, done] = page.text().match(/ (\d+) of 2,500 operations/);
  assert.ok(Math.abs(done - 40) <= 1, `after a second in sight, a minute away and another second: ${done} operations`);

  page.press('quad');
  page.pass(3100);
  assert.equal(page.contexts[0].state, 'suspended');
  page.press('linear');
  assert.equal(page.contexts[0].state, 'running');
  assert.equal(page.contexts.length, 1);
});
