// Entrega de recepción. El servidor determina el turno de la sede y los importes que puede ver cada rol.
window.CoreTurno=(()=>{
  const roles=['admin','staff','recepcion','superadmin'];
  const moneda=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
  const horario=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  let dialogo, sesion, lectura=0;

  function permitido(){
    return !!MOVE_GYM_ID && !!currentUser?.jwt && roles.includes(currentUser.rol);
  }
  function vigente(ctx){
    return sesion===ctx && pagoGymVigente(ctx) && permitido();
  }
  function actualizarAccesos(){
    if(sesion && !vigente(sesion)) reset();
    document.querySelectorAll('[data-abrir-turno]').forEach(el=>el.hidden=!permitido());
  }
  function reset(){
    lectura++;
    sesion=null;
    if(dialogo?.open) dialogo.close();
    dialogo?.remove();
    dialogo=null;
  }
  function nodo(tipo,texto,clase){
    const el=document.createElement(tipo);
    if(texto!=null) el.textContent=texto;
    if(clase) el.className=clase;
    return el;
  }
  function resumen(host,nombre,valor){
    host.append(nodo('dt',nombre),nodo('dd',moneda.format(valor)));
  }
  function campo(form,nombre,titulo,valor,esNota=false){
    const label=nodo('label',titulo);
    const input=nodo(esNota?'textarea':'input');input.name=nombre;
    if(esNota){input.rows=2;input.maxLength=600;}
    else{input.type='number';input.min='0';input.max='999999999999.99';input.step='0.01';input.inputMode='decimal';input.required=true;}
    input.value=valor;
    label.append(input);form.append(label);
    return input;
  }
  function controles(){
    const panel=dialogo.querySelector('main');
    return {panel,estado:dialogo.querySelector('[role="status"]')};
  }
  function ultimaEntrega(panel,previa){
    if(!previa) return;
    const bloque=nodo('details',null,'turno-entrega');
    const titulo=nodo('summary','Última entrega · '+horario.format(new Date(previa.hasta)));
    bloque.append(titulo);
    if(previa.esperado!=null){
      const cifras=nodo('dl');
      resumen(cifras,'Esperado',previa.esperado);resumen(cifras,'Contado',previa.contado);resumen(cifras,'Diferencia',previa.diferencia);
      bloque.append(cifras);
    }
    for(const [campo,titulo] of [['transferencias','Transferencias por verificar'],['pendientes','Para el siguiente turno']]){
      if(previa[campo]) bloque.append(nodo('h4',titulo),nodo('p',previa[campo],'turno-nota'));
    }
    if(!previa.transferencias && !previa.pendientes) bloque.append(nodo('p','Sin pendientes de entrega.'));
    bloque.open=!!(previa.transferencias || previa.pendientes);
    panel.append(bloque);
  }
  async function consultar(ctx,mensaje=''){
    if(!vigente(ctx)) return;
    const n=++lectura;
    const {panel,estado}=controles();
    panel.replaceChildren();estado.textContent='Consultando el turno…';
    try {
      const {data,error}=await ctx.db.rpc('core_turno_recepcion',{p_gym:ctx.vista});
      if(!vigente(ctx)||n!==lectura) return;
      if(error || !data) throw Error();
      mostrar(ctx,data);estado.textContent=mensaje;
    }catch{
      if(!vigente(ctx)||n!==lectura) return;
      estado.textContent='No se pudo consultar el turno.';
      const boton=nodo('button','Reintentar','btn btn-outline');boton.type='button';boton.onclick=()=>consultar(ctx);panel.append(boton);
    }
  }
  function mostrar(ctx,data){
    const {panel,estado}=controles();panel.replaceChildren();
    const turno=data.abierto, previa=data.ultima_entrega;
    panel.append(nodo('h3',turno?'Turno abierto':'Abrir turno'));
    if(turno) panel.append(nodo('p','Desde el '+horario.format(new Date(turno.desde))+' · hora del centro de México.'));
    ultimaEntrega(panel,previa);
    if(!data.escribe){panel.append(nodo('p','Esta sede está en modo de consulta.'));return;}
    const form=nodo('form');
    const id=turno?.id||crypto.randomUUID();
    let fondo,contado,retiros,transferencias,pendientes;
    if(turno){
      if(turno.cobrado!=null){
        const dl=nodo('dl');resumen(dl,'Fondo inicial',turno.fondo);resumen(dl,'Cobros en efectivo',turno.cobrado);form.append(dl);
      }
      form.append(nodo('p','Cuenta el efectivo físico. Anota lo que salió de la caja durante este turno.'));
      contado=campo(form,'contado','Efectivo contado (MXN)','');
      retiros=campo(form,'retiros','Retiros de caja (MXN)','0');
      if(turno.cobrado!=null){
        const comparacion=nodo('dl');form.append(comparacion);
        const actualizar=()=>{
          comparacion.replaceChildren();
          if(!retiros.validity.valid) return;
          const esperado=Math.round((Number(turno.fondo)+Number(turno.cobrado)-retiros.valueAsNumber)*100)/100;
          resumen(comparacion,'Efectivo esperado',esperado);
          if(contado.validity.valid) resumen(comparacion,'Diferencia estimada',contado.valueAsNumber-esperado);
        };
        actualizar();retiros.oninput=actualizar;contado.oninput=actualizar;
      }
      form.append(nodo('p','Actualiza los pendientes del turno anterior y elimina los que ya resolviste.'));
      transferencias=campo(form,'transferencias','Transferencias por verificar',previa?.transferencias||'',true);
      pendientes=campo(form,'pendientes','Para el siguiente turno',previa?.pendientes||'',true);
    }else{
      form.append(nodo('p','Desde la apertura se sumarán los pagos y visitas en efectivo registrados con fecha del día.'));
      fondo=campo(form,'fondo','Fondo inicial en caja (MXN)','');
    }
    const boton=nodo('button',turno?'Cerrar y entregar turno':'Abrir turno','btn btn-primary');
    boton.type='submit';form.append(boton);panel.append(form);
    form.onsubmit=async e=>{
      e.preventDefault();if(boton.disabled||!vigente(ctx)||!form.reportValidity()) return;
      const args={p_gym:ctx.vista,p_turno:id,p_accion:turno?'cerrar':'abrir'};
      if(turno) Object.assign(args,{p_contado:contado.valueAsNumber,p_retiros:retiros.valueAsNumber,p_transferencias:transferencias.value,p_pendientes:pendientes.value});
      else args.p_fondo=fondo.valueAsNumber;
      boton.disabled=true;estado.textContent='Guardando…';
      try{
        const {data:actual,error}=await ctx.db.rpc('core_turno_recepcion',args);
        if(!vigente(ctx)) return;
        if(error || !actual) throw Error(error?.code==='P0001'?error.message:'No se pudo confirmar el cambio. Reintenta o consulta el turno.');
        mostrar(ctx,actual);
        estado.textContent=turno?'Turno cerrado. La entrega quedó guardada.':'Turno abierto.';
        estado.focus();
      }catch(err){
        if(!vigente(ctx)) return;
        estado.textContent=err.message||'No se pudo confirmar el cambio.';
        if(!form.querySelector('[data-consultar]')){
          const recargar=nodo('button','Consultar turno','btn btn-outline');recargar.type='button';recargar.dataset.consultar='';recargar.onclick=()=>consultar(ctx);form.append(recargar);
        }
      }finally{if(vigente(ctx)) boton.disabled=false;}
    };
  }
  function abrir(){
    if(!permitido()) return;
    reset();const ctx=sesion=contextoPagoGym();
    dialogo=nodo('dialog',null,'turno-dialogo');dialogo.setAttribute('aria-labelledby','turno-titulo');
    dialogo.innerHTML='<header><h2 id="turno-titulo">Turno de recepción</h2><button type="button" class="btn btn-outline">Cerrar</button></header><main></main><p role="status" tabindex="-1" aria-live="polite"></p>';
    document.body.append(dialogo);
    dialogo.querySelector('header button').onclick=()=>dialogo.close();
    const original=dialogo;
    dialogo.addEventListener('close',()=>{if(dialogo===original) reset();},{once:true});
    dialogo.showModal();consultar(ctx);
  }
  return {abrir,actualizarAccesos,reset};
})();
