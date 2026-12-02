const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../storefront.html'),'utf8');
const source=html.slice(html.indexOf('let _sfCheckoutActual = null;'),html.indexOf('// ─── IA WIDGET'));
function fixture(){
  const fields={}; const requests=[];
  function el(){return {style:{},setAttribute(){},remove(){delete fields[this.id];},insertBefore(child){fields[child.id]=child;},focus(){}};}
  fields['p-planes']=el();
  const ctx=vm.createContext({console,URLSearchParams,setTimeout:()=>{},SF_DATA:{packages:[]},CorePaquetes:{resumen:()=>''},_sfTerm:s=>s,escapeHtml:s=>String(s).replaceAll('<','&lt;'),sfAvisoReservaPendiente:()=>{},sfTab:()=>{},_sfReservaPendiente:{horario_id:7,fecha:'2026-12-31',etiqueta:'Jueves · 18:00 · Baile'},location:{search:'?slug=qa',pathname:'/g/qa'},window:{location:{}},SUPABASE_URL:'https://example.test',ANON_KEY:'fixture',document:{createElement:el,getElementById:id=>fields[id],body:{appendChild(e){fields[e.id]=e;}}},fetch:async(url,options)=>new Promise((resolve,reject)=>requests.push({resolve,reject,body:JSON.parse(options.body)}))});
  ctx.getSlug=()=>new URLSearchParams(ctx.location.search).get('slug');
  vm.runInContext(source,ctx);
  function open(id){ctx.onPackageClick(id,id,500,'Ocho clases',false);Object.assign(fields,{'co-name':{value:'María Peña'},'co-email':{value:'maria@example.test'},'co-phone':{value:''},'co-error':{},'co-submit':{textContent:'Continuar al pago seguro'}});}
  return {ctx,fields,requests,open};
}
test('Cerrar y abrir otro paquete descarta respuesta tardía y clase anterior',async()=>{
 const f=fixture();f.open(10);const pending=f.ctx.submitCheckout(10);f.ctx.closeCheckoutModal();f.open(20);
 f.requests[0].resolve({ok:true,json:async()=>({checkout_url:'https://example.test/old'})});await pending;
 assert.equal(f.ctx.window.location.href,undefined);
 const fresh=f.ctx.submitCheckout(20);assert.equal(f.requests[1].body.horario_id,null);
 f.requests[1].resolve({ok:true,json:async()=>({checkout_url:'https://example.test/new'})});await fresh;
 assert.equal(f.ctx.window.location.href,'https://example.test/new');
});
test('Quitar clase invalida petición pendiente, doble clic no duplica y reintento usa selección actual',async()=>{
 const f=fixture();f.open(10);assert.match(f.fields['sf-checkout-modal'].innerHTML,/2026-12-31/);
 const pending=f.ctx.submitCheckout(10);await f.ctx.submitCheckout(10);assert.equal(f.requests.length,1);
 f.ctx.sfQuitarClaseCheckout();f.requests[0].reject(new Error('respuesta obsoleta'));await pending;
 assert.equal(f.fields['co-error'].textContent,'');assert.equal(f.fields['co-submit'].disabled,false);
 const fresh=f.ctx.submitCheckout(10);assert.equal(f.requests[1].body.horario_id,null);
 assert.equal(f.requests[1].body.customer.name,'María Peña');
 f.requests[1].resolve({ok:false,json:async()=>({error:'Intenta después'})});await fresh;
 assert.equal(f.fields['co-error'].textContent,'Intenta después');assert.equal(f.fields['co-submit'].disabled,false);
});
test('El regreso cancelado pide selección explícita sin afirmar pago ni ausencia de cargo',()=>{
 const f=fixture();f.ctx.location.search='?slug=qa&canceled=1';f.ctx.sfMostrarRegresoCancelado();
 assert.match(f.fields['sf-pago-interrumpido'].innerHTML,/No podemos confirmar un cobro/);
 assert.match(f.fields['sf-pago-interrumpido'].innerHTML,/elige de nuevo tu paquete/);
});
test('Todos los scripts inline conservan sintaxis JavaScript válida',()=>{
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){if(!/src=|application\/ld\+json/.test(m[1]))new vm.Script(m[2]);}
});

test('Error tardío no cambia otro modal y cambiar gym invalida redirección',async()=>{
 const f=fixture();f.open(10);const old=f.ctx.submitCheckout(10);f.ctx.closeCheckoutModal();f.open(20);
 f.requests[0].reject(new Error('conexión anterior'));await old;
 assert.equal(f.fields['co-error'].textContent,undefined);
 const pending=f.ctx.submitCheckout(20);f.ctx.location.search='?slug=otro-gym';
 f.requests[1].resolve({ok:true,json:async()=>({checkout_url:'https://example.test/stale-gym'})});await pending;
 assert.equal(f.ctx.window.location.href,undefined);
});

test('Cambiar gym con modal abierto impide enviar paquete del gym anterior',async()=>{
 const f=fixture();f.open(10);f.ctx.location.search='?slug=otro-gym';
 await f.ctx.submitCheckout(10);assert.equal(f.requests.length,0);
});
