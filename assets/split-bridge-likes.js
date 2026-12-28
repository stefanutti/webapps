(() => {
  'use strict';
  const button=document.getElementById('likeSupport');
  if(!button)return;
  const count=document.getElementById('likeCount'),status=document.getElementById('likeStatus');
  const key='split-and-bridge:likes:v1', endpoint='/api/likes';
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const parse=raw=>{try{const s=JSON.parse(raw);return s&&UUID.test(s.id)&&typeof s.liked==='boolean'?s:null;}catch{return null;}};
  let saved=null,total=null,busy=false;
  try{saved=parse(localStorage.getItem(key));}catch{}
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify(saved));}catch{}};
  const render=(error='')=>{
    const liked=!!saved?.liked,label=liked?'Remove your like':'Like Split & Bridge';
    button.setAttribute('aria-pressed',String(liked));
    button.setAttribute('aria-busy',String(busy));
    button.disabled=busy;
    count.textContent=total===null?'—':String(total);
    button.title=error||label+' (one vote per browser)';
    button.setAttribute('aria-label',label+(total===null?'':', '+total+' likes')+(error?', '+error:''));
    status.textContent=error||(total===null?'':total+' likes');
  };
  async function request(options){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
    try{
      const response=await fetch(endpoint,{...options,signal:controller.signal});
      if(!response.ok)throw new Error('Like service unavailable');
      const data=await response.json();
      if(!Number.isSafeInteger(data.count)||data.count<0)throw new Error('Invalid count');
      return data;
    }finally{clearTimeout(timer);}
  }
  async function refresh(){
    if(busy)return;
    busy=true;render();
    try{total=(await request({method:'GET'})).count;busy=false;render();}
    catch{busy=false;render('Likes temporarily unavailable. Click to retry.');}
  }
  button.addEventListener('click',async()=>{
    if(busy)return;
    try{
      // Re-read shared browser state before voting; create an ID only on a click.
      try{saved=parse(localStorage.getItem(key))||saved;}catch{}
      if(!saved){saved={id:crypto.randomUUID(),liked:false};persist();}
      const wanted=!saved.liked;
      busy=true;render();
      const data=await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:saved.id,liked:wanted})});
      if(data.liked!==wanted)throw new Error('Unconfirmed like');
      saved.liked=data.liked;persist();total=data.count;busy=false;render();
    }catch{busy=false;render('Could not save your like. Please try again.');}
  });
  addEventListener('storage',e=>{if(e.key===key&&!busy){saved=parse(e.newValue);render();refresh();}});
  refresh();
})();
