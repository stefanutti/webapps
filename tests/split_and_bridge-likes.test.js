const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createLikes,MONTHLY_WRITES}=require('../server/likes.cjs');
const {createBlobStore}=require('../server/likes-blob.cjs');
const {createHandler}=require('../api/likes.js');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','split_and_bridge.html'),'utf8');

function fakeStore(initial=null){
  let state=initial,revision=0,writes=0;
  return {
    async read(){return state===null?null:{state:structuredClone(state),revision:String(revision)};},
    async compareAndSwap(old,next){
      if(old!==(state===null?null:String(revision)))return false;
      state=structuredClone(next);revision++;writes++;return true;
    },
    inspect:()=>({state,writes})
  };
}
const opts={pause:async()=>{},clock:()=>new Date('2026-12-28T00:00:00Z')};

test('like/unlike is persistent and idempotent, and stores only opaque hashes',async()=>{
  const store=fakeStore(),service=createLikes(store,opts),a=randomUUID(),b=randomUUID();
  assert.deepEqual(await service.count(),{count:0});
  assert.equal(store.inspect().writes,0);
  assert.deepEqual(await service.set(a,true),{count:1,liked:true});
  assert.deepEqual(await service.set(a,true),{count:1,liked:true});
  assert.equal(store.inspect().writes,1);
  assert.deepEqual(await createLikes(store,opts).set(b,true),{count:2,liked:true});
  assert.equal(JSON.stringify(store.inspect().state).includes(a),false);
  assert.deepEqual(await service.set(a,false),{count:1,liked:false});
  assert.deepEqual(await service.set(a,false),{count:1,liked:false});
  assert.equal(store.inspect().writes,3);
  assert.deepEqual(await createLikes(store,opts).count(),{count:1});
});
test('parallel first votes retry a lost CAS, including simultaneous duplicate votes',async()=>{
  const store=fakeStore(),service=createLikes(store,opts),a=randomUUID(),b=randomUUID(),c=randomUUID();
  const results=await Promise.all([service.set(a,true), service.set(b,true),service.set(a,true), service.set(c,true)]);
  assert(results.every(x=>x.liked===true));
  assert.deepEqual(await service.count(),{count:3});
  assert.equal(store.inspect().writes,3);
});
test('corrupt data, malformed voter IDs, and a monthly cap cannot reset or corrupt the counter',async()=>{
  const bad=fakeStore({version:1,voters:['invalid'],month:'',writes:0});
  await assert.rejects(createLikes(bad,opts).count(),e=>e.status===503);
  await assert.rejects(createLikes(bad,opts).set(randomUUID(),true),e=>e.status===503);
  assert.equal(bad.inspect().writes,0);
  const store=fakeStore({version:1,voters:[],month:'2026-12',writes:MONTHLY_WRITES});
  await assert.rejects(createLikes(store,opts).set(randomUUID(),true),e=>e.status===429);
  await assert.rejects(createLikes(store,opts).set('invalid',true),e=>e.status===400);
  const next=createLikes(store,{clock:()=>new Date('2027-01-01T00:00:00Z')});
  assert.deepEqual(await next.set(randomUUID(),true),{count:1,liked:true});
  assert.equal(store.inspect().state.writes,1);
});
test('Vercel adapter uses private consistent reads, exact ETags, and create-only first write',async()=>{
  class Conflict extends Error{}
  let data=null,rev=0;
  const calls=[];
  const sdk={
    BlobPreconditionFailedError:Conflict,
    async get(p,o){calls.push(['get',p,o]);return data===null?null:{statusCode:200,stream:new Response(JSON.stringify(data)).body,blob:{etag:'e'+rev,size:128}};},
    async put(p,body,o){calls.push(['put',p,o]);if(data!==null&&(!o.allowOverwrite||o.ifMatch!=='e'+rev))throw new Conflict();data=JSON.parse(body);rev++;}
  };
  const store=createBlobStore({sdk,pathname:'test/likes.json'}),service=createLikes(store,opts);
  await service.set(randomUUID(),true);await service.set(randomUUID(),true);
  const writes=calls.filter(c=>c[0]==='put');
  assert.equal(writes[0][2].allowOverwrite,false);assert.equal(writes[0][2].ifMatch,undefined);
  assert.equal(writes[1][2].allowOverwrite,true);assert.equal(writes[1][2].ifMatch,'e1');
  assert(calls.filter(c=>c[0]==='get').every(c=>c[2].access==='private'&&c[2].useCache===false));
  assert(writes.every(c=>c[2].access==='private'&&!c[2].addRandomSuffix));
  assert.equal(await store.compareAndSwap('stale',data),false);
});
function request(handler,method,body,headers={}){
  return new Promise(resolve=>{
    const out={headers:{},setHeader(k,v){this.headers[k]=v;},end(raw){resolve({status:this.statusCode,headers:this.headers,body:JSON.parse(raw)});}};
    handler({method,body,headers:{host:'example.test',origin:'https://example.test','content-type':'application/json',...headers}},out);
  });
}
test('HTTP endpoint only exposes totals and refuses malformed/cross-origin writes',async()=>{
  const store=fakeStore(),handler=createHandler(createLikes(store,opts)),id=randomUUID();
  const first=await request(handler,'GET');assert.deepEqual(first.body,{count:0});assert.match(first.headers['Cache-Control'],/s-maxage=30/);
  assert.equal((await request(handler,'PATCH')).status,405);
  assert.equal((await request(handler,'POST',{id,liked:true},{origin:'https://attacker.test'})).status,403);
  assert.equal((await request(handler,'POST',{id,liked:true},{origin:undefined})).status,403);
  assert.equal((await request(handler,'POST',{id,liked:true},{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await request(handler,'POST',{id,liked:true},{'content-type':'text/plain'})).status,415);
  assert.equal((await request(handler,'POST',{id,liked:true},{'content-length':'999'})).status,413);
  assert.equal((await request(handler,'POST',{id,liked:true,count:100})).status,400);
  assert.equal((await request(handler,'POST','bad json')).status,400);
  assert.equal(store.inspect().writes,0);
  const vote=await request(handler,'POST',{id,liked:true},{origin:undefined,'sec-fetch-site':'same-origin'});assert.deepEqual(vote.body,{count:1,liked:true});assert.equal(vote.headers['Cache-Control'],'no-store');
  assert.deepEqual((await request(handler,'GET')).body,{count:1});
});
test('unavailable storage is an error, not a fake reset to zero',async()=>{
  const handler=createHandler(createLikes({read:async()=>{throw new Error('private credential must never leak');}}));
  const result=await request(handler,'GET');
  assert.equal(result.status,503);assert.equal(result.headers['Cache-Control'],'no-store');assert.deepEqual(result.body,{error:'Likes temporarily unavailable'});
});
test('Like is a non-tab button after Coffee and uses only the local API',()=>{
  const nav=html.slice(html.indexOf('<div id="workspaceNav">'),html.indexOf('<div id="panelHeader">'));
  assert.equal((nav.match(/role="tab"/g)||[]).length,5);
  assert(nav.indexOf('id="coffeeSupport"')<nav.indexOf('id="likeSupport"'));
  assert.match(nav,/id="likeSupport" type="button" aria-pressed="false"/);
  assert.match(html,/src="\/assets\/split-bridge-likes.js"/);
  const script=fs.readFileSync(path.join(__dirname,'..','assets','split-bridge-likes.js'),'utf8');
  assert.match(script,/endpoint='\/api\/likes'/);assert.doesNotMatch(script,/BLOB_STORE_ID|READ_WRITE_TOKEN|VERCEL_OIDC_TOKEN/);
});
