const { createLikes, LikesError }=require('../server/likes.cjs');
const { createBlobStore }=require('../server/likes-blob.cjs');

const productionPath='split-and-bridge/likes-v1.json';
const previewPath='split-and-bridge/preview-likes-v1.json';

function createHandler(service,{allowHttp=false}={}){
  return async function handler(req,res){
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    const send=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body));};
    try {
      if(req.method==='GET'){
        const data=await service.count();
        // A short public CDN cache limits reads; POST always returns the
        // freshly committed count and is never cached.
        res.setHeader('Cache-Control','public, max-age=0, s-maxage=30, stale-while-revalidate=30');
        return send(200,data);
      }
      if(req.method!=='POST'){
        res.setHeader('Allow','GET, POST');return send(405,{error:'Method not allowed'});
      }
      const origin=req.headers.origin,host=req.headers.host;
      let sameOrigin=false;
      try{const u=new URL(origin);sameOrigin=u.host===host&&(u.protocol==='https:'||allowHttp&&u.protocol==='http:');}catch{}
      // Some browsers/proxies omit Origin on same-origin requests. Fetch
      // Metadata is a browser-controlled fallback; never accept an explicit
      // mismatched origin or a cross-site request.
      const site=req.headers['sec-fetch-site'];
      if(site==='cross-site' || !(sameOrigin || (!origin&&site==='same-origin')))return send(403,{error:'Forbidden'});
      if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return send(415,{error:'JSON required'});
      if(Number(req.headers['content-length']||0)>512)return send(413,{error:'Request too large'});
      let body;try{body=req.body;}catch{return send(400,{error:'Invalid JSON'});}
      if(typeof body==='string'){
        if(Buffer.byteLength(body)>512)return send(413,{error:'Request too large'});
        try{body=JSON.parse(body);}catch{return send(400,{error:'Invalid JSON'});}
      }
      if(!body || typeof body!=='object' || Array.isArray(body) ||
         Object.keys(body).sort().join(',')!=='id,liked' || typeof body.id!=='string' ||
         body.id.length!==36 || typeof body.liked!=='boolean')return send(400,{error:'Invalid like request'});
      return send(200,await service.set(body.id,body.liked));
    } catch(error) {
      // Do not leak credentials, storage paths, or request identifiers.
      return send(error instanceof LikesError?error.status:503,
        {error:error instanceof LikesError?error.message:'Likes temporarily unavailable'});
    }
  };
}
let handler;
module.exports=async function likes(req,res){
  if(!handler){
    const sdk=await import('@vercel/blob');
    const pathname=process.env.VERCEL_ENV==='production'?productionPath:previewPath;
    // SDK authenticates via the project's BLOB_STORE_ID + VERCEL_OIDC_TOKEN.
    handler=createHandler(createLikes(createBlobStore({sdk,pathname})));
  }
  return handler(req,res);
};
module.exports.createHandler=createHandler;
