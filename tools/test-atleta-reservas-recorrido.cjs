// Contratos del recorrido de clases, con red y sesiones sintéticas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname,'../atleta.html'),'utf8');
const segment = (start,end) => src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const code = segment('function _disponibilidadClase(', 'function _claseById(')
  + segment('function openClassDetail(', '// ── Meta Picker')
  + segment('function renderClasesView(', '// Convierte "6:00am"')
  + segment('const _waitlistOperaciones =', '// ── Login ─');
const key = 'h1_2099-12-31';
const entry = {id:'w1',gym_id:'gymA',portal_token:'tokenA',horario_id:'h1',fecha:'2099-12-31',estado:'espera',posicion:1};
function fixture(){
  const nodes = {}, messages = [], requests = [];
  const horario = {id:'h1',cupo:5,tipo:'Niñez y movilidad',hora:'10:00',dia:'Jueves'};
  const button={disabled:false,textContent:'ESPERA'};
  const c={
    portalData:{gym:{id:'gymA'},cliente:{portal_token:'tokenA',nombre:'Iñaki Peña',membresiaOk:true}},
    clasesCupos:{[key]:5},clasesNombres:{},clasesReservas:{},clasesWaitlist:{},clasesWaitlistN:{},clasesCancelaciones:{},clasesActiveDia:'Jueves',
    _claseById:()=>horario,_clasesEfectivas:()=>[horario],_fechaForDia:()=> '2099-12-31',
    _localDate:()=> '2026-12-02',DIAS:['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'],
    _fLugares:()=>false,_fWaitlist:()=>true,_planReserva:()=>true,esc:String,
    $:id=>nodes[id] ||= {style:{}},openSheet:()=>{},closeSheet:()=>{},
    _sbHeaders:()=>({Authorization:'Bearer fixtureA'}),SUPABASE_URL:'https://fixture.invalid',
    document:{querySelector:()=>button},confirm:()=>true,showToast:x=>messages.push(x),
    URLSearchParams,console,
    fetch:async(url,opts)=>{requests.push({url,opts});return {ok:true,headers:{get:()=> '0-0/0'},json:async()=>[{...entry,estado:opts.method==='PATCH'?'cancelado':'espera'}]};},
  };
  vm.createContext(c);vm.runInContext(code,c);
  return {c,nodes,messages,requests,horario,button};
}
(async()=>{
  for(const [cap,used,expected] of [[5,5,'UNIRSE A LISTA ESPERA'],[5,4,'RESERVAR CLASE'],[undefined,0,'ACTUALIZAR DISPONIBILIDAD'],[5,undefined,'ACTUALIZAR DISPONIBILIDAD'],[5,null,'ACTUALIZAR DISPONIBILIDAD'],[5,'oops','ACTUALIZAR DISPONIBILIDAD'],[5,'','ACTUALIZAR DISPONIBILIDAD']]){
    const {c,nodes,horario}=fixture();horario.cupo=cap;
    if(used===undefined)delete c.clasesCupos[key];else c.clasesCupos[key]=used;
    c.openClassDetail(key);c.renderClasesView([]);
    assert.ok(nodes['class-detail-content'].innerHTML.includes(expected));
    const card=nodes['cls-content'].innerHTML;
    assert.ok(card.includes(expected==='RESERVAR CLASE'?'>RESERVAR<':expected==='UNIRSE A LISTA ESPERA'?'>ESPERA<':'>ACTUALIZAR<'));
    assert.ok(!nodes['class-detail-content'].innerHTML.includes('10<small>libres'));
    if(used > 0) assert.ok(!nodes['class-detail-content'].innerHTML.includes('Sé el primero'));
  }
  console.log('OK agenda y detalle: llena 5/5, disponible 4/5, capacidad ausente y ocupación ausente; fecha día31 y ñ.');
  {
    const {c,nodes,messages,requests}=fixture();c.clasesWaitlist[key]={...entry};c._planReserva=()=>false;
    c.openClassDetail(key);c.renderClasesView([]);
    assert.match(nodes['class-detail-content'].innerHTML,/SALIR DE LA LISTA/);
    assert.match(nodes['cls-content'].innerHTML,/SALIR DE ESPERA/);
    c.confirm=()=>false;await c.salirWaitlist('w1',key);assert.equal(requests.length,0);
    c.confirm=()=>true;await c.salirWaitlist('w1',key);assert.equal(c.clasesWaitlist[key],undefined);
    const url=new URL(requests[0].url);assert.equal(url.searchParams.get('gym_id'),'eq.gymA');assert.equal(url.searchParams.get('portal_token'),'eq.tokenA');assert.equal(url.searchParams.get('estado'),'eq.espera');
    assert.equal(requests[0].opts.headers.Prefer,'return=representation');assert.ok(messages.includes('Saliste de la lista de espera.'));
  }
  console.log('OK salida accesible aun con plan vencido, confirmación y filtros por gym/socio/estado.');
  for(const response of [{ok:true,json:async()=>[]},{ok:true,status:204,json:async()=>{throw Error('empty');}},{ok:false,json:async()=>[]}]){
    const {c,messages}=fixture();c.clasesWaitlist[key]={...entry};c.fetch=async()=>response;
    await c.salirWaitlist('w1',key);assert.ok(c.clasesWaitlist[key]);assert.ok(messages.every(m=>m!=='Saliste de la lista de espera.'));
  }
  console.log('OK ninguna salida ficticia ante cero filas, 204 vacío o error.');
  for(const action of ['enter','leave']){
    const {c,messages}=fixture();if(action==='leave')c.clasesWaitlist[key]={...entry};
    let finish,count=0;c.fetch=()=>{count++;return new Promise(resolve=>finish=resolve);};
    const run=()=>action==='leave'?c.salirWaitlist('w1',key):c.entrarWaitlist('h1','2099-12-31','Clase','10:00');
    const p=run();await run();assert.equal(count,1);
    c.portalData={gym:{id:'gymB'},cliente:{portal_token:'tokenB'}};
    finish({ok:true,headers:{get:()=> '0-0/0'},json:async()=>[{...entry,estado:'cancelado'}]});await p;
    assert.equal(count,1);assert.equal(messages.length,0);
    if(action==='leave')assert.ok(c.clasesWaitlist[key]);else assert.equal(c.clasesWaitlist[key],undefined);
  }
  console.log('OK doble clic no duplica peticiones; respuesta tardía no modifica otra sesión ni continúa POST.');
  {
    const {c,requests}=fixture();await c.entrarWaitlist('h1','2099-12-31','Clase','10:00');
    assert.equal(requests.length,2);assert.equal(c.clasesWaitlist[key].id,'w1');
    assert.equal(JSON.parse(requests[1].opts.body).cliente_nombre,'Iñaki Peña');
    await c.entrarWaitlist('h1','2099-12-31','Clase','10:00');assert.equal(requests.length,2);
  }
  console.log('OK alta comprobada y existente no duplicada.');
  for(const action of ['enter','leave']){
    const {c,messages}=fixture();c.renderClasesView=()=>{throw Error('render failed');};
    if(action==='leave'){c.clasesWaitlist[key]={...entry};await c.salirWaitlist('w1',key);assert.equal(c.clasesWaitlist[key],undefined);}
    else {await c.entrarWaitlist('h1','2099-12-31','Clase','10:00');assert.equal(c.clasesWaitlist[key].id,'w1');}
    assert.ok(messages.at(-1).includes('Actualiza las clases para ver el cambio.'));
    assert.ok(messages.every(m=>!m.includes('No se pudo comprobar')));
  }
  console.log('OK error visual posterior conserva éxito de alta/salida comprobadas.');

})().catch(e=>{console.error(e);process.exitCode=1;});
