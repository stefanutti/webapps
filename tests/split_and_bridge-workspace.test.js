const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const current=read('split_and_bridge.html');
const baseline=require('./split_and_bridge-workspace-baseline.json');
const digest=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');

test('every existing static control id and mode survives the workspace redesign', () => {
  const ui = s => s.slice(s.indexOf('<body'),s.indexOf('</defs></svg>'));
  const ids = s => [...ui(s).matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  const all=ids(current);
  for(const id of baseline.ids.filter(id=>id!=='glass')) assert.equal(all.filter(x=>x===id).length,1,id);
  assert.ok(!all.includes('glass')&&!all.includes('kempeShortcut'),'only the requested obsolete controls are removed');
  for(const attr of ['data-tool','data-look','data-tab','data-reduce','name="rule" value']) {
    const values=s=>[...ui(s).matchAll(new RegExp(attr+'="([^"]+)"','g'))].map(x=>x[1]).sort();
    assert.deepEqual(values(current),baseline.modes[attr],attr);
  }
  for(const panel of ['build','color','facts','view','file']) {
    assert.match(current,new RegExp('id="nav-'+panel+'" role="tab" data-tab="'+panel+'" aria-controls="t-'+panel+'"'));
    assert.match(current,new RegExp('id="t-'+panel+'" role="tabpanel" aria-labelledby="nav-'+panel+'"'));
  }
  const controls=s=>[...ui(s).matchAll(/<input\b([^>]*)>/g)].map(x=>x[1].replace(/\s+/g,' ')).sort();
  // Reinsert only the retired transparency checkbox into the historical inventory.
  const legacy=[...controls(current),' type="checkbox" class="sw" id="glass" autocomplete="off"'].sort();
  assert.equal(digest(JSON.stringify(legacy)),baseline.controls,'other input types, ranges and options unchanged');
});
test('Build exposes Grow, Add, F2/F3/F4 before settings and presets; File starts with Open/Save', () => {
  const build=current.slice(current.indexOf('id="t-build"'),current.indexOf('id="t-color"'));
  for(const id of ['one','growBtn','removeF2','removeF3','removeF4']) assert.ok(build.indexOf('id="'+id+'"')<build.indexOf('id="growthSettings"'),id);
  assert.ok(build.indexOf('id="growthSettings"')<build.indexOf('id="shapes"'));
  const file=current.slice(current.indexOf('id="t-file"'),current.indexOf('</aside>'));
  assert.ok(file.indexOf('id="open"')<file.indexOf('id="link"'));
  assert.ok(file.indexOf('id="json"')<file.indexOf('id="png"'));
  assert.ok(current.indexOf('id="ham"')>current.indexOf('id="t-facts"'));
  assert.ok(current.indexOf('id="ham"')<current.indexOf('id="t-view"'));
});
test('topology, wall selection, reduction heuristics, coloring, geometry primitives, snapshots and storage format remain unchanged', () => {
  const region = (s,a,b) => s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
  // Scheduling, spatial-hash work guards and large-map presentation intentionally evolve.
  // The graph operations and mathematical heuristics must still agree with the archived release.
  for(const [a,b,expected] of baseline.regions) {
    const text=region(current,a,b).replace('taitHex(edgeColor(m, e))','TAIT[edgeColor(m, e)]'); // DOT only: allow independent display colors, not mathematical changes
    assert.equal(digest(text),expected,a);
  }
  const normalizeExport=s=>region(s,'function exportMap()','function importMap(o)').replace(/  const source=.*?; \/\/ never persist an illegal drawing[^\n]*\n/,'SOURCE_VALIDATION\n');
  assert.equal(digest(normalizeExport(current)),baseline.export);
  assert.match(current, /split-and-bridge-v2:/);
});

test('Pan is an independent camera toggle with a keyboard shortcut and drag-only behavior', () => {
  assert.match(current, /id="pan" aria-pressed="false" title="Pan the map \(H\)"/);
  assert.match(current, /if\(k === 'h'\)\{togglePan\(\);return;\}/);
  assert.match(current, /if \(panEnabled \|\| e\.button === 1 \|\| e\.button === 2\) \{ drag = \{ kind: 'pan', px, py, button: e\.button, cameraOnly:panEnabled \}/);
  assert.match(current, /!moved && !d\.button && !d\.cameraOnly/);
});

test('portrait rail and status stay compact; history has moved into Build', () => {
  const block=current.slice(current.indexOf('/* In portrait the five workspaces'),current.indexOf('@media(max-width:350px)'));
  assert.match(block,/--rail-bottom:3px/);
  assert.match(block,/#rail\{bottom:var\(--rail-bottom\)/);
  assert.match(block,/#foot\{bottom:calc\(var\(--rail-bottom\) \+ 55px\)/);
  assert.match(block,/#stage\{height:calc\(100dvh - var\(--dock-h\)\)\}/);
  assert.match(block,/\.tool\{[^}]*min-height:44px/);
});

test('Coffee support is a safe external link after File, not a sixth workspace tab', () => {
  const tabs=current.slice(current.indexOf('<div id="tabs"'), current.indexOf('<div id="panelHeader"'));
  const tablist=tabs.slice(0,tabs.indexOf('</div>'));
  assert.equal((tablist.match(/role="tab"/g)||[]).length,5);
  assert.doesNotMatch(tablist,/coffeeSupport/);
  assert.match(tabs, /id="nav-file"[\s\S]*?<\/div>\s*<a id="coffeeSupport" href="https:\/\/www\.buymeacoffee\.com\/mario\.stefanutti" target="_blank" rel="noopener noreferrer"/);
  assert.match(tabs, /aria-label="Buy Me a Coffee \(opens a new tab\)"/);
  assert.match(current, /#tabs button,#coffeeSupport\{min-height:44px/);
  assert.match(current, /#workspaceNav\{order:10;height:var\(--dock-h\)/);
});
