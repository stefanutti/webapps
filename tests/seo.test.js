const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const base = 'https://stefanutti.vercel.app';
const apps = [
  'waterworld-colonization-v2.html', 'split_and_bridge-v2.html',
  'riemann-prime-numbers-v2.html', 'big-o-simulator-v1.html',
  'aikido-v2.html', 'fisioterapia-v2.html',
];
const canonical = new Map([
  ...['index.html', 'index-v1.html', 'index-v2.html'].map(p => [p, base + '/']),
  ...apps.map(p => [p, base + '/' + p]),
  ...apps.filter(p => p.endsWith('-v2.html')).map(p => [p.replace('-v2.html', '-v1.html'), base + '/' + p]),
]);
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const head = p => read(p).match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)[1];
const value = (h, name, key='name') => h.match(new RegExp('<meta '+key+'="'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'" content="([^"]*)"','i'))?.[1];

test('every HTML release has unique descriptive metadata, a canonical URL and a local social preview', () => {
  const experimental = 'split_and_bridge-v-3.html';
  const pages = fs.readdirSync(root).filter(p => p.endsWith('.html') && p !== experimental).sort();
  const experimentalHead = head(experimental);
  assert.match(value(experimentalHead,'robots'), /noindex/);
  assert.match(experimentalHead, /<link rel="canonical" href="https:\/\/stefanutti\.vercel\.app\/split_and_bridge-v2\.html">/);
  for (const p of ['index.html','index-v1.html','index-v2.html','sitemap.xml']) {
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
    assert.doesNotMatch(value(h,'robots') || '', /noindex|nofollow/i,p);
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
  assert.equal(graph.find(x=>x['@type']==='ItemList').itemListElement.length,apps.length);
  for (const p of apps) {
    const app = data(p).find(x=>x['@type']==='WebApplication');
    assert.ok(app,p); assert.equal(app.url,canonical.get(p),p);
    assert.equal(app.isAccessibleForFree,true,p); assert.equal(app.offers.price,'0',p);
    assert.equal(app.aggregateRating,undefined,p); assert.equal(app.review,undefined,p);
  }
});
