// Storage-independent like service. A store provides read() and compareAndSwap().
const { createHash } = require('node:crypto');

const MAX_LIKES = 10000;
const MONTHLY_WRITES = 1500; // keep room in Hobby's shared 2,000-operation allowance
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH = /^[0-9a-f]{64}$/;
class LikesError extends Error {
  constructor(status, message){ super(message); this.status=status; }
}
const empty = () => ({version:1, voters:[], month:'', writes:0});
function validate(state){
  if (!state || state.version!==1 || !Array.isArray(state.voters) ||
      state.voters.length>MAX_LIKES || !state.voters.every(v=>typeof v==='string'&&HASH.test(v)) ||
      new Set(state.voters).size!==state.voters.length || typeof state.month!=='string' ||
      (state.month!==''&&!/^\d{4}-\d{2}$/.test(state.month)) ||
      !Number.isSafeInteger(state.writes) || state.writes<0 || state.writes>MONTHLY_WRITES)
    throw new LikesError(503,'Likes temporarily unavailable');
  return state;
}
function voterHash(id){
  if(typeof id!=='string'||!UUID.test(id))throw new LikesError(400,'Invalid like request');
  return createHash('sha256').update('split-and-bridge:likes:v1:'+id.toLowerCase()).digest('hex');
}
function createLikes(store,{clock=()=>new Date(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  async function current(){
    const snapshot=await store.read();
    return snapshot===null ? {state:empty(),revision:null} :
      {state:validate(snapshot.state),revision:snapshot.revision};
  }
  return {
    async count(){ const {state}=await current();return {count:state.voters.length}; },
    async set(id,liked){
      const hash=voterHash(id);
      if(typeof liked!=='boolean')throw new LikesError(400,'Invalid like request');
      // Retry against a fresh snapshot after a failed conditional write.
      for(let attempt=0;attempt<5;attempt++){
        const {state,revision}=await current(), already=state.voters.includes(hash);
        if(already===liked)return {count:state.voters.length,liked:already};
        const month=clock().toISOString().slice(0,7),writes=state.month===month?state.writes:0;
        if(writes>=MONTHLY_WRITES || (liked&&state.voters.length>=MAX_LIKES))
          throw new LikesError(429,'Like storage limit reached; try again later');
        const voters=liked?[...state.voters,hash]:state.voters.filter(v=>v!==hash);
        if(await store.compareAndSwap(revision,{version:1,voters,month,writes:writes+1}))
          return {count:voters.length,liked};
        await pause(25*(attempt+1)+Math.floor(Math.random()*25));
      }
      throw new LikesError(503,'Please try again');
    }
  };
}
module.exports={createLikes,LikesError,MAX_LIKES,MONTHLY_WRITES};
