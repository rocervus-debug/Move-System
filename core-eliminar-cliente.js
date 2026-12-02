// La confirmación corresponde a una versión concreta de los registros del socio.
window.CoreEliminarCliente=(()=>{
  let dialogo;
  const permitido=()=>['admin','staff','superadmin'].includes(currentUser?.rol);
  async function abrir(clienteId){
    if(!permitido()||!clienteId)return;
    dialogo?.close();dialogo?.remove();
    const ctx=contextoPagoGym(),d=dialogo=document.createElement('dialog');
    d.className='core-personas-dialogo';d.setAttribute('aria-label','Eliminar cliente');
    d.innerHTML='<header><h2>Eliminar cliente</h2><button type="button" class="btn btn-outline" data-cerrar>Cerrar</button></header><p data-persona></p><div data-resumen></div><p role="status"></p><div class="core-personas-acciones"><button type="button" class="btn btn-outline" data-actualizar>Actualizar resumen</button><button type="button" class="btn btn-danger" data-eliminar disabled>Eliminar definitivamente</button></div>';
    document.body.append(d);
    const status=d.querySelector('[role=status]'),resumen=d.querySelector('[data-resumen]'),eliminar=d.querySelector('[data-eliminar]'),actualizar=d.querySelector('[data-actualizar]'),cerrar=d.querySelector('[data-cerrar]');
    let snapshot=null,busy=false,iniciada=false,indeterminada=false;
    const vigente=()=>d.open && pagoGymVigente(ctx) && permitido();
    cerrar.onclick=()=>{if(!busy)d.close();};
    d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    function aviso(texto){const p=document.createElement('p');p.textContent=texto;resumen.append(p);}
    async function cargar(){
      if(busy||indeterminada)return;
      snapshot=null;iniciada=false;eliminar.textContent='Eliminar definitivamente';eliminar.disabled=true;actualizar.disabled=true;resumen.replaceChildren();status.textContent='Consultando registros…';
      try{
        const {data,error}=await ctx.db.rpc('core_cliente_eliminacion_previa',{p_gym:ctx.vista,p_cliente:clienteId});
        if(!vigente())return;
        if(error||!data?.version)throw error||Error();
        snapshot=data;d.querySelector('[data-persona]').textContent=data.nombre+' · Socio '+(data.numero_cliente??data.cliente_id);
        const lista=document.createElement('ul');lista.style.cssText='padding-left:22px;margin:16px 0;line-height:1.6';
        const nombres={pagos:['pago','pagos'],notas:['nota','notas'],asistencias:['asistencia','asistencias'],medidas:['medición','mediciones'],reservas:['reserva','reservas'],seguimientos:['seguimiento','seguimientos'],conversiones:['vínculo con prospecto','vínculos con prospectos'],citas:['cita','citas'],waitlist:['lugar en lista de espera','lugares en lista de espera']};
        for(const [key,labels] of Object.entries(nombres)){const n=Number(data.conteos?.[key]||0);if(n){const li=document.createElement('li');li.textContent=n+' '+labels[n===1?0:1];lista.append(li);}}
        resumen.append(lista);aviso('Se eliminarán definitivamente la ficha y los registros vinculados indicados. Esta acción no se puede deshacer.');
        if(data.aviso_caja)aviso(data.aviso_caja);
        if(data.aviso_externo)aviso(data.aviso_externo);
        const ambiguos=Number(data.ambiguos?.pagos||0)+Number(data.ambiguos?.notas||0);
        if(ambiguos)aviso(ambiguos+' movimientos antiguos siguen pendientes de identificar. Revisa sus vínculos antes de eliminar esta ficha.');
        const bloqueos=Array.isArray(data.bloqueos)?data.bloqueos:[];
        for(const bloqueo of bloqueos)aviso(bloqueo);
        if(bloqueos.length){const cobros=document.createElement('button');cobros.className='btn btn-outline';cobros.textContent='Revisar Cobros';cobros.onclick=()=>{if(vigente()){d.close();go('domiciliados');}};resumen.append(cobros);
          if(['admin','superadmin'].includes(currentUser?.rol)){const identidad=document.createElement('button');identidad.className='btn btn-outline';identidad.textContent='Revisar identidad';identidad.onclick=()=>{if(vigente()){d.close();CoreIdentidad.abrir();}};resumen.append(identidad);}}
        status.textContent='';eliminar.disabled=bloqueos.length>0;
      }catch(error){if(vigente())status.textContent=error?.code==='P0001'?error.message:'No se pudo consultar el resumen. Actualiza para reintentar.';}
      finally{if(vigente())actualizar.disabled=false;}
    }
    eliminar.onclick=async()=>{
      if(!vigente()||busy||!snapshot)return;
      // Tras una respuesta perdida se conserva la misma confirmación para recuperar el resultado.
      if(!iniciada){
        iniciada=true;status.textContent='Confirma la eliminación definitiva de '+snapshot.nombre+' · Socio '+String(snapshot.numero_cliente??snapshot.cliente_id)+'.';
        eliminar.textContent='Sí, eliminar definitivamente';
        return;
      }
      busy=true;eliminar.disabled=actualizar.disabled=cerrar.disabled=true;status.textContent='Eliminando…';
      try{
        const {data,error}=await ctx.db.rpc('core_cliente_eliminar',{p_gym:ctx.vista,p_cliente:clienteId,p_version:snapshot.version});
        if(!vigente())return;
        if(error)throw error;
        if(!data?.eliminado)throw Error();
        closeClientePanel();
        await Promise.all([loadClientesFromSupabase(),loadPagosFromSupabase(),loadLeadsFromSupabase()]);
        if(!vigente())return;
        d.close();renderClientes();renderPagos();renderDashboard();toast('Cliente eliminado definitivamente.');
      }catch(error){
        if(!vigente())return;
        if(error?.code==='P0001'||error?.code==='42501'){
          iniciada=false;indeterminada=false;snapshot=null;
          status.textContent=error.message;actualizar.disabled=false;
        }else{
          indeterminada=true;status.textContent='No se pudo confirmar el resultado. Reintenta para recuperar esta misma eliminación.';
          eliminar.textContent='Confirmar resultado';eliminar.disabled=false;
        }
      }finally{busy=false;if(vigente())cerrar.disabled=false;}
    };
    actualizar.onclick=cargar;d.showModal();await cargar();
  }
  return {abrir};
})();
