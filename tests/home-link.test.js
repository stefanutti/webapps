const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (page) => fs.readFileSync(path.join(__dirname, '..', page), 'utf8');

const linkedPages = [...read('index.html').matchAll(/<a\b[^>]*\bhref="([\w.-]+\.html)"/g)].map((match) => match[1]);

test('the homepage links to local pages', () => {
  assert.ok(linkedPages.length > 0, 'index.html should link to at least one local page');
});

for (const page of linkedPages) {
  test(`${page} links back to the homepage`, () => {
    const links = [...read(page).matchAll(/<a\b[^>]*\bhref="\/"[^>]*>([\s\S]*?)<\/a>/g)];

    assert.ok(links.length > 0, `${page} should have a link to "/"`);

    for (const [tag, content] of links) {
      const text = content.replace(/<[^>]*>/g, '').trim();
      assert.ok(text || /\baria-label="[^"]+"/.test(tag), `${page} should give its homepage link a name`);
    }
  });
}
