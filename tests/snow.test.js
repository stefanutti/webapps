const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const linkedPages = [...read('index.html').matchAll(/<a\b[^>]*\bhref="([\w.-]+\.html)"/g)].map((match) => match[1]);

// The static editorial archive and its standalone issues have no seasonal animation.
for (const page of ['index.html', ...new Set(linkedPages)].filter(p => p !== 'news.html')) {
  test(`${page} has the snow and a button to stop it`, () => {
    const html = read(page);
    const buttons = [...html.matchAll(/<button\b[^>]*\bdata-snow="([^"]*)"[^>]*>/g)];

    assert.equal(html.match(/<script\b[^>]*\bsrc="assets\/snow\.js"/g)?.length, 1, `${page} should load assets/snow.js once`);
    assert.ok(buttons.length > 0, `${page} should have a button with data-snow`);

    for (const [tag, names] of buttons) {
      assert.match(names, /^[^|]+\|[^|]+$/, `${page} should name the button both ways, as in "Stop the snow|Let it snow"`);
      assert.match(tag, /\shidden\b/, `${page} should keep the button hidden outside the season`);
    }
  });
}

/* Runs the script on a day of the year with the snow switched off, so that only the button is left to look at. */
function buttonOn(day) {
  const button = { dataset: { snow: 'Stop the snow|Let it snow' }, hidden: true, classList: { toggle() {} }, querySelector: () => null, setAttribute() {}, insertAdjacentHTML() {}, addEventListener() {} };

  class Day extends Date {
    constructor() { super(`${day}T12:00:00`); }
  }

  vm.runInNewContext(read('assets/snow.js'), {
    Date: Day,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: { getItem: () => 'off' },
    addEventListener() {},
    document: { querySelectorAll: () => [button], createElement: () => ({}), head: { append() {} } },
  });

  return button;
}

test('the snow comes on 8 December and goes after 6 January', () => {
  for (const day of ['2026-12-08', '2026-12-24', '2026-12-31', '2027-01-01', '2027-01-06']) {
    assert.equal(buttonOn(day).hidden, false, `${day} is in the season`);
    assert.equal(buttonOn(day).title, 'Let it snow');
  }

  for (const day of ['2026-12-07', '2027-01-07', '2027-07-15', '2026-11-30']) {
    assert.equal(buttonOn(day).hidden, true, `${day} is outside the season`);
  }
});
