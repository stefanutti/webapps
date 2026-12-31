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
