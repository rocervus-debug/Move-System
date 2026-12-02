const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('Consulta de una ficha solicita un solo ID y conserva revisión de homónimos',async()=>{
 const c=fixture(),calls=[];
 c.pagos.push({cliente:'Peña',plan:'Mes',vence:'2027-01-07',gym_id:33});
 const r=await c.CoreClientes.consultar({vista:33,db:{rpc:async(n,args)=>{calls.push(Array.from(args.p_cliente_ids));return {data:[{cliente_id:1,membresia:true},{cliente_id:2,membresia:true}]};}}},()=>true,[1,3]);
 assert.deepEqual(calls,[[1]]);assert.equal(r.filas.length,1);assert.equal(r.filas[0].estado,'por-confirmar');
});
function fixture(){
 const user={jwt:'a'},ctx={window:{},currentUser:user,MOVE_GYM_ID:33,esPaseDia:()=>false,_hoyMX:()=> '2026-12-31',fmtDate:x=>x,pagoGymVigente:()=>true,contextoClientesInicio:{gym:33,user,token:'a'},contextoPagosInicio:{gym:33,user,token:'a'},clientesDB:[{id:1,nombre:'Peña',gym_id:33},{id:2,nombre:'Pena',gym_id:33},{id:3,nombre:'Otro',gym_id:44}],pagos:[{cliente_id:1,plan:'Mes',vence:'2027-01-07',gym_id:33},{cliente_id:2,plan:'Mes',vence:'2027-01-08',gym_id:33}]};
 vm.createContext(ctx);for(const f of ['core-clientes.js','core-seguimiento.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);ctx.CoreClientes=ctx.window.CoreClientes;
 return ctx;
}
test('Inicio comparte estados por ID, siete días, fin de año e ignora otra sede',async()=>{
 const c=fixture(),calls=[];const db={rpc:async(n,args)=>{calls.push(args);return {data:[{cliente_id:1,membresia:true},{cliente_id:2,membresia:true},{cliente_id:3,membresia:true}]};}};
 const r=await c.CoreClientes.consultar({vista:33,db});assert.equal(r.filas.length,2);assert.equal(r.parcial,false);assert.deepEqual(Array.from(r.filas,f=>f.estado),['por-vencer','activo']);assert.deepEqual(Array.from(calls[0].p_cliente_ids),[1,2]);
});
test('Error, homónimo ambiguo y token desactualizado no producen cero confirmado',async()=>{
 const c=fixture();const db={rpc:async()=>({error:{},data:null})};let r=await c.CoreClientes.consultar({vista:33,db});assert.equal(r.parcial,true);assert.ok(r.filas.every(f=>f.estado==='por-confirmar'));
 c.pagos.push({cliente:'Peña',plan:'Mes',vence:'2027-01-07',gym_id:33});r=await c.CoreClientes.consultar({vista:33,db:{rpc:async()=>({data:[{cliente_id:1,membresia:true},{cliente_id:2,membresia:true}]})}});assert.ok(r.filas.every(f=>f.estado==='por-confirmar'));
 c.currentUser.jwt='b';await assert.rejects(()=>c.CoreClientes.consultar({vista:33,db}),/confirmar/);
});
test('Cambio de gimnasio durante RPC descarta respuesta',async()=>{
 const c=fixture();let active=true;const db={rpc:async()=>{active=false;return {data:[]};}};
 await assert.rejects(()=>c.CoreClientes.consultar({vista:33,db},()=>active),/vencida/);
});
test('Pendientes excluye futuro y completados, respeta posposición de renovación y ordena atrasados',()=>{
 const c=fixture(),core=c.window.CoreSeguimiento;
 const filas=[{id:1,nombre:'Peña',estado:'por-vencer',vence:'2027-01-07'},{id:2,nombre:'Pena',estado:'por-confirmar'}];
 const base=[{lead_id:1,nombre:'Hoy',tipo:'contacto',fecha:'2026-12-31',estado:'pendiente'},{lead_id:2,nombre:'Antes',tipo:'prueba',fecha:'2026-12-30',estado:'pendiente'},{lead_id:3,nombre:'Futuro',tipo:'contacto',fecha:'2027-01-01',estado:'pendiente'},{cliente_id:1,nombre:'Peña',tipo:'renovacion',ciclo:'2027-01-07',fecha:'2027-01-02',estado:'pendiente'}];
 assert.deepEqual(Array.from(core.pendientesHoy(base,filas,'2026-12-31'),x=>x.nombre),['Antes','Hoy']);
 base[3].estado='contactado';assert.equal(core.pendientesHoy(base,filas,'2026-12-31').length,2);
 assert.equal(core.pendientesHoy([],filas,'2026-12-31').length,1);
});

test('Cambio de rol en el mismo objeto de sesión invalida snapshot incluso con callback permisivo',async()=>{
 const c=fixture();c.currentUser.rol='admin';
 const ctx={vista:33,user:c.currentUser,rol:'admin',jwt:'a',db:{rpc:async()=>{c.currentUser.rol='coach';return {data:[{cliente_id:1,membresia:true}]};}}};
 c.pagoGymVigente=x=>x.user===c.currentUser && x.rol===c.currentUser.rol && x.jwt===c.currentUser.jwt;
 await assert.rejects(()=>c.CoreClientes.consultar(ctx,()=>true),/vencida/);
});
