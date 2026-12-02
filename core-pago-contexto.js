// Contexto de un pago recibido: describe la cobertura sin cambiar sus reglas.
window.CorePagoContexto=(()=>{
  let lectura=0,temporizador;
  const ids=['p-cliente','p-package','p-fecha','p-vence','p-monto','p-metodo','p-clases-usadas-init'];
  const campo=id=>document.getElementById(id);
  const abierto=()=>campo('modal-pago')?.classList.contains('open');
  function firma(){return JSON.stringify(ids.map(id=>[campo(id)?.value||'',id==='p-cliente'?campo(id)?.dataset.clienteId||'':'']));}
  function fechaVencimiento(fecha,dias){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))return '';
    const d=new Date(fecha+'T12:00:00Z');if(!Number.isFinite(d.getTime()))return '';
    d.setUTCDate(d.getUTCDate()+Number(dias||30));return d.toISOString().slice(0,10);
  }
  const fecha=f=>/^\d{4}-\d{2}-\d{2}$/.test(f||'')?new Date(f+'T12:00:00Z').toLocaleDateString('es-MX',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}):'Por confirmar';
  function descripcionNueva(p,datos){
    if(!p)return ['Elige un paquete para revisar lo que recibirá.'];
    const vence=datos.vence||fechaVencimiento(datos.fecha,p.duration_days);
    const usadas=Math.max(0,Number(datos.usadas)||0),total=Number(p.num_classes)||0;
    return [
      'Pago recibido · '+(p.name||'Paquete'),
      'Fecha del pago: '+fecha(datos.fecha)+'. Vencimiento que se guardará: '+fecha(vence)+'.',
      total>0?total+' clases incluidas'+(usadas?' · '+usadas+' ya usadas al registrar':'')+'.':p.unlimited_classes?'Acceso con clases ilimitadas.':'Acceso según las condiciones del paquete.',
      'La vigencia de este registro no se suma automáticamente al vencimiento anterior. Revisa la fecha antes de confirmar.',
      'Los paquetes anteriores conservan sus clases y su propio vencimiento. Esta compra no los reinicia ni extiende.',
      'Este registro no cobra una tarjeta ni activa o cancela una mensualidad automática.'
    ];
  }
  function texto(host,lineas){host.replaceChildren(...lineas.map((t,i)=>{const e=document.createElement(i?'p':'strong');e.textContent=t;return e;}));}
  async function actualizar(){
    clearTimeout(temporizador);
    const hosts=[campo('p-contexto-actual'),campo('p-contexto-confirm')].filter(Boolean);
    if(!hosts.length || !abierto())return;
    const n=++lectura,ctx=contextoPagoGym(),key=firma(),input=campo('p-cliente');
    const vigente=()=>n===lectura && abierto() && pagoGymVigente(ctx) && key===firma();
    const datos={fecha:campo('p-fecha')?.value,vence:campo('p-vence')?.value,usadas:campo('p-clases-usadas-init')?.value};
    const next=campo('p-contexto-nuevo');if(next)texto(next,descripcionNueva(_selectedPackage,datos));
    const id=input?.dataset.clienteId,nombre=input?.value.trim();
    const c=clientesDB.find(c=>String(c.id)===String(id) && c.nombre===nombre && (c.gym_id==null||String(c.gym_id)===String(ctx.vista)));
    if(!c){hosts.forEach(h=>texto(h,['Cobertura actual',nombre?'Selecciona al socio en los resultados para consultar su plan. Si es nuevo, todavía no tiene una cobertura confirmada.':'Elige al cliente para consultar su plan.']));return;}
    hosts.forEach(h=>texto(h,[c.nombre+' · Socio #'+(c.numero_cliente??c.id),'Consultando cobertura actual…']));
    try{
      const datos=await CoreClientes.consultar(ctx,vigente,[c.id]);if(!vigente())return;
      const socio=datos.filas.find(f=>String(f.id)===String(id));if(!socio)throw Error();
      const planes=[...new Set(socio.historial.filter(p=>p.notas!=='__sin_pago__' && !p.congelado && (!p.vence || p.vence==='—' || p.vence>=_hoyMX()) && (Number(p.clases_totales)>0?Number(p.clases_totales)>Number(p.clases_usadas||0):p.vence>=_hoyMX())).map(p=>p.plan).filter(Boolean))];
      const lineas=[c.nombre+' · Socio #'+(c.numero_cliente??c.id),socio.label+' · '+socio.detalle];
      if(socio.vence)lineas.push('Cobertura actual hasta '+fecha(socio.vence)+'.');
      if(planes.length && socio.estado!=='por-confirmar')lineas.push('Cobertura vigente: '+planes.slice(0,3).join(', ')+(planes.length>3?' y '+(planes.length-3)+' más':'')+'.');
      hosts.forEach(h=>{texto(h,lineas);if(socio.estado==='por-confirmar')reintentar(h,vigente);});
    }catch{if(vigente())hosts.forEach(h=>{texto(h,['Cobertura actual por confirmar','No pudimos consultar su plan. No se han modificado sus clases.']);reintentar(h,vigente);});}
  }
  function reintentar(host,vigente){
    const b=document.createElement('button');b.type='button';b.className='btn btn-outline';b.textContent='Actualizar cobertura';
    b.onclick=async()=>{if(!vigente())return;b.disabled=true;try{await Promise.all([loadClientesFromSupabase(),loadPagosFromSupabase()]);}finally{if(vigente())actualizar();}};host.append(b);
  }
  document.addEventListener('change',e=>{if(ids.includes(e.target.id)&&abierto())actualizar();});
  document.addEventListener('input',e=>{
    if(!ids.includes(e.target.id)||!abierto())return;
    lectura++;clearTimeout(temporizador);
    for(const id of ['p-contexto-actual','p-contexto-confirm'])if(campo(id))texto(campo(id),['Actualizando cobertura…']);
    temporizador=setTimeout(actualizar,250);
  });
  return {actualizar,descripcionNueva,fechaVencimiento,firma};
})();
