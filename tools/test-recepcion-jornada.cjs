const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../VELUM_Sistema_Interno.html'),'utf8');
const code=html.slice(html.indexOf('async function marcarPresenteReserva('),html.indexOf('\nasync function marcarAusenteReserva'));
function entorno(){
 const writes=[],messages=[];let release;const state={estado:'reservado',id:'r1',cliente_id:61,fecha:'2026-12-31',origen_mostrador:'mostrador'};
 const user={jwt:'a'},ctx={gym:33,user,token:'a',fecha:'2026-12-31',cupo:12};
 const e={window:{_dc:ctx},MOVE_GYM_ID:33,currentUser:user,_asistFechaSel:()=>ctx.fecha,roleBlocksView:()=>false,document:{getElementById:()=>null},toast:m=>messages.push(m),navigator:{},loadDetalleClase:async()=>{},_paqueteBloquea:async()=>false};
 e.window.supabaseClient={from(){let mutation=false,filters={};const q={select(){return q;},eq(k,v){filters[k]=v;return q;},update(){mutation=true;return q;},async maybeSingle(){
  if(mutation){writes.push(filters);if(state.estado!==filters.estado)return {data:null};state.estado='checkin';return {data:{id:'r1'}};}
  if(e.delay)await new Promise(r=>release=r);
  return e.readError?{error:{message:'failed'},data:null}:{data:{...state}};
 }};return q;}};
 vm.createContext(e);vm.runInContext(code,e);return {e,ctx,writes,messages,release:()=>release()};
}
test('llegada usa gimnasio, fecha y CAS; doble clic produce una escritura',async()=>{
 const t=entorno();t.e.delay=true;const a=t.e.marcarPresenteReserva('r1','María Peña',7,'18:00','Fuerza');const b=t.e.marcarPresenteReserva('r1','María Peña',7,'18:00','Fuerza');t.release();await Promise.all([a,b]);
 assert.equal(t.writes.length,1);assert.equal(t.writes[0].gym_id,33);assert.equal(t.writes[0].fecha,'2026-12-31');assert.equal(t.writes[0].estado,'reservado');
 t.e.delay=false;await t.e.marcarPresenteReserva('r1','María Peña',7,'18:00','Fuerza');assert.equal(t.writes.length,1);
});
test('cambiar gimnasio durante lectura impide escribir',async()=>{const t=entorno();t.e.delay=true;const p=t.e.marcarPresenteReserva('r1','Peña',7,'18:00','Fuerza');t.e.MOVE_GYM_ID=34;t.release();await p;assert.equal(t.writes.length,0);assert.equal(t.messages.length,0);});
test('cambiar sesión durante validación de paquete impide escribir',async()=>{const t=entorno();t.e._paqueteBloquea=async()=>{t.e.currentUser={jwt:'b'};return false;};await t.e.marcarPresenteReserva('r1','Peña',7,'18:00','Fuerza');assert.equal(t.writes.length,0);});
test('lectura fallida no registra llegada ni reporta éxito',async()=>{const t=entorno();t.e.readError=true;await t.e.marcarPresenteReserva('r1','Peña',7,'18:00','Fuerza');assert.equal(t.writes.length,0);assert.match(t.messages[0],/No se pudo confirmar/);assert.equal(t.ctx.llegadasPendientes.size,0);});
test('sin crédito conserva bloqueo existente',async()=>{const t=entorno();t.e._paqueteBloquea=async()=>true;await t.e.marcarPresenteReserva('r1','Peña',7,'18:00','Fuerza');assert.equal(t.writes.length,0);});
