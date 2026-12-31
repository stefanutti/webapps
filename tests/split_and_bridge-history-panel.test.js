const test=require('node:test');
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','split_and_bridge.html'),'utf8');
test('the replay and scrubber are a single History control inside Build',()=>{
 const build=html.slice(html.indexOf('id="t-build"'),html.indexOf('id="t-color"'));
 const stage=html.slice(html.indexOf('id="stage"'),html.indexOf('id="panel"'));
 for(const id of ['time','replay','track','ticks','scrub','where']) {
  assert.match(build,new RegExp('id="'+id+'"'));
  assert.doesNotMatch(stage,new RegExp('id="'+id+'"'));
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 }
 assert.match(html,/new ResizeObserver\(resizeHistoryTrack\)\.observe\(\$\('track'\)\)/);
 assert.match(html,/if\(w<=16\*dpr\|\|!h\)return/);
 assert.match(html,/press\('replay',[\s\S]*?setReplay\(true\)/);
 assert.match(html,/\$\('scrub'\)\.addEventListener\('input'[\s\S]*?goTo\(\+e.target.value\)/);
});
