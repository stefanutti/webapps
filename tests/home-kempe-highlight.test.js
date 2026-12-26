const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
test('unselected homepage map regions use opaque neutral fills while the selected chain keeps its colors', () => {
  assert.match(html, /#map \.r:not\(\.in\):not\(\.sea\)\{fill:#f2f2f2;stroke:#e6e6e6;opacity:1\}/);
  assert.match(html, /tiles\.forEach\(\(t, i\) => t\.classList\.toggle\("in", on\(i\)\)\)/);
  assert.match(html, /hero\.classList\.toggle\("sea-muted", !on\(map\.water\)\)/);
});
