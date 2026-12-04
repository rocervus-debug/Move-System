const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/velum-trial-nurture/index.ts'),'utf8');
function fixture({responses=[{ok:true,id:'mail-1'}],age=0.5,duplicate=false}={}){
 let handler; const sent=[],deleted=[];
 const gyms=responses.map((_,i)=>({id:i+1,nombre:'Peña & Muñoz',owner_email:'qa@example.test',created_at:new Date(Date.now()-age*86400000).toISOString()}));
 const db={from(table){const filters={};let action='select';const q={select(){return q},eq(k,v){filters[k]=v;return q},insert(){return Promise.resolve({error:duplicate?{code:'23505'}:null})},delete(){action='delete';return q},then(resolve,reject){if(action==='delete')deleted.push({...filters});return Promise.resolve({data:table==='gyms'?gyms:null,error:null}).then(resolve,reject)}};return q}};
 vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;$/gm,'')),{Deno:{serve:f=>handler=f,env:{get:k=>k==='SUPABASE_SERVICE_ROLE_KEY'?'fixture':'https://fixture.test'}},createClient:()=>db,Response,AbortSignal,fetch:async(url,options)=>{const response=responses[sent.length];sent.push(JSON.parse(options.body));if(response==='throw')throw Error('timeout');if(response==='invalid')return new Response('invalid');return new Response(JSON.stringify(response.body||response),{status:response.status||200})}});
 return {sent,deleted,run:async()=>{const r=await handler(new Request('https://fixture.test',{method:'POST',headers:{Authorization:'Bearer fixture'}}));return {status:r.status,body:await r.json()}}};
}
test('Solo registra confirmación explícita con identificador del proveedor',async()=>{const f=fixture();const {body}=await f.run();assert.equal(body.enviados.length,1);assert.equal(f.deleted.length,0);assert.match(f.sent[0].html,/Peña &amp; Muñoz/)});
test('HTTP200 sin configuración no cuenta como enviado y libera solo ese paso',async()=>{const f=fixture({responses:[{ok:false,skipped:'email_not_configured'}]});const {body}=await f.run();assert.equal(body.enviados.length,0);assert.deepEqual(f.deleted,[{gym_id:1,step:'d0'}]);assert.match(body.saltados[0].reason,/no enviado/)});
for(const response of ['throw','invalid',{ok:true},{status:502,body:{ok:false}}])test('Entrega incierta conserva reclamo y permite procesar el siguiente gym: '+JSON.stringify(response),async()=>{const f=fixture({responses:[response,{ok:true,id:'mail-2'}]});const {body}=await f.run();assert.deepEqual(body.enviados,[{gym_id:2,step:'d0'}]);assert.equal(f.deleted.length,0);assert.match(body.saltados[0].reason,/revisar entrega/)});
test('Un paso reclamado no se vuelve a enviar',async()=>{const f=fixture({duplicate:true});const {body}=await f.run();assert.equal(f.sent.length,0);assert.equal(body.enviados.length,0)});
test('Fin de trial no promete cargo ni precio automático',async()=>{const f=fixture({age:6.5});await f.run();assert.doesNotMatch(f.sent[0].html,/999|se activa tu plan|Quedan 2 días/);assert.match(f.sent[0].html,/fecha de fin de prueba/)});
