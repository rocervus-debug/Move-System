// El alta conserva su identificador de operación mientras se reintenta.
window.CoreAlta=(()=>{
  let dialogo;
  function permitido(){return currentUser && ['admin','staff','recepcion','superadmin'].includes(currentUser.rol);}
  function abrir({leadId=null}={}){
    if(!permitido())return;
    dialogo?.close();dialogo?.remove();
    const ctx=contextoPagoGym(),lead=leadId?leads.find(l=>String(l.id)===String(leadId)):null;
    if(leadId && (!lead || (lead.gym_id!=null && String(lead.gym_id)!==String(ctx.vista))))return;
    const d=dialogo=document.createElement('dialog');d.className='core-personas-dialogo';d.setAttribute('aria-label',lead?'Convertir a cliente':'Agregar persona');
    d.innerHTML='<form><header><h2></h2><button type="button" data-cerrar>Cerrar</button></header><label>Tipo de persona<select name="tipo"><option value="cliente">Cliente</option><option value="prospecto">Prospecto</option></select></label><label>Nombre<input name="nombre" required maxlength="200" autocomplete="name"></label><label>Correo<input name="email" type="email" maxlength="254" autocomplete="email"></label><label>Teléfono<input name="telefono" type="tel" maxlength="30" autocomplete="tel"></label><p data-aviso role="status"></p><div data-coincidencias></div><button class="btn btn-primary" data-guardar>Guardar persona</button></form><section data-resultado hidden></section>';
    document.body.append(d);
    const form=d.querySelector('form'),fields=form.elements,notice=d.querySelector('[data-aviso]'),matches=d.querySelector('[data-coincidencias]'),save=d.querySelector('[data-guardar]');
    let operation=crypto.randomUUID(),payloadKey='',busy=false;
    const vigente=()=>d.open && pagoGymVigente(ctx) && permitido();
    d.querySelector('h2').textContent=lead?'Convertir a cliente':'Agregar persona';
    if(lead){fields.tipo.value='cliente';fields.tipo.disabled=true;fields.nombre.value=lead.nombre||'';fields.email.value=lead.email||'';fields.telefono.value=lead.tel||'';}
    function requisitos(){fields.email.required=fields.tipo.value==='cliente';fields.telefono.required=fields.tipo.value==='prospecto';}
    fields.tipo.onchange=requisitos;requisitos();
    d.querySelector('[data-cerrar]').onclick=()=>d.close();
    function boton(label,action){const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent=label;b.onclick=()=>{if(vigente())action();};return b;}
    async function terminar(result){
      form.hidden=true;
      const section=d.querySelector('[data-resultado]');section.hidden=false;section.replaceChildren();
      const title=document.createElement('h3');title.textContent=result.nombre+' guardado';section.append(title);
      const info=document.createElement('p');info.textContent='La persona quedó registrada. Elige el siguiente paso.';section.append(info);
      try{await Promise.all([loadClientesFromSupabase(),loadLeadsFromSupabase()]);}catch{info.textContent='La persona quedó guardada. Actualiza el directorio para continuar.';return;}
      if(!vigente())return;
      const carga=result.tipo==='cliente'?contextoClientesInicio:contextoLeadsInicio;
      if(!carga || carga.gym!==MOVE_GYM_ID || carga.user!==currentUser){
        info.textContent='La persona quedó guardada. Actualiza el directorio para continuar.';
        section.append(boton('Actualizar directorio',()=>terminar(result)));return;
      }
      const actions=document.createElement('div');actions.className='core-personas-acciones';
      if(result.tipo==='cliente'){
        for(const [label,action] of [['Cobrar o renovar','cobrar'],['Reservar clase','reservar']]){
          actions.append(boton(label,()=>{d.close();CoreAlta.continuarCliente?.(result.id,action);}));
        }
        actions.append(boton('Ver ficha',()=>{d.close();openClientePanel(result.nombre,result.id);}));
      }else{
        actions.append(boton('Registrar seguimiento',()=>{d.close();CoreSeguimiento.programar({leadId:result.id,tipo:'contacto'});}));
        actions.append(boton('Agendar prueba',()=>{d.close();CoreAlta.continuarPrueba?.(result.id,null);}));
        actions.append(boton('Ver prospecto',()=>{d.close();go('crm');openDetail(result.id);}));
      }
      actions.append(boton('Terminar',()=>d.close()));section.append(actions);
    }
    async function guardar(existing=null){
      if(!vigente() || busy || !form.reportValidity())return;
      if(fields.tipo.value==='cliente' && existing==null && typeof checkPlanLimit==='function'){
        const limite=checkPlanLimit('clientes');
        if(!limite.ok){notice.textContent=limite.msg;return;}
      }
      const args={p_gym:ctx.vista,p_tipo:fields.tipo.value,p_nombre:fields.nombre.value.trim(),p_email:fields.email.value.trim(),p_telefono:fields.telefono.value.trim(),p_lead:leadId,p_existente:existing};
      const key=JSON.stringify(args);if(key!==payloadKey){operation=crypto.randomUUID();payloadKey=key;}
      busy=true;save.disabled=true;notice.textContent='Guardando…';matches.replaceChildren();
      try{
        const {data,error}=await ctx.db.rpc('core_alta_persona',{...args,p_operacion:operation});
        if(!vigente())return;
        if(error)throw error;
        if(data?.coincidencias){
          notice.textContent='Encontramos personas con los mismos datos de contacto. Revisa la ficha antes de continuar.';
          for(const candidate of data.coincidencias){
            const row=document.createElement('div');row.className='core-personas-coincidencia';
            const title=document.createElement('strong');title.textContent=candidate.nombre;row.append(title);
            const detail=document.createElement('p');detail.textContent=[candidate.email,candidate.telefono].filter(Boolean).join(' · ');row.append(detail);
            row.append(boton('Ver ficha',()=>{d.close();if(candidate.tipo==='cliente')openClientePanel(candidate.nombre,candidate.id);else{go('crm');openDetail(candidate.id);}}));
            if(candidate.tipo==='cliente' && fields.tipo.value==='cliente')row.append(boton(leadId?'Vincular este cliente':'Continuar con este cliente',()=>guardar(candidate.id)));
            if(candidate.tipo==='prospecto' && fields.tipo.value==='cliente')row.append(boton('Convertir este prospecto',()=>abrir({leadId:candidate.id})));
            matches.append(row);
          }
        }else if(data?.id && data?.tipo){await terminar(data);}
        else throw Error('Respuesta incompleta');
      }catch(error){
        if(vigente())notice.textContent=error.code==='P0001'?error.message:'No se pudo confirmar el resultado. Reintenta con los mismos datos para recuperar el alta.';
      }finally{busy=false;if(vigente())save.disabled=false;}
    }
    form.onsubmit=e=>{e.preventDefault();guardar();};d.showModal();fields.nombre.focus();
  }
  return {abrir,continuarCliente:null,continuarPrueba:null};
})();
