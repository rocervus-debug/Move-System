const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx={window:{},esPaseDia:p=>p==='Pase de día'};vm.createContext(ctx);vm.runInContext(fs.readFileSync('core-clientes.js','utf8'),ctx);
const core=ctx.window.CoreClientes,hoy='2026-12-31';
test('Estados usan saldo canónico y cobertura de siete días incluso al cambiar de año',()=>{
 const p={plan:'Mensualidad',vence:'2027-01-07',clases_totales:null};
 assert.equal(core.estado({}, {membresia:true},[p],hoy).estado,'por-vencer');
 assert.equal(core.estado({}, {membresia:true},[{...p,vence:'2027-01-08'}],hoy).estado,'activo');
 assert.equal(core.estado({}, {membresia:true},[p,{...p,vence:'2027-02-01'}],hoy).estado,'activo');
 assert.equal(core.coincideFiltro({estado:'por-vencer'},'activo'),true);
});
test('Agotados sin cobertura son sin plan, vencimiento histórico es vencido y error queda desconocido',()=>{
 const p={plan:'Ocho clases',clases_totales:8,clases_usadas:8,vence:'2027-01-07'};
 assert.equal(core.estado({}, {restantes:0},[p],hoy).estado,'sin-plan');
 assert.equal(core.estado({}, {restantes:0},[{...p,vence:'2026-12-30'}],hoy).estado,'vencido');
 assert.equal(core.estado({}, null,[p],hoy).estado,'por-confirmar');
 assert.equal(core.estado({}, {membresia:true},[],hoy).estado,'por-confirmar');
 assert.equal(core.estado({}, {restantes:0},[],hoy).estado,'sin-plan');
});
test('Historial preserva identidad por ID y rechaza herencia ambigua de acentos y homónimos',()=>{
 const clientes=[{id:1,nombre:'Peña'},{id:2,nombre:'Pena'}];
 const pagos=[{id:10,cliente:'Peña'},{id:11,cliente:'Peña',cliente_id:2},{id:12,cliente:'Nombre anterior',cliente_id:1}];
 assert.deepEqual(Array.from(core.historialCliente(clientes[0],clientes,pagos),p=>p.id),[12]);
 assert.deepEqual(Array.from(core.historialCliente(clientes[1],clientes,pagos),p=>p.id),[11]);
});

test('El vencido conserva el último vencimiento real sin tomar un pase o registro sin pago',()=>{
 const historial=[{plan:'Mensualidad',vence:'2026-11-30'},{plan:'Mensualidad',vence:'2026-12-20'},
 {plan:'Pase de día',vence:'2026-12-30'},{plan:'Mensualidad',vence:'2026-12-29',notas:'__sin_pago__'}];
 const r=core.estado({}, {membresia:false,restantes:0},historial,hoy);
 assert.equal(r.estado,'vencido');assert.equal(r.vence,'2026-12-20');
 assert.equal(core.estado({},null,historial,hoy).vence,null);
});

function directorioGrande(falla=false){
 const user={jwt:'fixture'},contexto={gym:30,user,token:'fixture'},llamadas=[];
 const personas=Array.from({length:314},(_,i)=>({id:i+1,gym_id:30,nombre:'Persona '+i}));
 const db={rpc:async(_,args)=>{llamadas.push(args);if(args.p_cliente_ids.length>25 || (falla && args.p_cliente_ids.includes(26)))return {error:{code:'57014'}};return {data:args.p_cliente_ids.map(cliente_id=>({cliente_id,membresia:false,restantes:0}))}}};
 const elementos=new Map();const nodo=()=>({children:[],append(...a){this.children.push(...a)},prepend(...a){this.children.unshift(...a)},replaceChildren(...a){this.children=a},setAttribute(){},remove(){},after(){}});
 const get=id=>{if(!elementos.has(id))elementos.set(id,nodo());return elementos.get(id)};get('clientes-search').value='';
 const app={window:{},document:{getElementById:get,querySelector:get,createElement:nodo},sessionStorage:{setItem(){}},_cliEstado:'todos',_cliPage:0,
 MOVE_GYM_ID:30,currentUser:user,contextoClientesInicio:contexto,contextoPagosInicio:contexto,clientesDB:personas,pagos:personas.map(c=>({cliente_id:c.id,gym_id:30,plan:'Mensualidad',vence:'2026-12-01'})),leads:[],esPaseDia:()=>false,_hoyMX:()=>hoy,pagoGymVigente:()=>true,contextoPagoGym:()=>({vista:30,db}),roleBlocksView:()=>false,fmtDate:String};
 vm.runInNewContext(fs.readFileSync('core-clientes.js','utf8'),app);return {core:app.window.CoreClientes,db,llamadas,get};
}
for(const accion of ['consultar','render'])test('Directorio de314 socios evita lotes que exceden el tiempo del servidor: '+accion,async()=>{
 const f=directorioGrande();
 if(accion==='consultar'){const r=await f.core.consultar({vista:30,db:f.db});assert.equal(r.filas.length,314);assert.equal(r.parcial,false)}
 else{await f.core.render();const fila=f.get('clientes-list').children[0];assert.match(fila.children[1].children[0].textContent,/Venció el 2026-12-01/);assert.equal(f.get('clientes-kpis').textContent,'314 clientes · 0 activos')}
 assert.equal(f.llamadas.length,13);assert.ok(f.llamadas.every(c=>c.p_gym===30 && c.p_cliente_ids.length<=25));
 assert.equal(new Set(f.llamadas.flatMap(c=>c.p_cliente_ids)).size,314);
});
test('Un lote fallido sigue por confirmar, sin inventar cobertura ni fecha',async()=>{
 const f=directorioGrande(true),r=await f.core.consultar({vista:30,db:f.db});
 assert.equal(r.filas.filter(c=>c.estado==='por-confirmar').length,25);assert.equal(r.filas[25].vence,null);assert.equal(r.parcial,true);
});
