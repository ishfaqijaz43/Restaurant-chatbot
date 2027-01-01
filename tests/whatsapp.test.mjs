import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createDB} from '../scripts/sqlite-adapter.mjs';
import worker from '../src/worker.js';
test('signed WhatsApp test events, routing, idempotency, customer isolation, order and cap',async()=>{
 const DB=createDB();
 const env={DB,SETUP_TOKEN:'a'.repeat(64),WA_TEST_ENABLED:'true',WA_TEST_PHONE_NUMBER_ID:'1234567890',WA_TEST_RESTAURANT_SLUG:'alpha',WA_TEST_RECIPIENTS:'923001234567,923001234568',WA_GRAPH_VERSION:'v99.0',WA_ACCESS_TOKEN:'fake-access-token-for-unit-test-only',WA_APP_SECRET:'fake-app-secret-for-unit-test-only',WA_VERIFY_TOKEN:'b'.repeat(64)};
 const url='https://test.example';
 const originalFetch=globalThis.fetch;let outgoing=[];
 globalThis.fetch=async (u,options)=>{assert.equal(u,'https://graph.facebook.com/v99.0/1234567890/messages');assert.equal(options.headers.Authorization,'Bearer '+env.WA_ACCESS_TOKEN);outgoing.push(JSON.parse(options.body));return Response.json({messages:[{id:'fake-message'}]});};
 async function api(path,method='GET',data,cookie=''){const res=await worker.fetch(new Request(url+'/api'+path,{method,headers:{'content-type':'application/json',cookie,origin:url},...(data!==undefined?{body:JSON.stringify(data)}:{})}),env);return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]||''};}
 let i=0;
 const event=(text,overrides={})=>({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:overrides.phoneId||env.WA_TEST_PHONE_NUMBER_ID},messages:[{id:overrides.id||'wamid.test.'+(++i),from:overrides.from||'923001234567',timestamp:String(overrides.timestamp??Math.floor(Date.now()/1000)),type:'text',text:{body:text}}]}}]}]});
 async function send(e,valid=true){const body=JSON.stringify(e);const sig=createHmac('sha256',valid?env.WA_APP_SECRET:'wrongkey').update(body).digest('hex');const res=await worker.fetch(new Request(url+'/webhooks/whatsapp',{method:'POST',headers:{'x-hub-signature-256':'sha256='+sig,'content-type':'application/json'},body}),env);assert.equal(res.status,valid?200:403);return res;}
 try{
  const setup=await api('/setup','POST',{token:env.SETUP_TOKEN,username:'admin',password:'PrivateAdminPassword!123'});assert.equal(setup.status,200);
  const admin=setup.cookie;
  const alpha=await api('/restaurants','POST',{name:'Alpha',slug:'alpha',username:'alpha',password:'PrivateRestaurantPass!123',delivery_fee:150},admin);
  const beta=await api('/restaurants','POST',{name:'Beta',slug:'beta',username:'beta',password:'PrivateRestaurantPass!123',delivery_fee:0},admin);
  assert.equal(alpha.status,201);assert.equal(beta.status,201);
  const aid=alpha.data.id,bid=beta.data.id;
  await api('/restaurants/'+aid+'/menu','POST',{name:'Burger',category:'Main',price:450},admin);
  await api('/restaurants/'+bid+'/menu','POST',{name:'Pizza',category:'Main',price:1000},admin);
  const good=await worker.fetch(new Request(url+'/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=12345&hub.verify_token='+env.WA_VERIFY_TOKEN),env);assert.equal(good.status,200);assert.equal(await good.text(),'12345');
  assert.equal((await worker.fetch(new Request(url+'/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=42&hub.verify_token=no'),env)).status,403);
  await send(event('MENU'),false);
  await send(event('MENU',{phoneId:'9999999999'}));
  await send(event('MENU',{from:'923001234569'}));
  await send(event('MENU',{timestamp:Math.floor(Date.now()/1000)-24*3600}));
  assert.equal(outgoing.length,0);
  const stages=await DB.prepare('SELECT stage,total FROM wa_diagnostics').all();
  const counts=Object.fromEntries(stages.results.map(row=>[row.stage,row.total]));
  assert.equal(counts.signature_verified,3);
  assert.equal(counts.phone_number_id_mismatch,1);
  assert.equal(counts.sender_not_allowlisted,1);
  assert.equal(counts.timestamp_out_of_range,1);
  assert.equal(counts.signature_rejected,undefined);
  env.WA_TEST_ENABLED='false';await send(event('MENU'));assert.equal(outgoing.length,0);env.WA_TEST_ENABLED='true';
  const m=event('MENU');await send(m);await send(m);assert.equal(outgoing.length,1);
  assert.match(outgoing[0].text.body,/Burger/);assert.doesNotMatch(outgoing[0].text.body,/Pizza/);
  await send(event('ADD 1 2'));
  await send(event('CART',{from:'923001234568'}));assert.match(outgoing.at(-1).text.body,/empty/);
  for(const msg of ['CHECKOUT','DELIVERY','Fake address','Test Customer'])await send(event(msg));
  const confirm=event('CONFIRM');await send(confirm);await send(confirm);
  assert.match(outgoing.at(-1).text.body,/1,050/);
  const orders=await api('/restaurants/'+aid+'/orders','GET',undefined,admin);
  assert.equal(orders.data.orders.length,1);assert.equal(orders.data.orders[0].source,'whatsapp-test');assert.equal(orders.data.orders[0].total,1050);
  assert.equal((await api('/restaurants/'+bid+'/orders','GET',undefined,admin)).data.orders.length,0);
  const status=await api('/whatsapp/status','GET',undefined,admin);assert.equal(status.data.configured,true);assert.equal(status.data.reserved,outgoing.length);
  await DB.prepare('UPDATE wa_usage SET reserved=100').bind().run();const before=outgoing.length;await send(event('MENU'));assert.equal(outgoing.length,before);
  const ended=await api('/whatsapp/status','GET',undefined,admin);assert.equal(ended.data.reserved,100);assert.ok(ended.data.recent.some(x=>x.status==='quota'));
 }finally{globalThis.fetch=originalFetch;DB.close();}
});
