const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function api(){
 const ctx={window:{},esPaseDia:()=>false,fmtDate:d=>d};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../core-clientes.js'),'utf8'),ctx);ctx.CoreClientes=ctx.window.CoreClientes;
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../core-seguimiento.js'),'utf8'),ctx);return ctx.window.CoreSeguimiento;
}
test('La renovación desaparece al tener cobertura posterior y conserva el día31',()=>{
 const a=api(),personas=[{id:5,nombre:'Muñoz'}],compras=[{cliente_id:5,plan:'Mensual',vence:'2026-12-31',clases_totales:null}],states={5:{membresia:true}};
 assert.equal(a.renovaciones(personas,compras,states,'2026-12-25')[0].ciclo,'2026-12-31');
 compras.push({cliente_id:5,plan:'Mensual',vence:'2027-01-31',clases_totales:null});
 assert.equal(a.renovaciones(personas,compras,states,'2026-12-25').length,0);
});
test('Datos desconocidos y pagos agotados no generan renovación vigente',()=>{
 const a=api(),personas=[{id:5,nombre:'Muñoz'}],compras=[{cliente_id:5,plan:'Clases',vence:'2026-12-31',clases_totales:8,clases_usadas:8}];
 assert.equal(a.renovaciones(personas,compras,{},'2026-12-25').length,0);
 assert.equal(a.renovaciones(personas,compras,{5:{membresia:false,restantes:0}},'2026-12-25').length,0);
});
