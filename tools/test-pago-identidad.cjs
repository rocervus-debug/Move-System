const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(__dirname+'/../VELUM_Sistema_Interno.html','utf8');
const source=html.slice(html.indexOf('async function savePago(){'),html.indexOf('\nasync function saveClienteSinPago'));
function entorno(previous){
 const values={'p-cliente':'Ana QA','p-package':'7','p-list-price':'800','p-monto':'800','p-fecha':'2026-12-02','p-discount-type':'','p-vence':'2026-12-31','p-metodo':'Efectivo','p-notas':''};
 const elements=new Map(Object.entries(values).map(([id,value])=>[id,{value,dataset:{},style:{}}]));
 elements.get('p-cliente').dataset={clienteId:'62',operacionId:'op-qa',altaId:'alta-qa'};
 const messages=[],writes=[];let closed=false;
 const db={from(){return {insert:async rows=>{writes.push(rows[0]);return {error:previous?{code:'23505'}:null}},select(){return {eq(){return this},maybeSingle:async()=>({data:previous})}}}}};
 const ctx={vista:33,db}, env={console:{error(){}},crypto:{randomUUID:()=> 'op-qa'},document:{getElementById(id){if(!elements.has(id))elements.set(id,{value:'',style:{},dataset:{}});return elements.get(id)},querySelector(){return null}},
 clientesDB:[{id:62,gym_id:33,nombre:'Ana QA'}],_selectedPackage:{name:'8 clases',num_classes:8},_clearPagoErrors(){},contextoPagoGym:()=>ctx,pagoGymVigente:()=>true,
 _pagoFieldErr:(id,msg)=>messages.push(msg),_clienteEsNuevo:()=>false,esPaseDia:()=>false,setBtnLoading(){},_handleSessionError:()=>false,toast:m=>messages.push(m),
 loadPagosFromSupabase:async()=>{},loadClientesFromSupabase:async()=>{},closeModal:()=>{closed=true},renderMembresiasAlert(){},renderPagos(){},renderClientes(){},renderDashboard(){},updateBadges(){},auditLog(){},_updatePagoSummary(){},_hoyMX:()=> '2026-12-02'};
 vm.createContext(env);vm.runInContext(source,env);
 return {env,elements,messages,writes,closed:()=>closed};
}
test('El pago conserva ID explícito y clave de reintento',async()=>{
 const e=entorno();await e.env.savePago();assert.equal(e.writes[0].cliente_id,'62');assert.equal(e.writes[0].operacion_id,'op-qa');assert.equal(e.writes[0].gym_id,33);
});
test('Un UUID repetido sólo confirma el mismo pago',async()=>{
 const prev={cliente_id:62,package_id:7,monto:800,fecha:'2026-12-02',vence:'2026-12-31',metodo:'Efectivo',notas:'',clases_totales:8,clases_usadas:0};
 const e=entorno(prev);await e.env.savePago();assert.equal(e.closed(),true);
 const distinto=entorno({...prev,monto:500});await distinto.env.savePago();assert.equal(distinto.closed(),false);assert(distinto.messages.some(m=>m.includes('ya tiene un pago')));
});
test('Un nombre cambiado descarta el ID anterior y exige elegir socio',async()=>{
 const e=entorno();e.elements.get('p-cliente').value='Otra persona';await e.env.savePago();assert.equal(e.writes.length,0);assert(e.messages.some(m=>m.includes('Elige al socio')));
});
test('Dos clics durante el guardado envían un solo pago',async()=>{
 const t=entorno();let liberar;const db=t.env.contextoPagoGym().db;
 db.from=()=>({insert:rows=>{t.writes.push(rows[0]);return new Promise(r=>liberar=r);}});
 const primero=t.env.savePago();await t.env.savePago();assert.equal(t.writes.length,1);
 liberar({error:null});await primero;assert.equal(t.closed(),true);assert.equal(t.elements.get('p-cliente').dataset.guardando,undefined);
});
test('Cambio de paquete durante alta impide registrar un pago con datos mezclados',async()=>{
 const t=entorno();let liberar;t.env.clientesDB=[];t.env._clienteEsNuevo=()=>true;t.env._pcNuevoHint=()=>{};
 t.elements.set('p-cliente-email',{value:'ana@example.test',dataset:{},style:{}});
 t.env.contextoPagoGym().db.rpc=()=>new Promise(r=>liberar=r);
 const intento=t.env.savePago();t.env._selectedPackage={name:'Otro paquete',num_classes:12};
 liberar({data:{id:70},error:null});await intento;assert.equal(t.writes.length,0);assert.equal(t.closed(),false);
});
test('Error de red conserva la operación y permite recuperar el resultado al reintentar',async()=>{
 const t=entorno();t.env.contextoPagoGym().db.from=()=>({insert:async()=>{throw Error('offline')}});
 await t.env.savePago();assert.equal(t.elements.get('p-cliente').dataset.operacionId,'op-qa');assert.equal(t.elements.get('p-cliente').dataset.guardando,undefined);assert.equal(t.closed(),false);assert.match(t.messages.at(-1),/Reintenta sin cambiar/);
});
test('Formulario se bloquea durante INSERT y conserva controles que ya estaban deshabilitados',async()=>{
 const t=entorno();let liberar;const nota=t.elements.get('p-notas'),descuento=t.elements.get('p-discount-type');nota.disabled=false;descuento.disabled=true;
 t.env.document.querySelectorAll=()=>[nota,descuento];t.env.contextoPagoGym().db.from=()=>({insert:()=>new Promise(r=>liberar=r)});
 const p=t.env.savePago();assert.equal(nota.disabled,true);assert.equal(descuento.disabled,true);liberar({error:{message:'rechazo'}});await p;
 assert.equal(nota.disabled,false);assert.equal(descuento.disabled,true);
});
test('Un cambio programático después de INSERT confirma el pago original sin cerrar el formulario nuevo',async()=>{
 const t=entorno();let liberar;t.env.contextoPagoGym().db.from=()=>({insert:rows=>{t.writes.push(rows[0]);return new Promise(r=>liberar=r);}});
 const p=t.env.savePago();t.elements.get('p-notas').value='Nota nueva';liberar({error:null});await p;
 assert.equal(t.writes.length,1);assert.equal(t.writes[0].notas,'');assert.equal(t.closed(),false);assert.match(t.messages.at(-1),/registrado para Ana QA/);
});
