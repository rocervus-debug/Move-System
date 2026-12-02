// Retorno del checkout del atleta, con Stripe, la red y ambas cuentas simulados.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const html = readFileSync(path.join(__dirname,'..','atleta.html'),'utf8');
const begin = html.indexOf('const origenRetornoAtleta =');
const end = html.indexOf('// ── 3.2 Attendance heatmap',begin);
assert.ok(begin>=0 && end>begin);
const codigo = html.slice(begin,end);
const respuesta = (data,status=200) => ({ok:status>=200 && status<300,status,json:async()=>data});
const comprador = {
  gym:{slug:'qa-jade'},
  cliente:{portal_token:'prueba-ñ',membresiaOk:true,nombre:'Iñaki Peña',email:'fixture@example.invalid'},
  paquetes:[{package_id:10,price_mxn:99},{package_id:20,price_mxn:180}]
};
const orden = {
  ok:true,paid:true,status:'paid',gym:{slug:'qa-jade'},
  cliente:{portal_link:'https://myvelum.app/atleta?token=prueba-%C3%B1'}
};
const query = 'payment=return&session_id=cs_test_fixture';
function diferida(){
  let resolver;
  const promesa = new Promise(resolve=>{resolver=resolve;});
  return {promesa,resolver};
}
function escenario(enviar=async()=>respuesta(orden), actualizar=async()=>respuesta(structuredClone(comprador))){
  const nodos={},llamadas=[],mensajes=[],eventos={};
  const url='capacitor://localhost/atleta.html';
  const c = {
    URL,URLSearchParams,AbortController,setTimeout,clearTimeout,
    portalData:structuredClone(comprador),EDGE_BASE:'https://fixture.invalid',ANON_KEY:'fixture',
    window:{location:{href:url},addEventListener:(nombre,fn)=>{eventos[nombre]=fn;}},
    history:{state:{},replaceState:(state,title,url)=>{c.window.location.href=String(url);}},
    $:id=>nodos[id]??={dataset:{},hidden:true},renderPlanes(){},renderYoView(){},renderQR(){},renderHomeData(){},_cachePortalData(){},switchView(view){assert.equal(view,'planes');},
    document:{querySelectorAll:()=>[]},showToast:msg=>mensajes.push(msg),
    fetch:(url,ops)=>{llamadas.push({url,ops});return url.includes('/velum-atleta-portal?') ? actualizar(url,ops) : enviar(url,ops);}
  };
  vm.createContext(c); vm.runInContext(codigo,c);
  return {c,llamadas,mensajes,eventos,nodos,estado:()=>nodos['payment-success-wrap'].dataset.estado,
    abrir:(params=query)=>c.abrirRetornoPagoAtleta(new URLSearchParams(params))};
}
test('cancelar y enlaces anteriores con payment=success no generan una confirmación',async()=>{
  for(const query of ['payment=return','payment=success','payment=success&session_id=inválido']){
    const f=escenario(); await f.abrir(query);
    assert.ok(['sin-confirmacion','error'].includes(f.estado()));
    assert.equal(f.llamadas.length,0);
    assert.equal(f.nodos['payment-status-retry'].hidden,true);
  }
});
test('pendiente, 404 o error se pueden volver a consultar sin iniciar un cobro',async()=>{
  for(const [first,expected] of [[respuesta({},404),'pendiente'],[respuesta({},503),'error'],
    [respuesta({...orden,paid:false,status:'pending'}),'pendiente'],[respuesta({...orden,cliente:null}),'pendiente']]){
    let count=0;
    const f=escenario(async()=>count++===0?first:respuesta(orden));
    await f.abrir(); assert.equal(f.estado(),expected);
    assert.equal(f.nodos['payment-status-retry'].hidden,false);
    await f.c.consultarRetornoPagoAtleta();
    assert.equal(f.estado(),'confirmado');
    assert.match(f.nodos['payment-success-sub'].textContent,/activación de esta compra aún está por verificar/i);
    assert.ok(f.llamadas.every(({url,ops})=>(/storefront-order-status|velum-atleta-portal/.test(url)) && ops.method==='GET'));
  }
});
test('sesión recurrente completa no prueba liquidación ni activación, incluso con membresía vigente',async()=>{
  const f=escenario(async()=>respuesta({...orden,recurring:true}));
  await f.abrir(); assert.equal(f.estado(),'recibida');
  assert.match(f.nodos['payment-success-sub'].textContent,/primer pago y la activación.*por verificar/i);
});
test('orden de otra sede, otro cliente u otro origen jamás se atribuye al atleta',async()=>{
  for(const datos of [{gym:{slug:'otra-sede'}},{cliente:{portal_link:'https://myvelum.app/atleta?token=otro'}},
    {cliente:{portal_link:'https://fixture.invalid/atleta?token=prueba-%C3%B1'}},{cliente:{portal_link:'inválido'}}]){
    const f=escenario(async()=>respuesta({...orden,...datos}));
    await f.abrir(); assert.equal(f.estado(),'sin-vinculo');
    assert.equal(f.nodos['payment-status-retry'].hidden,true);
  }
});
test('consulta tardía y doble clic no alteran una cuenta o una vuelta posterior',async()=>{
  const d=diferida(),f=escenario(()=>d.promesa);
  const trabajo=f.abrir(); await f.c.consultarRetornoPagoAtleta(); assert.equal(f.llamadas.length,1);
  await f.abrir('payment=return'); d.resolver(respuesta(orden)); await trabajo;
  assert.equal(f.estado(),'sin-confirmacion');
  const d2=diferida(),f2=escenario(()=>d2.promesa);
  const trabajo2=f2.abrir();
  f2.c.portalData.gym.slug='sede-b'; f2.c.portalData.cliente.portal_token='token-b';
  f2.c.limpiarPagoAtleta(); d2.resolver(respuesta(orden)); await trabajo2;
  assert.equal(f2.nodos['payment-success-wrap'].hidden,true);
});
test('checkout en Capacitor conserva el origen de retorno admitido y el doble clic abre un solo pago',async()=>{
  const d=diferida(),f=escenario(()=>d.promesa);
  const pago=f.c.doCheckout(10); await f.c.doCheckout(20);
  assert.equal(f.llamadas.length,1);
  const body=JSON.parse(f.llamadas[0].ops.body),retorno=new URL(body.return_to);
  assert.equal(body.package_id,10);assert.equal(body.slug,'qa-jade');
  assert.equal(retorno.origin,'https://myvelum.app'); assert.equal(retorno.pathname,'/atleta');
  assert.equal(retorno.searchParams.get('token'),'prueba-ñ');assert.equal(retorno.searchParams.get('payment'),'return');
  assert.equal(retorno.searchParams.has('session_id'),false);
  d.resolver(respuesta({checkout_url:'https://checkout.stripe.com/c/pay/cs_test_fixture'})); await pago;
  assert.equal(new URL(f.c.window.location.href).origin,'https://checkout.stripe.com');
  f.eventos.pageshow({persisted:true}); await f.c.doCheckout(20);
  assert.equal(f.llamadas.length,2);
});
test('checkout tardío al cambiar de cliente no redirige; cerrar sesión retira el enlace anterior',async()=>{
  const d=diferida(),f=escenario(()=>d.promesa); const pago=f.c.doCheckout(10);
  f.c.portalData.cliente.portal_token='segundo'; d.resolver(respuesta({checkout_url:'https://checkout.stripe.com/c/pay/cs_test_fixture'}));
  await pago;assert.equal(new URL(f.c.window.location.href).protocol,'capacitor:');
  f.c.window.location.href='https://myvelum.app/atleta?token=sintetico&payment=return&session_id=cs_test_fixture&gym=demo';
  f.c.cerrarPagoAtleta();
  assert.equal(f.c.window.location.href,'https://myvelum.app/atleta?gym=demo');
});
test('reembolso y error del checkout dan mensajes que corresponden al resultado confirmado',async()=>{
  const f=escenario(async()=>respuesta({...orden,paid:false,status:'refunded'}));
  await f.abrir(); assert.equal(f.estado(),'cerrada');
  const f2=escenario(async()=>respuesta({error:'fixture'},503));
  await f2.c.doCheckout(10); await f2.c.doCheckout(20);
  assert.equal(f2.mensajes.length,2); assert.equal(f2.llamadas.length,2);
});

test('vigencia posterior al webhook se actualiza sin atribuir el plan previo a la nueva compra',async()=>{
  const fresco=structuredClone(comprador); fresco.cliente.plan='Fuerza año nuevo'; fresco.cliente.vence='2027-01-31';
  const f=escenario(async()=>respuesta(orden),async()=>respuesta(fresco));
  await f.abrir(); assert.equal(f.c.portalData.cliente.plan,'Fuerza año nuevo');
  assert.equal(f.nodos['payment-status-retry'].hidden,false);
  assert.match(f.nodos['payment-success-sub'].textContent,/activación de esta compra aún está por verificar/);
  assert.equal(f.llamadas.filter(({url})=>url.includes('velum-atleta-portal?token=prueba-%C3%B1')).length,1);
});
test('si la vigencia falla o corresponde a otro gimnasio se conserva el pago confirmado y se permite reintentar',async()=>{
  const otro=structuredClone(comprador); otro.gym.slug='sede-b';
  for(const fresh of [respuesta({},503),respuesta(otro)]){
    const f=escenario(async()=>respuesta(orden),async()=>fresh);
    await f.abrir(); assert.equal(f.estado(),'confirmado');
    assert.equal(f.c.portalData.gym.slug,'qa-jade');
    assert.match(f.nodos['payment-success-sub'].textContent,/No pudimos actualizar tu vigencia/);
  }
});
test('respuesta de portal tardía no repinta ni reemplaza la nueva cuenta',async()=>{
  const d=diferida(),iniciado=diferida();
  const f=escenario(async()=>respuesta(orden),()=>{iniciado.resolver();return d.promesa;});
  const tarea=f.abrir(); await iniciado.promesa;
  f.c.portalData.gym.slug='sede-b'; f.c.portalData.cliente.portal_token='token-b';
  f.c.limpiarPagoAtleta(); d.resolver(respuesta(comprador)); await tarea;
  assert.equal(f.c.portalData.gym.slug,'sede-b');assert.equal(f.nodos['payment-success-wrap'].hidden,true);
});
