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
releases.set('index.html', 2);
const news = ['news.html', ...fs.readdirSync(path.join(root,'news')).filter(p=>/^\d{4}-\d{2}-\d{2}\.html$/.test(p)).map(p=>'news/'+p)];
const canonical = new Map([
  ['index.html', base + '/'],
  ...apps.map(p => [p, base + '/' + p]),
  ...news.map(p=>[p,base+'/'+p]),
]);
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const head = p => read(p).match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)[1];
const value = (h, name, key='name') => h.match(new RegExp('<meta '+key+'="'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'" content="([^"]*)"','i'))?.[1];

test('every HTML release has unique descriptive metadata, a canonical URL and a local social preview', () => {
  const pages = [...fs.readdirSync(root).filter(p => p.endsWith('.html')), ...news.filter(p=>p.startsWith('news/'))].sort();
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
    assert.doesNotMatch(value(h,'robots') || '', /noindex|nofollow/i,p);
    assert.match(h,/<link rel="icon"[^>]+href="\/assets\/favicon\.svg"/,p);
  }
  assert.ok(fs.existsSync(path.join(root,'assets/favicon.svg')));
});

test('sitemap lists current apps and dated news editions, with no retired releases', () => {
  const sitemap = read('sitemap.xml');
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
  assert.deepEqual([...urls].sort(), [base+'/', ...apps.map(p=>base+'/'+p), ...news.map(p=>base+'/'+p)].sort());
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

test('every retired page URL redirects in one permanent hop to its current app', () => {
  const redirects = JSON.parse(read('vercel.json')).redirects;
  const expected = new Map();
  for (const [p,v] of releases) for(let i=1;i<=v;i++) for(const suffix of ['-v'+i,'-v-'+i]) {
    expected.set('/'+p.replace('.html',suffix+'.html'), p==='index.html' ? '/' : '/'+p);
  }
  expected.set('/split_and_bridge-v-3.html','/split_and_bridge.html');
  const pages=redirects.filter(r=>r.source.endsWith('.html'));
  assert.equal(pages.length,expected.size);
  assert.equal(new Set(redirects.map(r=>r.source)).size,redirects.length);
  const sources = new Set(redirects.map(r=>r.source));
  for (const r of redirects) {
    if(r.source.endsWith('.html')) assert.equal(r.destination,expected.get(r.source));
    else assert.ok(r.source.startsWith('/assets/') && r.destination.startsWith('/assets/'));
    assert.equal(r.permanent,true);
    assert.ok(!sources.has(r.destination),'no redirect chain');
    assert.ok(fs.existsSync(path.join(root,r.destination==='/' ? 'index.html' : r.destination.slice(1))));
    assert.ok(!fs.existsSync(path.join(root,r.source.slice(1))));
  }
});

test('only assets referenced by current HTML remain; local references resolve', () => {
  const html=[...canonical.keys()].map(read).join('\n');
  const walk=d=>fs.readdirSync(path.join(root,d),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+'/'+e.name):[d+'/'+e.name]);
  const files=walk('assets');
  for(const p of files) assert.ok(html.includes(p),p+' is unused');
  for(const match of html.matchAll(/assets\/[\w./-]+/g)) assert.ok(files.includes(match[0]),match[0]+' is missing');
  assert.doesNotMatch(html, /href="[^"]*-v-?\d+\.html"/);
});

test('current modules preserve existing storage identities', () => {
  for(const [p,pattern] of [
    ['split_and_bridge.html',/split-and-bridge-v2:/],
    ['waterworld-colonization.html',/waterworld-v2/],
    ['riemann-prime-numbers.html',/primes2\.quiz/],
    ['aikido.html',/aikido2\./],
    ['fisioterapia.html',/indexedDB.open\("fisio2"/]
  ]) assert.match(read(p),pattern,p);
});
