const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/velum-member-subscription/index.ts'),'utf8').replace(/^import .*;$/gm,'');
async function createLink(site){
 let handler;const requests=[];
 const tables={clientes:{id:11,email:'qa@example.test'},packages:{id:7,gym_id:1,is_active:true,billing_type:'recurring',price_mxn:125.50,name:'Mensualidad Peña'},gyms:{id:1,stripe_account_id:'acct_fixture',stripe_charges_enabled:true,nombre:'Muñoz'}};
 const db={from(table){const q={select(){return q},eq(){return q},is(){return q},not(){return q},order(){return q},limit(){return q},maybeSingle:async()=>({data:tables[table]||null}),insert:async()=>({error:null})};return q}};
 vm.runInNewContext(stripTypeScriptTypes(source),{Deno:{serve:f=>handler=f,env:{get:k=>k==='SITE_URL'?site:'fixture'}},createClient:()=>db,verifyPanelSession:async()=>({gym_id:1,app_rol:'admin'}),URL,URLSearchParams,Response,console,fetch:async(url,options)=>{requests.push({url,options});return new Response(JSON.stringify({id:'cs_fixture',url:'https://checkout.stripe.com/fixture'}))}});
 const r=await handler(new Request('https://fixture.test',{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify({action:'create_link',package_id:7,cliente_id:11,customer:{email:'qa@example.test'},success_url:'https://attacker.example',return_to:'https://attacker.example',SITE_URL:'https://attacker.example'})}));
 assert.equal(r.status,200);assert.equal(requests.length,1);assert.equal(requests[0].options.headers['Stripe-Account'],'acct_fixture');
 return new URLSearchParams(requests[0].options.body);
}
for(const [site,origin] of [[undefined,'https://myvelum.app'],['https://qa.example.test','https://qa.example.test'],['https://qa.example.test/subpath?x=1#fragment','https://qa.example.test']])test('Mensualidad usa origen configurado y descarta retorno del visitante: '+String(site),async()=>{
 const body=await createLink(site);assert.equal(body.get('success_url'),origin+'/storefront-success?session_id={CHECKOUT_SESSION_ID}');assert.equal(body.get('cancel_url'),origin);assert.equal(body.get('line_items[0][price_data][currency]'),'mxn');assert.equal(body.get('line_items[0][price_data][unit_amount]'),'12550');
});
