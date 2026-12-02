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
