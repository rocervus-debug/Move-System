const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const scope={window:{},currentUser:{rol:'admin'},roleBlocksView:()=>false,esPaseDia:()=>false};
vm.createContext(scope);vm.runInContext(fs.readFileSync('core-identidad.js','utf8'),scope);
vm.runInContext(fs.readFileSync('core-clientes.js','utf8'),scope);
const core=scope.window.CoreIdentidad,clientes=scope.window.CoreClientes;
test('Reasignación conserva ID anterior y exige evidencia, incluyendo desvincular',()=>{
 const movimiento={id:5,cliente_id:2};
 assert.deepEqual(JSON.parse(JSON.stringify(core.solicitud(33,'pagos',movimiento,3,'  Correo confirmado  '))),{p_gym:33,p_tipo:'pagos',p_movimiento:5,p_cliente:3,p_anterior:2,p_motivo:'Correo confirmado'});
 assert.equal(core.solicitud(33,'notas',movimiento,null,'Asignación equivocada').p_cliente,null);
 assert.throws(()=>core.solicitud(33,'pagos',movimiento,2,'Razón'),/diferente/);
 assert.throws(()=>core.solicitud(33,'pagos',movimiento,3,'  '),/motivo/);
 assert.throws(()=>core.solicitud(33,'clientes',movimiento,3,'Razón'),/inválido/);
});
test('Bandeja sólo se ofrece a administración con permiso de Clientes',()=>{
 assert.equal(core.permitido(),true);scope.currentUser.rol='recepcion';assert.equal(core.permitido(),false);
 scope.currentUser.rol='superadmin';assert.equal(core.permitido(),true);scope.roleBlocksView=()=>true;assert.equal(core.permitido(),false);
});
test('Homónimos con pagos identificados recuperan estado; legado ambiguo sigue pendiente',()=>{
 const personas=[{id:1,nombre:'Peña'},{id:2,nombre:'Pena'}];
 const pagos=[{id:9,cliente_id:1,cliente:'Peña',notas:''},{id:10,cliente_id:2,cliente:'Pena'}];
 assert.equal(clientes.identidadPendiente(personas[0],personas,pagos),false);
 assert.equal(clientes.identidadPendiente(personas[1],personas,pagos.concat({id:11,cliente:'Peña'})),true);
 assert.equal(clientes.identidadPendiente(personas[0],[personas[0]],pagos.concat({id:11,cliente:'Peña'})),false);
});
