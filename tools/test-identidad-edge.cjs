const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module'),{createHmac,webcrypto}=require('node:crypto');
const secret='local-fixture-only';
function token(gym,rol='admin'){
 const h=Buffer.from(JSON.stringify({alg:'HS256'})).toString('base64url');
 const p=Buffer.from(JSON.stringify({gym_id:gym,app_rol:rol,exp:Date.now()/1000+600})).toString('base64url');
 return h+'.'+p+'.'+createHmac('sha256',secret).update(h+'.'+p).digest('base64url');
}
function setup(name){
 let handler;const calls=[];
 const tables={clientes:[{id:11,gym_id:1,email:'uno@example.test'},{id:22,gym_id:2,email:'dos@example.test'}]};
 const db={from(table){let rows=tables[table]||[];const q={select(){return q},eq(k,v){rows=rows.filter(x=>x[k]===v);return q},maybeSingle:async()=>({data:rows[0]||null,error:null})};return q}};
 const source=fs.readFileSync(path.join(__dirname,'../supabase/functions',name,'index.ts'),'utf8').replace(/^import .*;$/gm,'');
 const shared=name==='velum-member-subscription'?fs.readFileSync(path.join(__dirname,'../supabase/functions/_shared/panel-session.ts'),'utf8').replace(/^export /gm,''):'';
 vm.runInNewContext(stripTypeScriptTypes(shared+'\n'+source),{
 Deno:{env:{get:k=>['SUPABASE_JWT_SECRET','MOVE_JWT_SECRET'].includes(k)?secret:k==='SITE_URL'?undefined:'fixture'},serve:f=>handler=f},
 createClient:()=>db,crypto:webcrypto,TextEncoder,TextDecoder,atob,btoa,Request,Response,URL,URLSearchParams,console,
 fetch:async(...args)=>{calls.push(args);throw Error('Stripe no debe alcanzarse');}});
 return {calls,request:(body,gym=1,rol='admin')=>handler(new Request('https://fixture.test',{method:'POST',headers:{Authorization:'Bearer '+token(gym,rol),'Content-Type':'application/json'},body:JSON.stringify(body)}))};
}
for(const name of ['velum-stripe-charge','velum-member-subscription']){
 test(name+' rechaza socio de otra sede antes de generar cobro',async()=>{
 const f=setup(name);const res=await f.request({action:'create_link',package_id:7,cliente_id:22,cliente_nombre:'Otra persona',cliente_email:'dos@example.test',customer:{email:'dos@example.test'},monto:100});
 assert.equal(res.status,409);assert.equal(f.calls.length,0);
 });
 test(name+' rechaza atleta con JWT válido',async()=>{
 const f=setup(name);const res=await f.request({action:'create_link',cliente_id:11},1,'atleta');
 assert.equal(res.status,403);assert.equal(f.calls.length,0);
 });
}
