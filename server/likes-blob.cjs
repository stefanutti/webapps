// The only Vercel-specific component. No credentials in source or browser code.
function createBlobStore({sdk,pathname}){
  return {
    async read(){
      // Private consistent reads bypass the CDN cache. The ETag refers to
      // exactly these bytes, not a separately fetched metadata version.
      const result=await sdk.get(pathname,{access:'private',useCache:false});
      if(result===null)return null;
      if(result.statusCode!==200 || !result.stream || !result.blob?.etag)throw new Error('Unreadable like storage');
      // Refuse oversized or malformed data rather than resetting it.
      if(result.blob.size>1000000)throw new Error('Like storage too large');
      const state=JSON.parse(await new Response(result.stream).text());
      return {state,revision:result.blob.etag};
    },
    async compareAndSwap(revision,state){
      try{
        await sdk.put(pathname,JSON.stringify(state),{
          access:'private',contentType:'application/json',addRandomSuffix:false,
          allowOverwrite:revision!==null,
          ...(revision===null?{}:{ifMatch:revision})
        });
        return true;
      }catch(error){
        if(error instanceof sdk.BlobPreconditionFailedError)return false;
        // Creation race: existing-object errors have historically used
        // BlobError. Re-read only on an initial creation attempt; never
        // overwrite an existing object without an ETag.
        if(revision===null && await this.read()!==null)return false;
        throw error;
      }
    }
  };
}
module.exports={createBlobStore};
