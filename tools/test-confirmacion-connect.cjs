const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
function fixture({session={},tables={},stripeStatus=200,dbError=null}={}){
 let handler;const calls=[];
 tables={gyms:[{id:1,stripe_account_id:'acct_gym'}],...tables};
 const db={from(table){let rows=tables[table]||[];const q={select(){return q},eq(k,v){rows=rows.filter(r=>r[k]===v);return q},order(){return q},limit(n){rows=rows.slice(0,n);return q},async maybeSingle(){return {data:rows[0]||null,error:dbError===table?{code:'TEST'}:null}}};return q}};
 const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/storefront-order-status/index.ts'),'utf8');
 vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;$/gm,'')),{
 Deno:{serve:f=>handler=f,env:{get:k=>k==='STRIPE_SECRET_KEY'?'fixture':undefined}},createClient:()=>db,
 URL,Response,AbortSignal,console:{error(){},warn(){}},fetch:async(url,options)=>{calls.push({url,headers:options.headers});return new Response(JSON.stringify({id:'cs_fixture',mode:'subscription',status:'complete',payment_status:'paid',subscription:'sub_1',amount_total:12550,...session}),{status:stripeStatus})}});
 return {calls,run:(token='')=>handler(new Request('https://fixture.test/?session_id=cs_fixture',{headers:{'x-portal-token':token}}))};
}
const member={stripe_checkout_session_id:'cs_fixture',stripe_subscription_id:'sub_1',stripe_account_id:'acct_gym',gym_id:1,cliente_id:11,amount_cents:12550};
test('La mensualidad consulta Stripe en la cuenta conectada del gimnasio',async()=>{
 const f=fixture({tables:{member_subscriptions:[member]}});const r=await f.run();assert.equal(r.status,200);assert.equal(f.calls[0].headers['Stripe-Account'],'acct_gym');assert.equal((await r.json()).paid,true);
});
for(const mode of ['subscription','payment'])test(mode+': completo sin liquidar nunca confirma dinero',async()=>{
 const f=fixture({session:{mode,payment_status:'unpaid'},tables:{pagos:[{stripe_session_id:'cs_fixture',gym_id:1,monto:125.50}]}});
 assert.equal((await (await f.run()).json()).paid,false);
});
test('Un link directo usa la sede del enlace y devuelve únicamente el socio por ID',async()=>{
 const f=fixture({session:{mode:'payment',metadata:{gym_id:'1'}},tables:{payment_links:[{session_id:'cs_fixture',gym_id:1}],gyms:[{id:1,stripe_account_id:'acct_gym'}],pagos:[{stripe_session_id:'cs_fixture',gym_id:1,cliente_id:12,cliente:'José Muñoz',monto:125.50}],clientes:[{id:11,gym_id:1,nombre:'José Muñoz',portal_token:'wrong'},{id:12,gym_id:1,nombre:'José Muñoz',portal_token:'correct'}]}});
 const body=await (await f.run('correct')).json();assert.equal(f.calls[0].headers['Stripe-Account'],'acct_gym');assert.match(body.cliente.portal_link,/token=correct$/);
});
test('Un pago histórico sin ID no entrega el portal de un homónimo',async()=>{
 const f=fixture({session:{mode:'payment'},tables:{pagos:[{stripe_session_id:'cs_fixture',gym_id:1,cliente:'José',monto:125.50}],clientes:[{id:11,gym_id:1,nombre:'José',portal_token:'wrong'}]}});
 const body=await (await f.run()).json();assert.equal(body.paid,true);assert.equal(body.cliente,null);
});
test('Una mensualidad no entrega el cliente asociado a otra sede',async()=>{
 const f=fixture({tables:{member_subscriptions:[member],clientes:[{id:11,gym_id:2,portal_token:'wrong'}]}});
 assert.equal((await (await f.run()).json()).cliente,null);
});
test('Una sesión vencida deja de esperar el pago',async()=>{
 const f=fixture({session:{status:'expired',payment_status:'unpaid'}});assert.equal((await (await f.run()).json()).status,'expired');
});
test('Un fallo de Stripe se distingue de una referencia inexistente',async()=>{
 const f=fixture({stripeStatus:503});assert.equal((await f.run()).status,503);
});
test('Un fallo al resolver la cuenta impide consultar Stripe con una cuenta equivocada',async()=>{
 const f=fixture({dbError:'member_subscriptions'});assert.equal((await f.run()).status,503);assert.equal(f.calls.length,0);
});
test('La metadata de otra sede no devuelve información de compra',async()=>{
 const f=fixture({session:{metadata:{gym_id:'2'}},tables:{member_subscriptions:[member]}});assert.equal((await f.run()).status,404);
});

for(const token of ['', 'token_ajeno'])test('La referencia de compra no revela el acceso del atleta: '+(token||'anónimo'),async()=>{
 const f=fixture({tables:{member_subscriptions:[member],clientes:[{id:11,gym_id:1,portal_token:'secreto_existente'}]}});
 const body=await (await f.run(token)).json();assert.equal(body.cliente.requires_login,true);assert.equal(body.cliente.portal_link,'https://myvelum.app/atleta');assert.ok(!JSON.stringify(body).includes('secreto_existente'));
});
test('El atleta autenticado conserva acceso exclusivamente a su ficha',async()=>{
 const f=fixture({tables:{member_subscriptions:[member],clientes:[{id:11,gym_id:1,portal_token:'prueba-ñ'}]}});
 const body=await (await f.run('prueba-ñ')).json();assert.equal(body.cliente.requires_login,false);assert.match(body.cliente.portal_link,/token=prueba-%C3%B1$/);
});
