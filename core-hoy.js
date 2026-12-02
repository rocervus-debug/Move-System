// Inicio del gimnasio. Los accesos abren el directorio y la lista de asistencia existentes.
function abrirRenovacionesHoy(estado){
  if(roleBlocksView('clientes')) return;
  document.getElementById('clientes-search').value='';
  _cliPage=0;
  go('clientes',document.getElementById('nav-clientes'));
  setCliFiltroRapido(estado);
}

function pintarProximaClase(clases,ocupacion,ahora){
  const el=document.getElementById('gym-hoy-body');
  const reloj=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ahora).split(':');
  const minutos=Number(reloj[0])*60+Number(reloj[1]);
  const proxima=clases.find(c=>_horaToMinutes(c.hora)>=minutos && _horaToMinutes(c.hora)<1440);
  if(!proxima){
    el.innerHTML=clases.length?'<p class="core-hoy-vacio">Ya comenzaron todas las clases de hoy.</p>':'<p class="core-hoy-vacio">Hoy no hay clases programadas.</p>';
    return;
  }
  const inscritos=ocupacion?(ocupacion[proxima.id]||0)+(proxima.base_id?ocupacion[proxima.base_id]||0:0):null;
  const cupo=Number(proxima.cupo);
  const detalle=inscritos===null?'Ocupación por confirmar':cupo>0?inscritos+' de '+cupo+' lugares ocupados':inscritos+' lugares ocupados';
  const barra=cupo>0 && inscritos!==null?'<progress aria-label="Ocupación de la clase" max="'+cupo+'" value="'+Math.min(inscritos,cupo)+'"></progress>':'';
  const markup=`<button type="button" class="core-hoy-abrir" data-slot="${esc(String(proxima.id)).replace(/"/g,'&quot;')}" onclick="abrirClaseHoy(this.dataset.slot)">
    <span class="core-hoy-hora">${esc(fmtHoraClase(proxima.hora))}</span>
    <span class="core-hoy-nombre">${esc(proxima.tipo||'Clase')}</span>
    ${proxima.coach_nombre?'<span class="core-hoy-coach">'+esc(proxima.coach_nombre)+'</span>':''}
    <span class="core-hoy-ocupacion">${detalle}</span>${barra}
    <span class="core-hoy-accion">Abrir lista de clase <span aria-hidden="true">→</span></span></button>`;
  const boton=el.querySelector('.core-hoy-abrir');
  if(boton && el._ultimaClase===markup) return;
  const enfocado=boton && boton===document.activeElement;
  el.innerHTML=markup;
  el._ultimaClase=markup;
  if(enfocado) el.querySelector('button').focus({preventScroll:true});
}

let consultaInicioHoy=null;
let refrescoInicioHoy;
async function renderInicioHoy(){
  clearTimeout(refrescoInicioHoy);
  const el=document.getElementById('core-hoy'), cuerpo=document.getElementById('gym-hoy-body');
  const gym=MOVE_GYM_ID, user=currentUser, token=user?.jwt;
  const reservar=document.getElementById('core-reservar-lugar');
  if(reservar) reservar.hidden=!gym || !['admin','staff','recepcion','superadmin'].includes(user?.rol) || roleBlocksView('asistencia');
  el.hidden=_gymVertical!=='gym' || !gym || !user;
  if(document.hidden || el.hidden || !document.getElementById('v-dashboard').classList.contains('active')) return;
  const fecha=_hoyMX();
  const ahora=new Date();
  document.getElementById('core-hoy-fecha').textContent=ahora.toLocaleDateString('es-MX',{timeZone:'America/Mexico_City',weekday:'long',day:'numeric',month:'long'});
  if(consultaInicioHoy?.gym===gym && consultaInicioHoy.user===user && consultaInicioHoy.token===token && consultaInicioHoy.fecha===fecha && consultaInicioHoy.cargando) return;
  const anterior=consultaInicioHoy;
  const consulta=consultaInicioHoy={gym,user,token,fecha,cargando:true};
  if(!anterior || anterior.gym!==gym || anterior.user!==user || anterior.token!==token || anterior.fecha!==fecha)
    cuerpo.innerHTML='<p class="core-hoy-vacio" role="status">Consultando la agenda…</p>';
  const vigente=()=>pagoGymVigente(ctx) && consultaInicioHoy===consulta && MOVE_GYM_ID===gym && currentUser===user && token===currentUser?.jwt && _gymVertical==='gym' && fecha===_hoyMX();
  const tareas=document.getElementById('core-hoy-pendientes');
  const planes=document.getElementById('core-hoy-planes-estado');
  document.querySelector('.core-hoy-pendientes').hidden=roleBlocksView('crm') || !['admin','staff','recepcion','superadmin'].includes(user.rol);
  document.querySelector('.core-hoy-renovaciones').hidden=roleBlocksView('clientes');
  const ctx=contextoPagoGym();
  const operaciones=renderPendientesInicio(ctx,vigente,fecha,tareas,planes);
  try{
    const [clases,ocupacion]=await Promise.all([_horariosEfectivosFecha(fecha,_hovDiaNombre(fecha),true),_gymHoyOcupacion(fecha,gym)]);
    if(vigente()){
      pintarProximaClase(clases,ocupacion?.porClase,new Date());
      window._mhwCheckins=ocupacion?.asistencias;
      for(const id of ['mhw-checkins','kpi-checkins-hoy']) document.getElementById(id).textContent=ocupacion?.asistencias??'—';
    }
  }catch{
    if(vigente()) cuerpo.innerHTML='<p class="core-hoy-vacio">No se pudo consultar la agenda.</p><button type="button" class="btn btn-outline" onclick="renderInicioHoy()">Reintentar</button>';
  }finally{
    await operaciones;
    consulta.cargando=false;
    if(vigente() && !document.hidden && document.getElementById('v-dashboard').classList.contains('active'))
      refrescoInicioHoy=setTimeout(()=>renderInicioHoy(),60000);
  }
}

// El conteo usa exactamente los estados del directorio, también para homónimos.
async function renderPendientesInicio(ctx,vigente,fecha,root,notice){
  const proximos=document.getElementById('core-hoy-por-vencer'),vencidos=document.getElementById('core-hoy-vencido');
  proximos.textContent=vencidos.textContent='—';
  notice.textContent='Consultando planes…';root.replaceChildren();
  const aviso=document.createElement('p');aviso.className='core-hoy-vacio';aviso.textContent='Consultando pendientes…';root.append(aviso);
  if(roleBlocksView('clientes'))return;
  let filas=[],planesCompletos=false;
  const reintentar=el=>{
    const b=document.createElement('button');b.type='button';b.className='core-hoy-link';b.textContent='Reintentar';
    b.onclick=async()=>{if(!vigente())return;b.disabled=true;await Promise.all([loadClientesFromSupabase(),loadPagosFromSupabase()]);if(vigente())renderInicioHoy();};el.append(' ',b);
  };
  try{
    const datos=await CoreClientes.consultar(ctx,vigente);
    if(!vigente())return;
    filas=datos.filas;planesCompletos=!datos.parcial;
    // Un total parcial no se presenta como el total definitivo del gimnasio.
    if(!datos.parcial){
      proximos.textContent=filas.filter(f=>f.estado==='por-vencer').length;
      vencidos.textContent=filas.filter(f=>f.estado==='vencido').length;
      notice.textContent='Mismos estados que en Clientes.';
    }else{notice.textContent=filas.filter(f=>f.estado==='por-confirmar').length+' planes por confirmar. Revisa Clientes.';reintentar(notice);}
  }catch{if(!vigente())return;notice.textContent='No se pudieron confirmar los planes.';reintentar(notice);}
  if(roleBlocksView('crm'))return;
  try{
    const tasks=await CoreSeguimiento.consultarHoy(ctx,filas,fecha);
    if(!vigente())return;
    root.replaceChildren();
    if(!tasks.length){aviso.textContent=planesCompletos?'No hay seguimientos pendientes para hoy.':'No hay contactos pendientes confirmados. Falta confirmar las renovaciones.';root.append(aviso);return;}
    for(const task of tasks.slice(0,5)){
      const fila=document.createElement('article');fila.className='core-hoy-tarea';
      const texto=document.createElement('div'),nombre=document.createElement('strong'),detalle=document.createElement('p');
      nombre.textContent=task.nombre;
      detalle.textContent=(task.cliente_id!=null?'Socio #'+(task.numero_cliente??task.cliente_id)+' · ':'')+(task.fecha<fecha?'Atrasado · '+fmtDate(task.fecha):'Hoy')+' · '+({renovacion:'Renovación',prueba:'Prueba por agendar',contacto:'Contactar'}[task.tipo]||'Seguimiento');
      texto.append(nombre,detalle);
      const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent=({renovacion:'Renovar',prueba:'Agendar',contacto:'Registrar contacto'}[task.tipo]||'Atender');
      b.onclick=()=>{if(vigente())CoreSeguimiento.atender(task,()=>{if(vigente())renderInicioHoy();});};
      fila.append(texto,b);root.append(fila);
    }
    if(tasks.length>5){const resto=document.createElement('p');resto.className='core-hoy-vacio';resto.textContent='Y '+(tasks.length-5)+' pendientes más. Abre Ver todos para revisarlos.';root.append(resto);}
  }catch{if(vigente()){root.replaceChildren();aviso.textContent='No se pudieron consultar los seguimientos.';root.append(aviso);reintentar(root);}}
}

document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && document.getElementById('v-dashboard')?.classList.contains('active')) renderInicioHoy();
});
