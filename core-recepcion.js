// Mostrador por identidad: consulta el contexto y abre los flujos existentes.
window.CoreRecepcion=(()=>{
  let turno=0, contexto=null, filas=[], seleccion=null;
  const root=()=>document.getElementById('core-recepcion');
  const permitido=()=>puedeReservarMostrador() && !roleBlocksView('clientes');
  const mismaSede=c=>c && pagoGymVigente(c) && permitido();
  function nodo(tag,text,clase){const e=document.createElement(tag);e.textContent=text;if(clase)e.className=clase;return e;}
  function boton(text,accion){const b=nodo('button',text,'btn btn-outline');b.type='button';b.onclick=accion;return b;}
  function coincide(c,q){
    const n=CoreClientes.normalizar(q);
    return n && [c.nombre,c.telefono,c.numero_cliente,c.id,c.email].some(v=>CoreClientes.normalizar(v).includes(n));
  }
  function iniciar(){
    const el=root();if(!el)return;
    el.hidden=!permitido();if(el.hidden){turno++;filas=[];seleccion=null;return;}
    const input=el.querySelector('input');
    const pendiente=window._reservaPersonaPendiente;
    if(pendiente && (!pagoGymVigente(pendiente.ctx) || pendiente.recepcion && pendiente.fecha!==_asistFechaSel()))window._reservaPersonaPendiente=null;
    if(!mismaSede(contexto)){input.value='';filas=[];seleccion=null;}
    contexto=contextoPagoGym();
    if(input.value.trim())buscar();
    else {turno++;el.querySelector('[data-resultados]').replaceChildren();el.querySelector('[data-aviso]').textContent='Busca a una persona para ver su plan y sus reservas del día seleccionado.';}
  }
  async function buscar(){
    const el=root();if(!el || !permitido())return;
    const input=el.querySelector('input'),lista=el.querySelector('[data-resultados]'),aviso=el.querySelector('[data-aviso]');
    const ctx=contextoPagoGym(),fecha=_asistFechaSel(),t=++turno,q=input.value.trim();contexto=ctx;seleccion=null;
    window._reservaPersonaPendiente=null;
    const vigente=()=>t===turno && mismaSede(ctx) && fecha===_asistFechaSel() && el.isConnected;
    lista.replaceChildren();filas=[];
    if(!q){aviso.textContent='Busca a una persona para ver su plan y sus reservas del día seleccionado.';return;}
    aviso.textContent='Consultando clientes y planes…';
    try{
      const listo=x=>x?.gym===ctx.vista && x.user===ctx.user && x.token===ctx.jwt;
      const cargas=[];
      if(!listo(contextoClientesInicio))cargas.push(loadClientesFromSupabase());
      if(!listo(contextoPagosInicio))cargas.push(loadPagosFromSupabase());
      if(cargas.length)await Promise.all(cargas);
      if(!vigente())return;
      const carga=await CoreClientes.consultar(ctx,vigente);
      if(!vigente())return;
      if(!carga || !Array.isArray(carga.filas))throw new Error('directorio');
      filas=carga.filas.filter(c=>coincide(c,q));
      aviso.textContent=filas.length?(filas.length>12?'Hay '+filas.length+' coincidencias. Precisa la búsqueda; se muestran las primeras 12.':'Elige a la persona para continuar.'):'No se encontraron clientes. Prueba con su número o teléfono.';
      for(const c of filas.slice(0,12)){
        const b=boton('',()=>{if(vigente())seleccionar(c,ctx,fecha);});b.classList.add('core-recepcion-persona');
        b.append(nodo('strong',c.nombre),nodo('span','Socio #'+(c.numero_cliente??c.id)+(c.telefono?' · '+c.telefono:'')),nodo('span',c.label+' · '+c.detalle));lista.append(b);
      }
    }catch{
      if(vigente()){aviso.textContent='No se pudo consultar el directorio.';lista.append(boton('Reintentar',buscar));}
    }
  }
  async function seleccionar(c,ctx,fecha){
    const el=root(),lista=el.querySelector('[data-resultados]'),aviso=el.querySelector('[data-aviso]');
    const t=++turno;seleccion=c.id;window._reservaPersonaPendiente=null;
    const vigente=()=>t===turno && seleccion===c.id && mismaSede(ctx) && fecha===_asistFechaSel();
    if(!mismaSede(ctx))return;
    lista.replaceChildren();aviso.textContent='Consultando reservas…';
    const card=nodo('section','','core-recepcion-ficha');card.append(nodo('h3',c.nombre),nodo('p','Socio #'+(c.numero_cliente??c.id)+(c.telefono?' · '+c.telefono:'')),nodo('p',c.label+' · '+c.detalle));lista.append(card);
    const acciones=nodo('div','','core-recepcion-acciones');card.append(acciones);
    acciones.append(boton('Ver ficha',()=>{if(vigente())openClientePanel(c.nombre,c.id);}));
    if(!roleBlocksView('pagos'))acciones.append(boton(['vencido','sin-plan','por-vencer'].includes(c.estado)?'Renovar plan':'Cobrar',()=>{if(vigente())CoreAlta.continuarCliente(c.id,'cobrar');}));
    const reservas=nodo('div','','core-recepcion-reservas');card.append(reservas);
    try{
      const [{data,error},clases]=await Promise.all([
        ctx.db.from('reservas').select('id,cliente_id,horario_id,clase_hora,clase_tipo,estado,fecha').eq('gym_id',ctx.vista).eq('cliente_id',c.id).eq('fecha',fecha).in('estado',['reservado','checkin','ausente']),
        _horariosEfectivosFecha(fecha,_hovDiaNombre(fecha),true)
      ]);
      if(!vigente())return;
      if(error || !Array.isArray(data) || !Array.isArray(clases))throw new Error('reservas');
      aviso.textContent='Reservas del '+new Date(fecha+'T12:00:00').toLocaleDateString('es-MX',{day:'numeric',month:'long'})+'. La llegada se confirma en la lista de clase.';
      if(!data.length)reservas.append(nodo('p','Sin reservas para este día.'));
      for(const r of data){
        const clase=clases.find(h=>String(h.id)===String(r.horario_id)||h.base_id!=null&&String(h.base_id)===String(r.horario_id));
        const item=nodo('div','','core-recepcion-reserva');
        item.append(nodo('span',(r.clase_hora?fmtHoraClase(r.clase_hora)+' · ':'')+(r.clase_tipo||'Clase')+' · '+({reservado:'Reservado',checkin:'Llegada registrada',ausente:'No asistió'}[r.estado]||r.estado)));
        if(clase)item.append(boton(r.estado==='reservado'?'Abrir llegada':'Ver lista',async()=>{
          if(!vigente())return;
          window._reservaPersonaPendiente=null;
          await abrirDetalleClase(clase.id,clase.hora,clase.tipo,clase.coach_nombre,clase.cupo,clase.base_id||null);
          if(!vigente())return;
          const row=document.getElementById('prow-'+r.id);if(row){row.scrollIntoView({block:'center'});row.tabIndex=-1;row.focus({preventScroll:true});}
        }));
        else item.append(nodo('small','Clase no disponible en la agenda. Revisa la reserva en la ficha.'));
        reservas.append(item);
      }
      acciones.append(boton(data.length?'Reservar otra clase':'Reservar lugar',()=>{
        if(!vigente())return;window._reservaPersonaPendiente={ctx,cliente:c,fecha,recepcion:true};
        document.getElementById('asist-clases-list').scrollIntoView({block:'start',behavior:'smooth'});toast('Elige una clase para '+c.nombre+'.');
      }));
    }catch{
      if(vigente()){aviso.textContent='No se pudieron confirmar las reservas. No se ha registrado ninguna llegada.';reservas.append(boton('Reintentar reservas',()=>{if(vigente())seleccionar(c,ctx,fecha);}));}
    }
  }
  return {iniciar,buscar,coincide};
})();
