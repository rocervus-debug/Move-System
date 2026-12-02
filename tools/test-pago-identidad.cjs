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
