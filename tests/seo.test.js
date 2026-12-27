const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const base = 'https://stefanutti.vercel.app';
const apps = [
  'waterworld-colonization.html', 'split_and_bridge.html',
  'riemann-prime-numbers.html', 'big-o-simulator.html',
  'aikido.html', 'fisioterapia.html',
];
const releases = new Map(apps.map(p => [p, p === 'big-o-simulator.html' ? 1 : 2]));
const archives = ['index-v-1.html', 'index-v-2.html',
  ...[...releases].flatMap(([p, v]) => Array.from({length: v}, (_, i) => p.replace('.html', '-v-' + (i+1) + '.html')))];
const experimental = 'split_and_bridge-v-3.html';
const canonical = new Map([
  ['index.html', base + '/'],
  ...apps.map(p => [p, base + '/' + p]),
  ...archives.map(p => [p, base + '/' + p]),
]);
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const head = p => read(p).match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)[1];
const value = (h, name, key='name') => h.match(new RegExp('<meta '+key+'="'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'" content="([^"]*)"','i'))?.[1];

test('every HTML release has unique descriptive metadata, a canonical URL and a local social preview', () => {
  const pages = fs.readdirSync(root).filter(p => p.endsWith('.html') && p !== experimental).sort();
  const experimentalHead = head(experimental);
  assert.match(value(experimentalHead,'robots'), /noindex/);
  assert.match(experimentalHead, /<link rel="canonical" href="https:\/\/stefanutti\.vercel\.app\/split_and_bridge-v-3\.html">/);
  for (const p of ['index.html','index-v-1.html','index-v-2.html','sitemap.xml']) {
    assert.ok(!read(p).includes(experimental), p + ' must not link the experimental version');
  }
  assert.deepEqual(pages, [...canonical.keys()].sort(), 'update the canonical inventory when publishing another page');
  const titles = new Set(), descriptions = new Set();
  for (const p of pages) {
    const h = head(p), title = h.match(/<title>([^<]+)<\/title>/i)?.[1], description = value(h,'description');
    assert.ok(title && description, p); assert.ok(!titles.has(title), p+' title'); assert.ok(!descriptions.has(description), p+' description');
    titles.add(title); descriptions.add(description);
    const links = [...h.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
    assert.equal(links.length,1,p); assert.equal(links[0][1],canonical.get(p),p);
    assert.equal(value(h,'og:url','property'),canonical.get(p),p);
    assert.equal(value(h,'twitter:card'),'summary_large_image',p);
    const img = value(h,'og:image','property');
    assert.ok(img.startsWith(base+'/assets/'),p); assert.ok(fs.existsSync(path.join(root,new URL(img).pathname)),img);
    assert.ok(value(h,'og:image:alt','property'),p); assert.equal(value(h,'twitter:image'),img,p);
    if (archives.includes(p)) assert.match(value(h,'robots'), /noindex/i,p);
    else assert.doesNotMatch(value(h,'robots') || '', /noindex|nofollow/i,p);
    assert.match(h,/<link rel="icon"[^>]+href="\/assets\/favicon\.svg"/,p);
  }
  assert.ok(fs.existsSync(path.join(root,'assets/favicon.svg')));
});

test('sitemap lists the homepage and six current apps, leaving older releases accessible', () => {
  const sitemap = read('sitemap.xml');
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
  assert.deepEqual([...urls].sort(), [base+'/', ...apps.map(p=>base+'/'+p)].sort());
  assert.equal(new Set(urls).size, urls.length);
  assert.match(read('robots.txt'),/^User-agent: \*\nAllow: \/\n/m);
  assert.ok(read('robots.txt').includes('Sitemap: '+base+'/sitemap.xml'));
  for (const p of apps) {
    assert.ok(read('index.html').includes('href="'+p+'"'), 'home links '+p);
    assert.ok(read(p).includes('href="/"'),p+' links home');
  }
});

test('structured data identifies actual current applications and the homepage without invented ratings', () => {
  const data = p => [...head(p).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(x=>JSON.parse(x[1]));
  const graph = data('index.html')[0]['@graph'];
  assert.equal(graph.find(x=>x['@type']==='WebSite').url,base+'/');
  const list = graph.find(x=>x['@type']==='ItemList').itemListElement;
  assert.equal(list.length, apps.length);
  assert.deepEqual(list.map(x=>x.url || x.item?.url || x.item).sort(), apps.map(p=>base+'/'+p).sort());
  for (const p of apps) {
    const app = data(p).find(x=>x['@type']==='WebApplication');
    assert.ok(app,p); assert.equal(app.url,canonical.get(p),p);
    assert.equal(app.isAccessibleForFree,true,p); assert.equal(app.offers.price,'0',p);
    assert.equal(app.aggregateRating,undefined,p); assert.equal(app.review,undefined,p);
  }
});

test('every former versioned URL redirects in one permanent hop; archive files remain accessible', () => {
  const redirects = JSON.parse(read('vercel.json')).redirects;
  const expected = new Map([['/index-v1.html','/index-v-1.html'],['/index-v2.html','/index-v-2.html']]);
  for (const [p,v] of releases) for(let i=1;i<=v;i++) expected.set('/'+p.replace('.html','-v'+i+'.html'), '/' + (i===v ? p : p.replace('.html','-v-'+i+'.html')));
  assert.equal(redirects.length,expected.size);
  const sources = new Set(redirects.map(r=>r.source));
  for (const r of redirects) {
    assert.equal(r.destination,expected.get(r.source));
    assert.equal(r.permanent,true);
    assert.ok(!sources.has(r.destination),'no redirect chain');
    assert.ok(fs.existsSync(path.join(root,r.destination)));
    assert.ok(!fs.existsSync(path.join(root,r.source)));
  }
});

test('unversioned modules preserve existing storage identities and unchanged release runtimes', () => {
  const runtime = p => [...read(p).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!m[1].includes('ld+json')).map(m=>m[2]);
  for (const [p,v] of releases) {
    // Split & Bridge has an intentional new workspace UI; its engine is checked separately.
    if(p !== 'split_and_bridge.html') assert.deepEqual(runtime(p),runtime(p.replace('.html','-v-'+v+'.html')),p);
  }
  assert.match(read('split_and_bridge.html'), /split-and-bridge-v2:/);
  assert.match(read(experimental), /split-and-bridge-v-3:/);
  assert.match(read('fisioterapia.html'), /indexedDB.open\("fisio2"/);
});
