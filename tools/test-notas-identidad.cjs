const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync('VELUM_Sistema_Interno.html','utf8'),source=html.slice(html.indexOf('async function saveClienteNota(){'),html.indexOf('\nasync function deleteClienteNota('));
function entorno({error=null,previa=null,interrumpir=false}={}){
 const fields=Object.fromEntries([['cpanel-nota-tipo','Nota'],['cpanel-nota-fecha','2026-12-31'],['cpanel-nota-texto','Llamar a Peña']].map(([id,value])=>[id,{value,disabled:false}]));
 const writes=[],reads=[],avisos=[];let count=0;
 const ficha={id:2,nombre:'Peña',ctx:{vista:33,db:{from:tabla=>({insert:async rows=>{writes.push({tabla,rows});if(interrumpir)throw Error();return {error};},select:()=>{
  const q={eq:(key,val)=>{reads.push([key,val]);return q;},maybeSingle:async()=>({data:previa,error:null})};return q;
 }})}}};
 const context={window:{_fichaClienteActual:ficha},document:{getElementById:id=>fields[id]},pagoGymVigente:()=>true,roleBlocksView:()=>false,crypto:{randomUUID:()=>String(++count)},toast:t=>avisos.push(t),loadClienteNotas:async()=>{}};
 vm.createContext(context);vm.runInContext(source,context);
 return {fields,writes,reads,avisos,ficha,save:()=>context.saveClienteNota()};
}
test('Notas incluyen identidad y conservan operación/contenido ante interrupción',async()=>{
 const e=entorno({interrumpir:true});await e.save();await e.save();
 assert.equal(e.writes.length,2);assert.equal(e.writes[0].rows[0].cliente_id,2);assert.equal(e.writes[0].rows[0].gym_id,33);
 assert.equal(e.writes[0].rows[0].operacion_id,e.writes[1].rows[0].operacion_id);
 assert.equal(e.fields['cpanel-nota-texto'].disabled,true);assert.equal(e.fields['cpanel-nota-texto'].value,'Llamar a Peña');
});
test('23505 sólo confirma éxito cuando coincide la nota original por ID y contenido',async()=>{
 const e=entorno({error:{code:'23505'},previa:{cliente_id:2,tipo:'Nota',fecha:'2026-12-31',nota:'Llamar a Peña'}});await e.save();
 assert.equal(e.fields['cpanel-nota-texto'].value,'');assert.equal(e.fields['cpanel-nota-texto'].disabled,false);
 assert.deepEqual(e.reads,[['gym_id',33],['operacion_id','1']]);
 const equivocada=entorno({error:{code:'23505'},previa:{cliente_id:3,tipo:'Nota',fecha:'2026-12-31',nota:'Llamar a Peña'}});await equivocada.save();
 assert.equal(equivocada.fields['cpanel-nota-texto'].value,'Llamar a Peña');assert.equal(equivocada.fields['cpanel-nota-texto'].disabled,true);
});
