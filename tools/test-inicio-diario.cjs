const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../core-hoy.js'), 'utf8');

function inicio() {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { classList: { contains: () => true }, querySelector: () => null, replaceChildren(){}, append(){} });
    return elements.get(id);
  };
  const user = {id: 1,rol:'admin',jwt:'qa'};
  const app = vm.createContext({
    document: {getElementById: get, querySelector:get, createElement:()=>({append(){},replaceChildren(){}}), addEventListener() {}}, window: {},
    roleBlocksView:()=>false, _hoyMX:()=> '2026-11-27',
    clearTimeout() {}, setTimeout() {}, MOVE_GYM_ID: 10, currentUser: user,
    _gymVertical: 'gym', _asistFechaSel_offset: () => '2026-11-27', _hovDiaNombre: () => 'Viernes',
    _horaToMinutes: h => Number(h.slice(0,2))*60 + Number(h.slice(3,5)),
    esc: String, fmtHoraClase: String,
    contextoPagoGym:()=>({vista:app.MOVE_GYM_ID,user:app.currentUser,jwt:app.currentUser.jwt,rol:app.currentUser.rol}),
    pagoGymVigente:ctx=>ctx.vista===app.MOVE_GYM_ID && ctx.user===app.currentUser && ctx.jwt===app.currentUser.jwt && ctx.rol===app.currentUser.rol,
    CoreClientes:{consultar:async ctx=>{
      if(ctx.vista!==10)throw Error('Directorio pendiente');
      return {parcial:false,filas:[{id:1,estado:'por-vencer'},{id:2,estado:'vencido'},{id:3,estado:'congelado'},{id:4,estado:'sin-plan'}]};
    }},
    CoreSeguimiento:{consultarHoy:async()=>[]},
    _horariosEfectivosFecha: async () => [], _gymHoyOcupacion: async () => ({porClase:{},asistencias:0})
  });
  vm.runInContext(source, app);
  return {get, app};
}

test('Inicio cuenta sólo socios del directorio y evita mostrar datos de otro gimnasio', async () => {
  const {get, app} = inicio();
  let resolver;
  app._horariosEfectivosFecha = () => new Promise(resolve => {resolver=resolve;});
  const lectura = app.renderInicioHoy();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get('core-hoy-vencido').textContent, 1);
  assert.equal(get('core-hoy-por-vencer').textContent, 1);
  app.MOVE_GYM_ID=12;
  app._horariosEfectivosFecha=async () => [];
  await app.renderInicioHoy();
  resolver([{id:99,hora:'23:59',tipo:'Clase anterior'}]);
  await lectura;
  assert.equal(get('core-hoy-vencido').textContent,'—');
  assert.match(get('gym-hoy-body').innerHTML,/Hoy no hay clases/);
});

test('La próxima clase suma reservas de plantilla y excepción y distingue la ocupación desconocida', () => {
  const {get, app} = inicio();
  const clases=[{id:1,hora:'06:00',tipo:'Movilidad'}, {id:2,base_id:3,hora:'09:00',tipo:'Fuerza',cupo:10}];
  const ahora = new Date('2026-11-27T08:59:00-06:00');
  app.pintarProximaClase(clases,{2:1,3:2},ahora);
  assert.match(get('gym-hoy-body').innerHTML,/3 de 10 lugares ocupados/);
  assert.match(get('gym-hoy-body').innerHTML,/data-slot="2"/);
  app.pintarProximaClase(clases,null,ahora);
  assert.match(get('gym-hoy-body').innerHTML,/Ocupación por confirmar/);
  app.pintarProximaClase(clases,{},new Date('2026-11-27T20:00:00-06:00'));
  assert.match(get('gym-hoy-body').innerHTML,/Ya comenzaron todas/);
});
