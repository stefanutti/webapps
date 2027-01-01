const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const issues=fs.readdirSync(path.join(root,'tools/math_news/issues')).filter(f=>f.endsWith('.json')).sort().map(f=>JSON.parse(read('tools/math_news/issues/'+f)));
test('news pages are generated from dated public editorial source files',()=>{
 const {execFileSync}=require('node:child_process');
 assert.match(execFileSync('python3',['tools/math_news/generate.py','--check'],{cwd:root,encoding:'utf8'}),/editions/);
});
test('news archive links all standalone issues, discloses AI at the top, and has newest first',()=>{
 const archive=read('news.html');
 const dates=issues.map(i=>i.date).reverse();
 assert.match(archive,/lang="en"/);assert.match(archive,/<aside class="notice"[^>]*><b>AI-generated content\.<\/b>/);
 assert.ok(archive.indexOf('AI-generated content.')<archive.indexOf('<h1>'));
 for(const d of dates) assert.ok(archive.includes('/news/'+d+'.html'));
 const cards=[...archive.matchAll(/class="issue-card" href="\/news\/(\d{4}-\d{2}-\d{2})\.html"/g)].map(x=>x[1]);
 assert.deepEqual(cards,dates);
 assert.match(read('index.html'),/href="news\.html"/);
});
test('every issue renders reading content, sources, research hypotheses and inline visuals without a required client app',()=>{
 for(const issue of issues) {
  const page=read('news/'+issue.date+'.html');
  assert.match(page,/<html lang="en">/);
  assert.ok(page.indexOf('AI-generated content.')<page.indexOf('<h1>'));
  assert.match(page,/<section class="focus" id="research">/);
  assert.match(page,/Research lens · Four Color Theorem/);
  assert.match(page,/href="\/news\.html"/);
  assert.match(page,/<style>.*<\/style>/s);
  assert.doesNotMatch(page,/<link[^>]+rel="stylesheet"|<script[^>]+src="https:/);
  assert.ok(page.includes('class="svgfig"')||!issue.stories.length);
  for(const s of issue.stories) assert.ok(page.includes(s.url.replaceAll('&','&amp;')),s.url);
 }
});
test('each archive edition has a distinct illustrated cover, date and one link',()=>{
 const archive=read('news.html');
 const cards=[...archive.matchAll(/<a class="issue-card" href="\/news\/(\d{4}-\d{2}-\d{2})\.html"[^>]*>(.*?)<\/a>/gs)];
 assert.equal(cards.length,issues.length);
 for(const c of cards){
  assert.match(c[2],/<svg class="cover-art"[^>]*role="img"[^>]*aria-label="[^"]+"/);
  assert.ok(c[2].includes(`<time datetime="${c[1]}">`));
  assert.match(c[2],/Read edition/);
  assert.equal((archive.match(new RegExp(`href="/news/${c[1]}\\.html"`,'g'))||[]).length,1);
 }
 assert.equal((archive.match(/class="latest">Latest/g)||[]).length,1);
 assert.equal(new Set(cards.map(c=>c[2].match(/class="cover-label">([^<]+)/)[1])).size>=Math.min(8,issues.length),true);
});
test('archive header has only Home and cover captions occupy their own row',()=>{
 const archive=read('news.html');
 assert.match(archive,/<header><nav aria-label="Site navigation"><a href="\/">Home<\/a><\/nav><\/header>/);
 assert.equal((archive.match(/<div class="cover"><span class="cover-label">[^<]+<\/span><svg class="cover-art"/g)||[]).length,issues.length);
 assert.doesNotMatch(archive,/\.cover-label\{[^}]*position:absolute/);
});
test('Mathematics morning uses sentence case in the archive and all editions',()=>{
 assert.match(read('index.html'),/<h3>Mathematics morning<\/h3>/);
 for (const file of ['news.html', ...issues.map(i=>'news/'+i.date+'.html')]){
  const page=read(file);
  assert.match(page,/<p class="kicker">Mathematics morning ·/);
  assert.match(page,/\.kicker\{text-transform:none\}/);
  assert.doesNotMatch(page,/Mathematics Morning/);
 }
});
test('theta illustration leaves a clear zone for the vertex/edge/face caption in the archive and edition',()=>{
 for (const page of [read('news.html'),read('news/2026-12-25.html')]){
  assert.match(page,/M100 92Q240 222 380 92/);
  assert.match(page,/y="198" text-anchor="middle">2 vertices · 3 edges · 3 faces/);
  // For a symmetric quadratic, y(1/2) is the lowest point of the arc.
  const arcMaxY=(92+222)/2;
  const captionTop=198-16;
  assert.ok(captionTop-(arcMaxY+3.5)>=20);
 }
});
