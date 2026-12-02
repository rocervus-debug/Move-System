// Cada pendiente conserva persona, sede y operación al registrar un resultado.
window.CoreSeguimiento=(()=>{
  let dialogo,editor;
  const permitido=()=>currentUser && ['admin','staff','recepcion','superadmin'].includes(currentUser.rol);
  function boton(texto,accion){const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent=texto;b.onclick=accion;return b;}
  function nuevaVentana(titulo){
    const d=document.createElement('dialog');d.className='core-personas-dialogo';d.setAttribute('aria-label',titulo);
    const h=document.createElement('header'),t=document.createElement('h2');t.textContent=titulo;
    h.append(t,boton('Cerrar',()=>d.close()));d.append(h);document.body.append(d);return d;
  }
  async function leer(ctx,nombre,args){
    const rows=[];
    for(let pos=0;;){
      const {data,error,count}=await ctx.db.rpc(nombre,args,{count:'exact'}).range(pos,pos+199);
      if(!pagoGymVigente(ctx))throw Error('Sesión cambiada');
      if(error || !Array.isArray(data))throw Error('Consulta incompleta');
      rows.push(...data);pos+=data.length;
      if(!data.length || (count!=null?pos>=count:data.length<200))return rows;
    }
  }
  function renovaciones(personas,compras,estados,hoy){
    return personas.flatMap(c=>{
      const hist=CoreClientes.historialCliente(c,personas,compras);
      const e=CoreClientes.estado(c,CoreClientes.identidadPendiente(c,personas,compras)?null:estados[c.id],hist,hoy);
      return e.estado==='por-vencer' && e.vence?[{cliente_id:c.id,lead_id:null,tipo:'renovacion',fecha:hoy,ciclo:e.vence,estado:'pendiente',nombre:c.nombre,telefono:c.telefono,nota:'Vence '+fmtDate(e.vence)}]:[];
    });
  }
  function pendientesHoy(guardados,filas,hoy){
    const renovaciones=filas.filter(c=>c.estado==='por-vencer' && c.vence).map(c=>{
      const base={cliente_id:c.id,numero_cliente:c.numero_cliente,lead_id:null,tipo:'renovacion',fecha:hoy,ciclo:c.vence,estado:'pendiente',nombre:c.nombre,nota:'Vence '+fmtDate(c.vence)};
      const previa=guardados.find(s=>String(s.cliente_id)===String(c.id)&&s.tipo==='renovacion'&&s.ciclo===c.vence);
      return previa?{...base,...previa}:base;
    });
    return [...guardados.filter(s=>s.tipo!=='renovacion'),...renovaciones]
      .filter(s=>s.estado==='pendiente' && s.fecha && s.fecha<=hoy)
      .sort((a,b)=>a.fecha.localeCompare(b.fecha)||String(a.nombre).localeCompare(String(b.nombre)));
  }
  async function consultarHoy(ctx,filas,hoy){
    if(!permitido())return [];
    return pendientesHoy(await leer(ctx,'core_seguimiento_lista',{p_gym:ctx.vista}),filas,hoy);
  }
  function atender(task,onSaved){
    if(!permitido())return;
    if(task.tipo==='renovacion')CoreAlta.continuarCliente?.(task.cliente_id,'cobrar');
    else if(task.tipo==='prueba')CoreAlta.continuarPrueba?.(task.lead_id,task.cliente_convertido);
    else programar({...task,accion:'contactado',onSaved});
  }
  async function abrir(){
    if(!permitido())return;
    dialogo?.close();dialogo?.remove();
    const ctx=contextoPagoGym(),d=dialogo=nuevaVentana('Pendientes de seguimiento');
    const notice=document.createElement('p');notice.setAttribute('role','status');d.append(notice);
    const root=document.createElement('section');d.append(root);
    const vigente=()=>d.open && pagoGymVigente(ctx) && permitido();
    async function cargar(){
      root.replaceChildren();notice.textContent='Consultando pendientes…';
      try{
        const guardados=await leer(ctx,'core_seguimiento_lista',{p_gym:ctx.vista});
        if(!vigente())return;
        await Promise.all([loadClientesFromSupabase(),loadPagosFromSupabase(),loadLeadsFromSupabase()]);
        if(!vigente())return;
        const listo=typeof contextoClientesInicio!=='undefined' && contextoClientesInicio?.user===currentUser && contextoClientesInicio?.gym===MOVE_GYM_ID && contextoClientesInicio?.token===currentUser?.jwt &&
          typeof contextoPagosInicio!=='undefined' && contextoPagosInicio?.user===currentUser && contextoPagosInicio?.gym===MOVE_GYM_ID && contextoPagosInicio?.token===currentUser?.jwt;
        const personas=clientesDB.filter(c=>c.gym_id==null||String(c.gym_id)===String(ctx.vista));
        const estados={};let parcial=!listo;
        if(listo)for(let pos=0;pos<personas.length;pos+=100){
          const ids=personas.slice(pos,pos+100).map(c=>c.id);
          const {data,error}=await ctx.db.rpc('estado_paquetes_lista',{p_gym:ctx.vista,p_cliente_ids:ids,p_fecha:_hoyMX()});
          if(!vigente())return;
          if(error || !Array.isArray(data)){parcial=true;continue;}
          for(const row of data)if(ids.some(id=>String(id)===String(row.cliente_id)))estados[row.cliente_id]=row;
        }
        if(!vigente())return;
        const compras=pagos.filter(p=>p.gym_id==null||String(p.gym_id)===String(ctx.vista));
        const ren=listo?renovaciones(personas,compras,estados,_hoyMX()).map(r=>{
          const s=guardados.find(s=>String(s.cliente_id)===String(r.cliente_id)&&s.tipo==='renovacion'&&s.ciclo===r.ciclo);
          return s?{...r,...s}:r;
        }):[];
        const tareas=[...guardados.filter(s=>s.tipo!=='renovacion'),...ren].filter(s=>s.estado==='pendiente');
        tareas.sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.nombre.localeCompare(b.nombre));
        notice.textContent=parcial?'Las renovaciones están incompletas. Actualiza para volver a consultar.':tareas.length?'':'No hay seguimientos pendientes.';
        if(parcial)notice.append(' ',boton('Actualizar',cargar));
        for(const task of tareas){
          const article=document.createElement('article');article.className='core-personas-pendiente';
          const title=document.createElement('strong');title.textContent=task.nombre;
          const detail=document.createElement('p');detail.textContent=({contacto:'Contactar',prueba:'Prueba por agendar',renovacion:'Renovación próxima'}[task.tipo])+' · '+fmtDate(task.fecha)+(task.responsable?' · '+task.responsable:'');
          const note=document.createElement('p');note.textContent=task.nota||'';
          const actions=document.createElement('div');actions.className='core-personas-acciones';
          const abrirAccion=fn=>()=>{if(vigente())fn();};
          actions.append(boton('Registrar contacto',abrirAccion(()=>programar({...task,accion:'contactado',onSaved:cargar}))));
          actions.append(boton('Posponer',abrirAccion(()=>programar({...task,accion:'posponer',onSaved:cargar}))));
          if(task.tipo==='renovacion')actions.append(boton('Renovar',abrirAccion(()=>{d.close();CoreAlta.continuarCliente?.(task.cliente_id,'cobrar');})));
          else if(task.tipo==='prueba'){
            actions.append(boton('Agendar prueba',abrirAccion(()=>{d.close();CoreAlta.continuarPrueba?.(task.lead_id,task.cliente_convertido);})));
            if(task.cliente_convertido)actions.append(boton('Confirmar reserva',abrirAccion(()=>programar({...task,accion:'agendado',onSaved:cargar}))));
          }else actions.append(boton('Ver prospecto',abrirAccion(()=>{d.close();go('crm');openDetail(task.lead_id);})));
          article.append(title,detail,note,actions);root.append(article);
        }
      }catch{if(vigente()){notice.textContent='No se pudieron consultar los pendientes.';notice.append(' ',boton('Actualizar',cargar));}}
    }
    d.showModal();await cargar();
  }
  async function programar(options={}){
    if(!permitido())return;
    editor?.close();editor?.remove();
    const ctx=contextoPagoGym(),d=editor=nuevaVentana('Registrar seguimiento');
    const leadId=options.leadId||options.lead_id||null,clienteId=options.clienteId||options.cliente_id||null;
    if((!leadId && !clienteId)||(leadId && clienteId)){d.remove();return;}
    const form=document.createElement('form');
    form.innerHTML='<label>Motivo<select name="tipo"><option value="contacto">Próximo contacto</option><option value="prueba">Prueba por agendar</option><option value="renovacion">Renovación</option></select></label><label>Fecha<input type="date" name="fecha" required></label><label>Nota<textarea name="nota" maxlength="2000" rows="3"></textarea></label><label data-reserva hidden>Reserva<select name="reserva"></select></label><p role="status"></p><button class="btn btn-primary">Guardar seguimiento</button>';
    d.append(form);const f=form.elements,notice=form.querySelector('[role=status]'),save=form.querySelector('button');
    f.tipo.value=options.tipo||'contacto';f.tipo.disabled=Boolean(options.tipo)||Boolean(clienteId);
    if(clienteId)f.tipo.value='renovacion';else f.tipo.querySelector('[value=renovacion]').remove();
    f.fecha.value=options.fecha||_hoyMX();f.fecha.min=_hoyMX();f.nota.value=options.nota||'';
    const action=options.accion||'programar';if(action==='contactado'){f.fecha.value=_hoyMX();f.fecha.readOnly=true;}
    const vigente=()=>d.open && pagoGymVigente(ctx) && permitido();
    let operation=crypto.randomUUID(),key='',busy=false;
    d.showModal();
    if(action==='agendado'){
      form.querySelector('[data-reserva]').hidden=false;save.disabled=true;f.reserva.required=true;
      try{
        const {data,error}=await ctx.db.from('reservas').select('id,fecha,clase_hora,clase_tipo').eq('gym_id',ctx.vista).eq('cliente_id',options.cliente_convertido).in('estado',['reservado','checkin']).gte('fecha',_hoyMX()).order('fecha').limit(200);
        if(!vigente())return;
        if(error || !Array.isArray(data))throw Error();
        f.reserva.replaceChildren(new Option('Selecciona la reserva',''),...data.map(r=>new Option(fmtDate(r.fecha)+' · '+r.clase_hora+' · '+r.clase_tipo,r.id)));
        save.disabled=false;notice.textContent=data.length?'Confirma cuál reserva corresponde a la prueba.':'Esta persona todavía no tiene una reserva próxima.';
      }catch{if(vigente())notice.textContent='No se pudieron consultar las reservas. Cierra y vuelve a intentarlo.';}
    }
    form.onsubmit=async event=>{
      event.preventDefault();if(!vigente()||busy||!form.reportValidity())return;
      const args={p_gym:ctx.vista,p_lead:leadId,p_cliente:clienteId,p_tipo:f.tipo.value,p_fecha:f.fecha.value,p_accion:action,p_nota:f.nota.value.trim(),p_ciclo:options.ciclo||null,p_reserva:f.reserva.value||null};
      const next=JSON.stringify(args);if(next!==key){operation=crypto.randomUUID();key=next;}
      busy=true;save.disabled=true;notice.textContent='Guardando…';
      try{
        const {error}=await ctx.db.rpc('core_seguimiento_guardar',{...args,p_operacion:operation});
        if(!vigente())return;if(error)throw error;
        d.close();await loadLeadsFromSupabase();if(pagoGymVigente(ctx))options.onSaved?.();
      }catch(error){if(vigente())notice.textContent=error.code==='P0001'?error.message:'No se pudo confirmar el seguimiento. Reintenta para recuperar el resultado.';}
      finally{busy=false;if(vigente())save.disabled=false;}
    };
  }
  return {abrir,programar,renovaciones,pendientesHoy,consultarHoy,atender};
})();
