const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pages = fs.readdirSync(root).filter((name) => name.endsWith('.html'));

/**
 * A label without "for" names the first field inside it, and an <output> counts as a field:
 * when the number comes before the slider, the slider is left without a name.
 */
for (const page of pages) {
  test(`${page}: no label gives its name to a number instead of the control beside it`, () => {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    for (const [tag, attributes, content] of html.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/g)) {
      if (/\bfor=/.test(attributes)) continue;
      const output = content.indexOf('<output');
      const control = content.search(/<(input|select|textarea)\b/);
      assert.ok(output < 0 || control < 0 || control < output, tag.slice(0, 160));
    }
  });
}
