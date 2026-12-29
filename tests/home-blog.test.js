const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('the blog introduction omits the personal proof sentence', () => {
  assert.doesNotMatch(html, /I am still looking for a proof that fits on paper/);
  assert.match(html, /Appel and Haken settled it in 1976, with a computer checking the cases\.<\/p>/);
});

test('compact screens show only the two latest notes, wider screens retain more', () => {
  assert.match(html, /@media\(max-width:1000px\)\{#notes li:nth-child\(n\+3\)\{display:none\}\}/);
  assert.match(html, /@media\(max-width:1300px\)\{#notes li:nth-child\(n\+4\)\{display:none\}\}/);
  const fallback = html.match(/<ul id="notes">([\s\S]*?)<\/ul>/)[1];
  const dates = [...fallback.matchAll(/datetime="([\d-]+)"/g)].map(m => m[1]);
  assert.equal(dates.length, 5);
  assert.deepEqual(dates, dates.slice().sort().reverse());
  assert.deepEqual(dates.slice(0, 2), ['2026-12-27', '2026-12-01']);
});

test('only fine hover pointers underline post titles, with keyboard focus retained', () => {
  assert.match(html, /@media \(hover:hover\) and \(pointer:fine\)\{#notes a:hover span\{text-decoration:underline;text-underline-offset:4px\}\}/);
  assert.equal((html.match(/#notes a:hover span/g) || []).length, 1);
  assert.match(html, /:focus-visible\{outline:3px solid var\(--ink\);outline-offset:3px\}/);
});
