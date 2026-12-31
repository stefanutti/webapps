const test = require('node:test');
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'split_and_bridge.html'), 'utf8');
const code = html.slice(html.indexOf('const markedSizes ='), html.indexOf('/* ---- snapshots:'));
function setup() {
  const map = { F: [0,1,2,3,4], outer:0, sides:[12,5,6,5,8], color:[0,1,2,3,1] };
  const make = new Function('m', `
    let dirty = false, mark = null;
    const ui = {tool:'bridge'}, rows = [5,6,8,12].map(n=>({dataset:{sides:String(n)},setAttribute(k,v){this[k]=v}}));
    const $ = () => ({children:rows});
    const setTool = t => {ui.tool=t};
    ${code}
    return {map:m, rows, ui, toggleSizeEye, markedSizes, pruneMarkedSizes, sizeDim, get dirty(){return dirty}};
  `);
  return make(map);
}
test('face-size eyes toggle independently, include ocean, restore full map, and do not recolor',()=>{
  const a=setup(), saved=JSON.stringify(a.map);
  const dim=()=>a.sizeDim(a.map,a.markedSizes,null);
  assert.equal(dim(),null);
  a.toggleSizeEye(5); assert.deepEqual(a.map.F.filter(f=>!dim()(f)),[1,3]);
  assert.equal(a.rows[0]['aria-pressed'],'true');
  a.toggleSizeEye(12); assert.deepEqual(a.map.F.filter(f=>!dim()(f)),[0,1,3]);
  assert.equal(a.rows[3]['aria-pressed'],'true');
  assert.deepEqual(a.map.F.filter(f=>!a.sizeDim(a.map,a.markedSizes,8)(f)),[0,1,3]);
  a.toggleSizeEye(5); assert.deepEqual(a.map.F.filter(f=>!dim()(f)),[0]);
  a.toggleSizeEye(12); assert.equal(dim(),null);
  assert.equal(a.rows.every(b=>b['aria-pressed']==='false'),true);
  assert.equal(JSON.stringify(a.map),saved);
  assert(a.dirty);
});
test('absent types cannot select or leave a stale filter; normal eye selection leaves Kempe',()=>{
  const a=setup();
  a.toggleSizeEye(13); assert.equal(a.markedSizes.size,0);
  a.ui.tool='kempe'; a.toggleSizeEye(5); assert.equal(a.ui.tool,'bridge');
  a.map.sides[1]=7; a.map.sides[3]=7;
  assert.equal(a.sizeDim(a.map,a.markedSizes,null),null);
  a.pruneMarkedSizes(a.map); assert.equal(a.markedSizes.size,0);
  assert.deepEqual(a.map.F.filter(f=>!a.sizeDim(a.map,a.markedSizes,8)(f)),[4]);
});
