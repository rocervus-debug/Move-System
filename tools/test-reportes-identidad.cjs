const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function harness(){
 const ctx={window:{},esPaseDia:p=>p==='Pase de día',roleOcultaDinero:()=>false,_hoyMX:()=> '2026-12-31',MOVE_GYM_ID:33,currentUser:{jwt:'qa'},clientesDB:[],pagos:[]};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('core-clientes.js','utf8'),ctx);ctx.CoreClientes=ctx.window.CoreClientes;
 vm.runInContext(fs.readFileSync('core-reportes.js','utf8'),ctx);return {ctx,core:ctx.window.CoreReportes};
}
test('Homónimos, nombre anterior y pagos huérfanos: cada importe aparece una sola vez',()=>{
 const {core}=harness();const personas=[{id:1,nombre:'Peña'},{id:2,nombre:'Pena'},{id:3,nombre:'María'},{id:4,nombre:'Sin compras'}];
 const pagos=[{id:11,cliente_id:1,cliente:'Nombre anterior',monto:100,plan:'Mensualidad',vence:'2026-11-30'}, {id:12,cliente_id:2,cliente:'Pena',monto:200}, {id:13,cliente:'Peña',monto:300}, {id:14,cliente_id:99,cliente:'Peña',monto:400}, {id:15,cliente:'MARÍA',monto:500}, {id:16,cliente_id:1,notas:'__sin_pago__',monto:900}];
 const r=core.modelo(personas,pagos,{1:{},2:{},3:{},4:{}},'2026-12-31');
 assert.deepEqual(Array.from(r.filas,c=>c.total),[100,200,500,0]);
 assert.deepEqual(Array.from(r.pendientes,p=>p.id),[13,14]);
 assert.equal(r.total,1500);assert.equal(r.totalPendiente,700);
 const rows=core.directorio(r);assert.equal(rows.length,7);assert.equal(rows.slice(1).reduce((s,row)=>s+row[9],0),r.total);
 assert.equal(r.filas[0].estado,'por-confirmar');assert.equal(r.riesgo.length,0);
});
test('Riesgo usa 15 días completos e ignora congelados, acceso renovado y error de saldo',()=>{
 const {core}=harness(),personas=[1,2,3,4,5].map(id=>({id,nombre:'Persona '+id}));
 const pagos=personas.map(c=>({id:c.id,cliente_id:c.id,plan:'Mensualidad',fecha:'2026-11-01',vence:'2026-12-16',monto:100}));
 pagos[1].congelado=true;pagos[2].vence='2027-01-07';pagos[4].vence='2026-12-17';
 const r=core.modelo(personas,pagos,{1:{},2:{},3:{membresia:true},5:{}},'2026-12-31');
 assert.deepEqual(Array.from(r.riesgo,c=>c.id),[1]);assert.equal(r.riesgo[0].diasVencido,15);assert.equal(r.filas[2].estado,'por-vencer');assert.equal(r.filas[3].estado,'por-confirmar');
});
test('CSV conserva acentos, comillas y saltos de línea; neutraliza fórmulas sin convertir importes',()=>{
 const {core}=harness();const csv=core.csv([['Peña, "Ana"\nSocio','=HYPERLINK("x")',' +SUM(1)',-50]]);
 assert.ok(csv.includes('Peña, ""Ana""\nSocio'));assert.ok(csv.includes("'=HYPERLINK"));assert.ok(csv.includes("' +SUM"));assert.ok(csv.endsWith('"-50"'));
});
test('Consulta descarta respuesta tardía tras cambio de gimnasio y no consulta dinero con rol restringido',async()=>{
 const {ctx,core}=harness();ctx.clientesDB=[{id:1,nombre:'Peña',gym_id:33}];ctx.pagos=[];
 ctx.contextoPagosInicio=ctx.contextoClientesInicio={gym:33,user:ctx.currentUser,token:'qa'};
 let resolve;ctx.contextoPagoGym=()=>({vista:33,db:{rpc:()=>new Promise(r=>resolve=r)}});ctx.pagoGymVigente=()=>ctx.MOVE_GYM_ID===33;
 const pending=core.consultar();ctx.MOVE_GYM_ID=44;resolve({data:[{cliente_id:1}],error:null});assert.equal(await pending,null);
 ctx.roleOcultaDinero=()=>true;await assert.rejects(core.consultar(),/Actualiza/);
});
test('Consulta filtra filas de otra sede y conserva estado desconocido cuando falla RPC',async()=>{
 const {ctx,core}=harness();ctx.clientesDB=[{id:1,nombre:'Peña',gym_id:33},{id:2,nombre:'Peña',gym_id:44}];ctx.pagos=[{id:1,cliente_id:1,monto:100,gym_id:33},{id:2,cliente_id:2,monto:500,gym_id:44}];
 ctx.contextoPagosInicio=ctx.contextoClientesInicio={gym:33,user:ctx.currentUser,token:'qa'};
 ctx.contextoPagoGym=()=>({vista:33,db:{rpc:async()=>({error:{message:'offline'}})}});ctx.pagoGymVigente=()=>true;
 const r=await core.consultar();assert.equal(r.filas.length,1);assert.equal(r.total,100);assert.equal(r.filas[0].estado,'por-confirmar');
});
test('Exportaciones preservan cumpleaños, portal, tipo, teléfono, notas y abonos',()=>{
 const {core}=harness();const personas=[{id:1,numero_cliente:10,nombre:'María Peña',cumpleanos:'1990-01-31',portal_token:'no-exportar-secreto',telefono:'5551112222'}];
 const pagos=[{id:5,cliente_id:1,cliente:'María Peña',monto:125,telefono:'5553334444',notas:'[ABONO 1/2] Observación de recepción',plan:'Mensualidad'}];
 const r=core.modelo(personas,pagos,{1:{}},'2026-12-31'),directorio=core.directorio(r),historial=core.pagosCSV(r);
 assert.equal(directorio[1][directorio[0].indexOf('Cumpleaños')],'1990-01-31');
 assert.equal(directorio[1][directorio[0].indexOf('Portal enviado')],'Sí');
 assert.equal(directorio[1][directorio[0].indexOf('Tipo')],'Paquete');
 assert.equal(historial[1][historial[0].indexOf('Teléfono')],'5553334444');
 assert.equal(historial[1][historial[0].indexOf('Tipo de pago')],'Abono');
 assert.equal(historial[1][historial[0].indexOf('Notas')],'Observación de recepción');
 assert.ok(!JSON.stringify(directorio).includes('no-exportar-secreto'));
});
test('Widget en día 31 compara febrero, separa homónimos y conserva pagos ambiguos fuera del conteo',()=>{
 const {core}=harness();const personas=[{id:1,nombre:'Peña'},{id:2,nombre:'Pena'},{id:3,nombre:'María'}];
 const pagos=[{id:1,cliente_id:1,cliente:'Antes',fecha:'2026-02-28',monto:100},{id:2,cliente_id:2,cliente:'Pena',fecha:'2026-03-31',monto:200},{id:3,cliente:'Peña',fecha:'2026-02-01',monto:300},{id:4,cliente:'Peña',fecha:'2026-03-01',monto:400},{id:5,cliente_id:3,fecha:'2026-02-14',monto:500},{id:6,cliente_id:3,fecha:'2026-03-15',monto:600},{id:7,cliente_id:1,fecha:'2026-03-01',notas:'__sin_pago__',monto:900}];
 const r=core.actividadMensual(personas,pagos,'2026-03-31');
 assert.equal(r.anterior,'2026-02');assert.equal(r.actual,'2026-03');assert.equal(r.previos,2);assert.equal(r.repiten,1);assert.equal(r.soloActual,1);assert.equal(r.tasa,50);assert.equal(r.pendientes,2);assert.equal(r.totalPendiente,700);
 assert.equal(core.actividadMensual([],[],'2027-01-31').anterior,'2026-12');
 assert.equal(core.actividadMensual([],[],'2027-01-31').tasa,null);
});
test('Widget no usa caché de otra sede ni expone importes a rol restringido',()=>{
 const {ctx,core}=harness();ctx.contextoPagosInicio=ctx.contextoClientesInicio={gym:44,user:ctx.currentUser,token:'qa'};
 assert.equal(core.actividadActual(),null);
 ctx.contextoPagosInicio=ctx.contextoClientesInicio={gym:33,user:ctx.currentUser,token:'qa'};ctx.roleOcultaDinero=()=>true;assert.equal(core.actividadActual(),null);
});
