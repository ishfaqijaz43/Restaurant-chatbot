// Test-only official Meta WhatsApp Cloud API adapter. No unsolicited sends or templates.
const enc=new TextEncoder(), time=()=>Math.floor(Date.now()/1000);
const sql=(db,s,...args)=>db.prepare(s).bind(...args);
const first=(db,s,...args)=>sql(db,s,...args).first();
const run=(db,s,...args)=>sql(db,s,...args).run();
const reply=(message,status=200)=>new Response(message,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const digits=v=>typeof v==='string'&&/^\d{5,30}$/.test(v);
const phone=v=>typeof v==='string'&&/^\d{7,15}$/.test(v);
const month=()=>new Date().toISOString().slice(0,7);
const CAP=100;
function settings(env){
 const recipients=String(env.WA_TEST_RECIPIENTS||'').split(',').map(x=>x.trim()).filter(Boolean);
 const valid=env.WA_TEST_ENABLED==='true'&&digits(env.WA_TEST_PHONE_NUMBER_ID)&&typeof env.WA_TEST_RESTAURANT_SLUG==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(env.WA_TEST_RESTAURANT_SLUG)&&typeof env.WA_ACCESS_TOKEN==='string'&&env.WA_ACCESS_TOKEN.length>=20&&typeof env.WA_APP_SECRET==='string'&&env.WA_APP_SECRET.length>=16&&typeof env.WA_VERIFY_TOKEN==='string'&&env.WA_VERIFY_TOKEN.length>=32&&/^v\d+\.\d+$/.test(env.WA_GRAPH_VERSION||'')&&recipients.length>=1&&recipients.length<=5&&recipients.every(phone);
 return valid?{phoneId:env.WA_TEST_PHONE_NUMBER_ID,slug:env.WA_TEST_RESTAURANT_SLUG,recipients:new Set(recipients),version:env.WA_GRAPH_VERSION,accessToken:env.WA_ACCESS_TOKEN}:null;
}
export const testConfigured=env=>Boolean(settings(env));
async function constantEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length>256)return false;
 const key=await crypto.subtle.importKey('raw',enc.encode(b),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const tag=await crypto.subtle.sign('HMAC',key,enc.encode(b));
 return crypto.subtle.verify('HMAC',key,tag,enc.encode(a));
}
async function boundedBytes(req,max=128*1024){
 const reader=req.body?.getReader();if(!reader)return null;
 let size=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();return null;}parts.push(value);}
 const body=new Uint8Array(size);let offset=0;for(const p of parts){body.set(p,offset);offset+=p.length;}return body;
}
async function signatureOK(bytes,header,secret){
 if(typeof secret!=='string'||secret.length<16||!/^sha256=[0-9a-f]{64}$/i.test(header||''))return false;
 const sig=Uint8Array.from(header.slice(7).match(/../g),x=>parseInt(x,16));
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return await crypto.subtle.verify('HMAC',key,sig,bytes);
}
async function mark(db,c,m,status){await run(db,'UPDATE wa_inbox SET status=? WHERE phone_number_id=? AND message_id=?',status,c.phoneId,m.id);}
async function notifyMeta(c,to,message,fetcher){
 const result=await fetcher('https://graph.facebook.com/'+c.version+'/'+c.phoneId+'/messages',{method:'POST',headers:{Authorization:'Bearer '+c.accessToken,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to,type:'text',text:{preview_url:false,body:message.slice(0,4000)}}),signal:AbortSignal.timeout(10000)});
 // Never log token, contact, or response body.
 if(!result.ok){console.error(JSON.stringify({event:'wa_test_send_rejected',status:result.status}));return false;}
 return true;
}
async function handleMessage(env,c,m,process,fetcher){
 const db=env.DB;if(!m||typeof m.id!=='string'||m.id.length<1||m.id.length>256||!phone(m.from)||!c.recipients.has(m.from))return;
 if(m.type!=='text'||typeof m.text?.body!=='string'||!m.text.body.trim()||m.text.body.length>250)return;
 const stamp=Number(m.timestamp);if(!Number.isSafeInteger(stamp)||stamp<time()-23*3600||stamp>time()+300)return;
 const restaurant=await first(db,'SELECT * FROM restaurants WHERE slug=? AND active=1',c.slug);if(!restaurant)return;
 // A per-customer lease serializes orders. If busy, ask Meta to retry the event.
 const lockToken=crypto.randomUUID(),timestamp=time();
 const lock=await first(db,`INSERT INTO wa_locks(phone_number_id,customer_id,token,expires_at) VALUES(?,?,?,?) ON CONFLICT(phone_number_id,customer_id) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at WHERE expires_at<? RETURNING token`,c.phoneId,m.from,lockToken,timestamp+120,timestamp);
 if(!lock)return 'retry';
 try{
   // At-most-once reply attempt: duplicate delivery or ambiguous sends are never resent.
   const claimed=await first(db,`INSERT INTO wa_inbox(phone_number_id,message_id,status,received_at) VALUES(?,?,'processing',?) ON CONFLICT(phone_number_id,message_id) DO NOTHING RETURNING message_id`,c.phoneId,m.id,timestamp);
   if(!claimed)return;
   const reserved=await first(db,`INSERT INTO wa_usage(phone_number_id,month,reserved) VALUES(?,?,1) ON CONFLICT(phone_number_id,month) DO UPDATE SET reserved=reserved+1 WHERE reserved<? RETURNING reserved`,c.phoneId,month(),CAP);
   if(!reserved){await mark(db,c,m,'quota');return;}
   try{
     const response=await process(db,restaurant,m.text.body.trim(),{phoneId:c.phoneId,customerId:m.from});
     const delivered=await notifyMeta(c,m.from,response.reply,fetcher);
     await mark(db,c,m,delivered?'replied':'failed');
   }catch(e){await mark(db,c,m,'failed');console.error(JSON.stringify({event:'wa_test_processing_failed',error:e.name||'Error'}));}
 }finally{await run(db,'DELETE FROM wa_locks WHERE phone_number_id=? AND customer_id=? AND token=?',c.phoneId,m.from,lockToken);}
}
export async function whatsappWebhook(req,env,process,fetcher=fetch){
 const url=new URL(req.url);
 if(req.method==='GET'){
   const mode=url.searchParams.get('hub.mode'), token=url.searchParams.get('hub.verify_token'), challenge=url.searchParams.get('hub.challenge');
   if(mode!=='subscribe'||typeof env.WA_VERIFY_TOKEN!=='string'||env.WA_VERIFY_TOKEN.length<32||!challenge||challenge.length>200||!await constantEqual(token,env.WA_VERIFY_TOKEN))return reply('Forbidden',403);
   return reply(challenge);
 }
 if(req.method!=='POST')return reply('Method not allowed',405);
 const bytes=await boundedBytes(req);if(!bytes)return reply('Invalid or oversized body',413);
 if(!await signatureOK(bytes,req.headers.get('x-hub-signature-256'),env.WA_APP_SECRET))return reply('Forbidden',403);
 let data;try{data=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply('Invalid JSON',400);}
 // Ignore valid status-only and unknown test events without sending messages.
 const c=settings(env);if(!c||data?.object!=='whatsapp_business_account'||!Array.isArray(data.entry))return reply('OK');
 let retry=false;
 for(const entry of data.entry){if(!Array.isArray(entry?.changes))continue;for(const change of entry.changes){const v=change?.value;if(change?.field!=='messages'||v?.metadata?.phone_number_id!==c.phoneId||!Array.isArray(v.messages))continue;for(const m of v.messages){if(await handleMessage(env,c,m,process,fetcher)==='retry')retry=true;}}}
 return retry?reply('Retry',503):reply('OK');
}
export async function whatsappStatus(env){
 const c=settings(env);if(!c)return {configured:false,mode:'disabled',cap:CAP,reserved:0};
 const restaurant=await first(env.DB,'SELECT name,active FROM restaurants WHERE slug=?',c.slug);
 const usage=await first(env.DB,'SELECT reserved FROM wa_usage WHERE phone_number_id=? AND month=?',c.phoneId,month());
 const recent=await sql(env.DB,'SELECT status,received_at FROM wa_inbox WHERE phone_number_id=? ORDER BY received_at DESC, rowid DESC LIMIT 8',c.phoneId).all();
 return {configured:true,mode:'test-only',restaurant:restaurant?.name||null,restaurantActive:Boolean(restaurant?.active),cap:CAP,reserved:usage?.reserved||0,recent:recent.results};
}
