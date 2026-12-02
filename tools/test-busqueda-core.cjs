const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const fuente=fs.readFileSync(require.resolve('../core-busqueda.js'),'utf8');

function entorno(){
  const abiertas=[];
  const ctx={currentUser:{rol:'admin'},MOVE_GYM_ID:4,clientesDB:[
    {id:1,nombre:"Ángela O'Neil",numero_cliente:340,gym_id:4},
    {id:2,nombre:"Ángela O'Neil",numero_cliente:341,gym_id:4,telefono:'55-1234-5678'},
    {id:3,nombre:'Javier',numero_cliente:342,gym_id:5}],
    pagos:[{cliente:'Sandra',gym_id:4},{cliente:'Otra sede',gym_id:5}],leads:[],coaches:[],
    contextoPagoGym:()=>({vista:4}),pagoGymVigente:()=>true,roleBlocksView:()=>false,
    roleOcultaDinero:()=>false,document:{getElementById:()=>null},go(){},
    abrirReservasSocio:id=>abiertas.push(id),openClientePanel:(n,id)=>abiertas.push(id??n)};
  const buscar=vm.runInNewContext(fuente+';resultadosBusquedaCore',ctx);
  return {ctx,buscar,abiertas};
}
test('Homónimos conservan su número e ID al buscar por nombre, teléfono o número de socio',()=>{
  const {buscar,abiertas}=entorno();
  assert.equal(buscar("angela o'neil").length,2);
  for(const q of ['#341','55 1234 5678']){
    const r=buscar(q);assert.equal(r.length,1);assert.match(r[0].sub,/#341/);r[0].action();
  }
  assert.deepEqual(abiertas,[2,2]);assert.equal(buscar('Javier').length,0);
});
test('La búsqueda respeta el contexto de la sede, el rol y los clientes históricos',()=>{
  const {ctx,buscar,abiertas}=entorno();
  const r=buscar('Sandra')[0];r.action();ctx.pagoGymVigente=()=>false;r.action();
  assert.deepEqual(abiertas,['Sandra']);
  ctx.roleOcultaDinero=()=>true;assert.equal(buscar('Sandra',true).filter(x=>x.cat==='Pagos').length,0);
  ctx.roleBlocksView=()=>true;assert.equal(buscar('Sandra',true).length,0);
});
