import test from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from '../scripts/sqlite-adapter.mjs';
import worker from '../src/worker.js';
test('setup, tenant isolation, menu, checkout totals, duplicate confirmation, state changes and suspension',async()=>{
const DB=createDB(),SETUP_TOKEN='a'.repeat(64);
async function call(path,method='GET',data,cookie='',origin='https://test.example'){
 const r=await worker.fetch(new Request('https://test.example/api'+path,{method,headers:{'content-type':'application/json',cookie,origin},...(data!==undefined?{body:JSON.stringify(data)}:{})}),{DB,SETUP_TOKEN});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};
}
try{
 assert.equal((await call('/health')).data.setupRequired,true);
 assert.equal((await call('/setup','POST',{token:'wrong',username:'admin',password:'LongPassword!1234'})).status,403);
 const setup=await call('/setup','POST',{token:SETUP_TOKEN,username:'admin',password:'LongPassword!1234'});assert.equal(setup.status,200);const admin=setup.cookie;
 assert.equal((await call('/setup','POST',{token:SETUP_TOKEN,username:'second',password:'LongPassword!1234'})).status,409);
 assert.equal((await call('/restaurants')).status,401);
 assert.equal((await call('/restaurants','POST',{},admin,'https://evil.example')).status,403);
 const make=async(name,username)=>{const r=await call('/restaurants','POST',{name,slug:name.toLowerCase(),username,password:'RestaurantPassword!1234',delivery_fee:150},admin);assert.equal(r.status,201);return r.data.id;};
 const a=await make('Alpha','alpha'),b=await make('Bravo','bravo');
 const ra=await call('/login','POST',{username:'alpha',password:'RestaurantPassword!1234'});assert.equal(ra.status,200);const tenant=ra.cookie;
 assert.equal((await call('/restaurants','GET',undefined,tenant)).data.restaurants.length,1);
 assert.equal((await call('/restaurants/'+b+'/menu','GET',undefined,tenant)).status,404);
 assert.equal((await call('/restaurants','POST',{},tenant)).status,403);
 const p=await call('/restaurants/'+a+'/menu','POST',{name:'Burger',category:'Main',price:450},tenant);assert.equal(p.status,201);
 const q=await call('/restaurants/'+b+'/menu','POST',{name:'Pizza',category:'Main',price:900},admin);assert.equal(q.status,201);
 assert.equal((await call('/restaurants/'+a+'/menu/'+q.data.id,'PATCH',{price:1},tenant)).status,404);
 assert.equal((await call('/restaurants/'+a+'/menu','POST',{name:'Wrong',category:'Main',price:-5},tenant)).status,400);
 const sim=message=>call('/restaurants/'+a+'/simulator','POST',{message},tenant);
 assert.match((await sim('MENU')).data.reply,/Burger/);
 assert.doesNotMatch((await sim('MENU')).data.reply,/Pizza/);
 for(const msg of ['ADD 1 2','CHECKOUT','DELIVERY','Fictional test address','Test Customer']) assert.equal((await sim(msg)).status,200);
 const confirmed=await sim('CONFIRM');assert.equal(confirmed.status,200,JSON.stringify(confirmed));assert.match(confirmed.data.reply,/1,050/);
 await sim('CONFIRM');
 const orders=(await call('/restaurants/'+a+'/orders','GET',undefined,tenant)).data.orders;assert.equal(orders.length,1);assert.equal(orders[0].subtotal,900);assert.equal(orders[0].total,1050);assert.equal(orders[0].source,'simulator');
 assert.equal((await call('/restaurants/'+b+'/orders','GET',undefined,admin)).data.orders.length,0);
 assert.equal((await call('/restaurants/'+a+'/orders/'+orders[0].id,'PATCH',{status:'completed'},tenant)).status,409);
 for(const status of ['accepted','preparing','ready','completed'])assert.equal((await call('/restaurants/'+a+'/orders/'+orders[0].id,'PATCH',{status},tenant)).status,200);
 assert.equal((await call('/restaurants/'+a,'PATCH',{active:false},tenant)).status,403);
 assert.equal((await call('/restaurants/'+a,'PATCH',{active:false},admin)).status,200);
 assert.equal((await call('/me','GET',undefined,tenant)).status,401);
 assert.equal((await call('/login','POST',{username:'alpha',password:'RestaurantPassword!1234'})).status,401);
 assert.equal((await call('/logout','POST',{},admin)).status,200);
 assert.equal((await call('/me','GET',undefined,admin)).status,401);
}finally{DB.close();}
});
