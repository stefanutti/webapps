const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
test('unselected homepage regions keep 42% of their original tint while the selected chain stays vivid', () => {
  assert.match(html, /#map \.r:not\(\.in\):not\(\.sea\)\{fill:color-mix\(in srgb,var\(--t\) 42%,var\(--quiet-land\)\);stroke:color-mix\(in srgb,var\(--b\) 42%,var\(--quiet-rim\)\);opacity:1\}/);
  assert.match(html, /tiles\.forEach\(\(t, i\) => t\.classList\.toggle\("in", on\(i\)\)\)/);
  assert.match(html, /hero\.classList\.toggle\("sea-muted", !on\(map\.water\)\)/);
});
