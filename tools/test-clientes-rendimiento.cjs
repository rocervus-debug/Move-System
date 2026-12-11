const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../core-clientes.js'),'utf8');
function fixture(){
 const elements=new Map(),requests=[];let hoy='2026-12-31',now=1000;
 const node=()=>({children:[],append(...v){this.children.push(...v)},prepend(...v){this.children.unshift(...v)},replaceChildren(...v){this.children=v},setAttribute(){},remove(){},after(){}});
 const get=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id)};get('clientes-search').value='';
 const db={rpc:(_,args)=>new Promise(resolve=>requests.push({args,resolve}))};
 const user={id:1,gym_id:30,jwt:'qa',rol:'admin'};
 const app={window:{supabaseClient:db},document:{getElementById:get,querySelector:get,createElement:node},sessionStorage:{setItem(){}},
  Date:class extends Date{static now(){return now}},MOVE_GYM_ID:30,currentUser:user,_cliEstado:'todos',_cliPage:0,
  clientesDB:Array.from({length:327},(_,i)=>({id:i+1,gym_id:30,nombre:i===326?'Peña José':'Socio '+i,numero_cliente:i+1})),
  pagos:[],leads:[],roleBlocksView:()=>false,esPaseDia:()=>false,fmtDate:String,_hoyMX:()=>hoy,
  contextoPagoGym:()=>({vista:app.MOVE_GYM_ID,user:app.currentUser,jwt:app.currentUser.jwt,rol:app.currentUser.rol,db}),
  pagoGymVigente:c=>c.vista===app.MOVE_GYM_ID&&c.user===app.currentUser&&c.jwt===app.currentUser.jwt&&c.rol===app.currentUser.rol};
 const bind=()=>{app.contextoClientesInicio=app.contextoPagosInicio={gym:app.MOVE_GYM_ID,user:app.currentUser,token:app.currentUser.jwt}};bind();
 vm.runInNewContext(source,app);const core=app.window.CoreClientes;
 const reply=(r,error=false)=>r.resolve(error?{error:{message:'sin conexión'}}:{data:r.args.p_cliente_ids.map(cliente_id=>({cliente_id,membresia:false,restantes:0}))});
 async function drain(start=0){for(let i=start;i<requests.length;i++){reply(requests[i]);await new Promise(setImmediate);}}
 return {app,core,requests,get,reply,drain,bind,date:v=>hoy=v,clock:v=>now=v};
}
test('327 identidades visibles antes de red; búsquedas y páginas comparten los 14 lotes',async()=>{
 const f=fixture(),t=performance.now(),first=f.core.render();
 assert.equal(f.get('clientes-list').children.length,50);assert.ok(performance.now()-t<200);
 assert.match(f.get('clientes-kpis').textContent,/Planes por confirmar/);assert.equal(f.requests.length,1);
 f.get('clientes-search').value='pena jose';const search=f.core.render();
 assert.equal(f.get('clientes-list').children.length,1);assert.equal(f.requests.length,1);
 f.get('clientes-search').value='';f.app._cliPage=1;const page=f.core.render();
 const shared=f.core.consultar(f.app.contextoPagoGym());await f.drain();await Promise.all([first,search,page,shared]);
 assert.equal(f.requests.length,14);assert.match(f.get('clientes-kpis').textContent,/327 clientes · 0 activos/);
 const count=f.requests.length;f.app._cliEstado='sin-plan';await f.core.render();f.app._cliPage=2;await f.core.render();
 assert.equal(f.requests.length,count);
});
test('Fichas solicitan un estado fresco sólo del socio, aunque exista caché del directorio',async()=>{
 const f=fixture(),p=f.core.render();await f.drain();await p;
 const fresh=f.core.consultar(f.app.contextoPagoGym(),()=>true,[327]);assert.deepEqual(Array.from(f.requests.at(-1).args.p_cliente_ids),[327]);
 f.reply(f.requests.at(-1));assert.equal((await fresh).filas.length,1);
});
for(const kind of ['gym','jwt','user','role','date','payments','clients','invalidate','ttl'])test('Invalida instantánea por '+kind,async()=>{
 const f=fixture(),p=f.core.render();await f.drain();await p;const n=f.requests.length;
 if(kind==='gym'){f.app.MOVE_GYM_ID=31;f.app.currentUser={...f.app.currentUser,gym_id:31};f.app.clientesDB=[{id:900,gym_id:31,nombre:'Otra sede'}];f.bind()}
 if(kind==='jwt'){f.app.currentUser.jwt='renovado';f.bind()}
 if(kind==='user'){f.app.currentUser={...f.app.currentUser,id:2};f.bind()}
 if(kind==='role')f.app.currentUser.rol='recepcion';
 if(kind==='date')f.date('2027-01-01');
 if(kind==='payments')f.app.pagos=[];
 if(kind==='clients')f.app.clientesDB=[...f.app.clientesDB];
 if(kind==='invalidate')f.core.invalidar();
 if(kind==='ttl')f.clock(32000);
 const next=f.core.render();assert.equal(f.requests.length,n+1);await f.drain(n);await next;
});
test('Respuesta vieja no se publica ni inicia más lotes después de cambiar gimnasio',async()=>{
 const f=fixture(),old=f.core.render(),req=f.requests[0];
 f.app.MOVE_GYM_ID=31;f.app.currentUser={...f.app.currentUser,gym_id:31};f.app.clientesDB=[{id:900,gym_id:31,nombre:'Otra sede'}];f.bind();
 const next=f.core.render();f.reply(f.requests[1]);await next;f.reply(req);await old;
 assert.equal(f.requests.length,2);assert.equal(f.get('clientes-list').children[0].children[0].children[0].textContent,'Otra sede');
});
test('Fallo de lote no inventa planes; filtro durante carga declara resultado provisional',async()=>{
 const f=fixture();f.app._cliEstado='activo';const p=f.core.render();assert.equal(f.get('clientes-list').children.length,50);
 assert.match(f.get('clientes-estado').textContent,/filtro se aplicará al terminar/);
 f.reply(f.requests[0],true);await new Promise(setImmediate);await f.drain(1);await p;
 assert.match(f.get('clientes-estado').textContent,/25 planes por confirmar/);
 assert.equal(f.get('clientes-list').children.length,1);assert.match(f.get('clientes-list').children[0].textContent,/No hay clientes/);
});
test('Datos ajenos e IDs ajenos devueltos no entran al directorio',async()=>{
 const f=fixture();f.app.clientesDB=[{id:1,gym_id:30,nombre:'Propio'},{id:999,gym_id:31,nombre:'Ajeno'}];
 const p=f.core.consultar(f.app.contextoPagoGym());f.requests[0].resolve({data:[{cliente_id:999,membresia:true},{cliente_id:1,restantes:0}]});
 const r=await p;assert.equal(r.filas.length,1);assert.equal(r.filas[0].id,1);assert.equal(r.filas[0].estado,'sin-plan');
});
