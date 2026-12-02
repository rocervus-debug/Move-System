// La revisión siempre conserva el vínculo previo para detectar cambios concurrentes.
window.CoreIdentidad=(()=>{
  let activa;
  const permitido=()=>['admin','superadmin'].includes(currentUser?.rol) && !roleBlocksView('clientes');
  const texto=valor=>String(valor??'').trim();
  function solicitud(gym,tipo,movimiento,cliente,motivo){
    if(!['pagos','notas'].includes(tipo) || !movimiento?.id)throw Error('Movimiento inválido.');
    if(texto(motivo).length<3)throw Error('Escribe el motivo de la asignación.');
    if(String(movimiento.cliente_id??'')===String(cliente??''))throw Error('Selecciona un vínculo diferente.');
    return {p_gym:gym,p_tipo:tipo,p_movimiento:movimiento.id,p_cliente:cliente,p_anterior:movimiento.cliente_id??null,p_motivo:texto(motivo)};
  }
  function elemento(tag,contenido,clase){
    const el=document.createElement(tag);if(contenido!=null)el.textContent=contenido;if(clase)el.className=clase;return el;
  }
  function boton(text,accion,clase='btn btn-outline'){
    const b=elemento('button',text,clase);b.type='button';b.onclick=accion;return b;
  }
  function abrir(){
    if(!permitido())return;
    activa?.dialogo.close();activa?.dialogo.remove();
    const ctx=contextoPagoGym(),dialogo=elemento('dialog',null,'identidad-dialogo');
    const sesion=activa={ctx,dialogo};let lectura=0,offset=0,ocupado=false;
    const vigente=()=>activa===sesion && dialogo.open && pagoGymVigente(ctx) && permitido();
    const cab=elemento('div',null,'identidad-cab'),titulo=elemento('h2','Revisar identidad');titulo.id='identidad-titulo';
    dialogo.setAttribute('aria-labelledby',titulo.id);cab.append(titulo,boton('Cerrar',()=>dialogo.close()));
    const descripcion=elemento('p','Asocia cada movimiento con la ficha correcta. La confirmación queda registrada para futuras revisiones.');
    const controles=elemento('div',null,'identidad-controles');
    const tipo=elemento('select');tipo.setAttribute('aria-label','Tipo de movimiento');tipo.append(new Option('Pagos','pagos'),new Option('Notas','notas'));
    const filtro=elemento('select');filtro.setAttribute('aria-label','Estado del vínculo');filtro.append(new Option('Pendientes de vincular','pendientes'),new Option('Todos · revisar o corregir','todos'));
    const estado=elemento('p',null,'identidad-estado');estado.setAttribute('role','status');
    const lista=elemento('div',null,'identidad-lista'),edicion=elemento('form',null,'identidad-edicion');edicion.hidden=true;
    const paginacion=elemento('div',null,'identidad-paginacion');
    const recargar=boton('Actualizar',()=>cargar());controles.append(tipo,filtro,recargar);
    dialogo.append(cab,descripcion,controles,estado,lista,paginacion,edicion);document.body.append(dialogo);
    function bloquear(on){ocupado=on;tipo.disabled=on;filtro.disabled=on;recargar.disabled=on;lista.querySelectorAll('button').forEach(b=>b.disabled=on);paginacion.querySelectorAll('button').forEach(b=>b.disabled=on);}
    async function cargar(){
      if(!vigente())return;
      const turno=++lectura;bloquear(true);edicion.hidden=true;lista.replaceChildren();paginacion.replaceChildren();estado.textContent='Consultando movimientos…';
      try{
        const {data,error}=await ctx.db.rpc('core_identidad_movimientos',{p_gym:ctx.vista,p_tipo:tipo.value,p_solo_pendientes:filtro.value==='pendientes',p_limite:50,p_offset:offset});
        if(!vigente() || turno!==lectura)return;
        if(error || !data || !Array.isArray(data.movimientos))throw Error('No se pudieron consultar los movimientos.');
        const total=Number(data.total)||0;
        if(offset && offset>=total){offset=Math.max(0,Math.floor((total-1)/50)*50);bloquear(false);return cargar();}
        estado.textContent=total?total+' movimientos':'No hay movimientos para revisar con este filtro.';
        for(const movimiento of data.movimientos){
          const tarjeta=elemento('article',null,'identidad-movimiento');
          const encabezado=elemento('strong',(movimiento.cliente||'Sin nombre')+' · #'+movimiento.id);
          const detalle=elemento('p',[movimiento.fecha,movimiento.detalle,movimiento.monto!=null?new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(movimiento.monto):''].filter(Boolean).join(' · '));
          const vinculo=elemento('p',movimiento.cliente_id==null?'Pendiente de vincular':'Vinculado a ficha '+movimiento.cliente_id,'identidad-secundario');
          tarjeta.append(encabezado,detalle,vinculo,boton('Revisar',()=>editar(movimiento,tipo.value)));lista.append(tarjeta);
        }
        if(total>50){
          const anterior=boton('Anterior',()=>{offset-=50;cargar();});anterior.disabled=offset===0;
          const siguiente=boton('Siguiente',()=>{offset+=50;cargar();});siguiente.disabled=offset+50>=total;
          paginacion.append(anterior,elemento('span','Página '+(offset/50+1)+' de '+Math.ceil(total/50)),siguiente);
        }
        ocupado=false;tipo.disabled=false;filtro.disabled=false;recargar.disabled=false;
      }catch(e){if(vigente() && turno===lectura){estado.textContent=e.message||'No se pudo consultar la revisión.';bloquear(false);}}
    }
    function editar(movimiento,clase){
      if(!vigente() || ocupado)return;
      edicion.replaceChildren();edicion.hidden=false;
      const heading=elemento('h3','Movimiento #'+movimiento.id+' · '+(movimiento.cliente||'Sin nombre'));
      const buscar=elemento('input');buscar.type='search';buscar.placeholder='Buscar por nombre, número, correo o teléfono';buscar.setAttribute('aria-label','Buscar ficha para vincular');
      const socios=clientesDB.filter(c=>c.gym_id==null || String(c.gym_id)===String(ctx.vista));
      const seleccion=elemento('select');seleccion.setAttribute('aria-label','Ficha del socio');
      const sugeridos=new Set((movimiento.candidatos||[]).map(c=>String(c.id)));
      function opciones(){
        const valor=seleccion.value,q=CoreClientes.normalizar(buscar.value);
        const orden=socios.filter(c=>!q || CoreClientes.normalizar([c.nombre,c.numero_cliente,c.email,c.telefono].join(' ')).includes(q));
        orden.sort((a,b)=>Number(sugeridos.has(String(b.id)))-Number(sugeridos.has(String(a.id))));
        seleccion.replaceChildren(new Option('Selecciona una ficha',''),new Option('Dejar pendiente de identificación','pendiente'));
        orden.forEach(c=>seleccion.append(new Option([c.nombre,'Socio '+(c.numero_cliente??c.id),c.email,c.telefono].filter(Boolean).join(' · '),String(c.id))));
        if([...seleccion.options].some(o=>o.value===valor))seleccion.value=valor;
      }
      opciones();buscar.oninput=opciones;
      const motivo=elemento('textarea');motivo.required=true;motivo.maxLength=1000;motivo.placeholder='Qué dato confirma la identidad o por qué corriges el vínculo';motivo.setAttribute('aria-label','Motivo y evidencia de identidad');
      const aviso=elemento('p');aviso.setAttribute('role','status');
      const guardar=elemento('button','Confirmar vínculo','btn btn-primary');guardar.type='submit';
      edicion.append(heading,elemento('p','Vínculo actual · '+(movimiento.cliente_id==null?'Sin asignar':'Ficha '+movimiento.cliente_id)),buscar,seleccion,motivo,guardar,boton('Cancelar revisión',()=>edicion.hidden=true),aviso);
      edicion.onsubmit=async e=>{
        e.preventDefault();if(!vigente() || ocupado)return;
        const elegido=seleccion.value==='pendiente'?null:socios.find(c=>String(c.id)===seleccion.value);
        if(seleccion.value!=='pendiente' && !elegido){aviso.textContent='Selecciona la ficha correcta.';return;}
        let args;try{args=solicitud(ctx.vista,clase,movimiento,elegido?.id??null,motivo.value);}catch(error){aviso.textContent=error.message;return;}
        const confirmar=await confirmDialog('Movimiento #'+movimiento.id+' de '+(movimiento.cliente||'Sin nombre')+' se asociará a '+(elegido?elegido.nombre+' · ficha '+elegido.id:'pendiente de identificación')+'.',{title:'Confirmar identidad',confirmText:'Confirmar vínculo',danger:false,icon:''});
        if(!confirmar || !vigente() || ocupado)return;
        bloquear(true);guardar.disabled=true;buscar.disabled=true;seleccion.disabled=true;motivo.disabled=true;
        try{
          const {data,error}=await ctx.db.rpc('core_vincular_identidad',args);
          if(!vigente())return;
          if(error || data?.ok!==true)throw Error(error?.message||'No se pudo confirmar la asignación.');
          estado.textContent='Vínculo guardado.';
          await loadPagosFromSupabase();if(!vigente())return;
          bloquear(false);await cargar();if(pagoGymVigente(ctx))CoreClientes.render();
        }catch(error){
          if(!vigente())return;
          aviso.textContent=(error.message||'No se pudo confirmar el resultado.')+' Actualiza la lista antes de volver a intentar.';
          ocupado=false;recargar.disabled=false;
        }
      };
      edicion.scrollIntoView({block:'nearest'});buscar.focus();
    }
    tipo.onchange=filtro.onchange=()=>{offset=0;cargar();};
    dialogo.addEventListener('close',()=>{if(activa===sesion)activa=null;dialogo.remove();},{once:true});
    dialogo.showModal();cargar();
  }
  return {abrir,permitido,solicitud};
})();
