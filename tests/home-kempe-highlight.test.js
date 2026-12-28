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

test('homepage selection uses compositor movement and a non-filtered shadow', () => {
  const token=html.match(/#token\{([^}]+)\}/)[1];
  assert.match(token,/transform:translate3d\(var\(--token-x\),var\(--token-y\),0\) scale\(var\(--token-scale\)\)/);
  assert.match(token,/transition:transform/);
  assert.match(token,/will-change:transform/);
  assert.doesNotMatch(html.match(/#swap\{([^}]+)\}/)[1],/filter:/);
  assert.match(html,/#swap::before\{[^}]*background:radial-gradient/);
  assert.match(html,/#token\{--token-scale:\.64\}/);
  assert.doesNotMatch(html,/token\.style\.(left|top)\s*=/);
  assert.match(html,/token\.style\.setProperty\("--token-x"/);
  assert.match(html,/token\.style\.setProperty\("--token-y"/);
});
test('new map and resize reposition the token without animating across the replaced map', () => {
  assert.match(html,/function select\(c, instant = false\) \{ chain = c; mark\(\); onChain\(c, instant\); \}/);
  assert.match(html,/select\(good\.length[^\n]*\[0\], true\);/);
  assert.match(html,/#token\.jump\{transition:none\}/);
  assert.match(html,/token\.classList\.toggle\("jump", instant\)/);
  assert.match(html,/onPick\(i\) \{ seat = i; atlas\.select\(atlas\.chainAt\(i\)\); \}/);
});
