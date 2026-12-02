// Conecta las nuevas acciones con los flujos de cobro y reserva del panel.
// «Cobrar» pide elegir si el dinero ya se recibió o si aún se solicitará.
window.CoreCobroEntrada=(()=>{
  let dialogo;
  function abrir(cliente){
    const ctx=contextoPagoGym();
    const vigente=()=>pagoGymVigente(ctx) && !roleBlocksView('pagos') &&
      clientesDB.some(c=>String(c.id)===String(cliente.id) && (c.gym_id==null||String(c.gym_id)===String(ctx.vista)));
    if(!vigente())return;
    dialogo?.close();dialogo?.remove();
    const d=dialogo=document.createElement('dialog');d.className='core-personas-dialogo core-cobro-entrada';d.setAttribute('aria-label','Cobrar o renovar');
    const header=document.createElement('header'),title=document.createElement('h2'),cerrar=document.createElement('button');
    title.textContent='Cobrar o renovar';cerrar.type='button';cerrar.textContent='Cerrar';cerrar.onclick=()=>d.close();header.append(title,cerrar);d.append(header);
    const persona=document.createElement('p');persona.textContent=cliente.nombre+' · Socio #'+(cliente.numero_cliente??cliente.id);d.append(persona);
    const ayuda=document.createElement('p');ayuda.textContent='Elige qué necesitas hacer con este pago.';d.append(ayuda);
    function opcion(titulo,descripcion,accion){
      const b=document.createElement('button');b.type='button';b.className='core-cobro-opcion';
      const h=document.createElement('strong'),p=document.createElement('span');h.textContent=titulo;p.textContent=descripcion;b.append(h,p);
      b.onclick=()=>{
        if(!d.open || !vigente()){if(d.open){ayuda.textContent='La sesión o el cliente cambiaron. Cierra y vuelve a abrir su ficha.';}return;}
        d.close();accion();
      };d.append(b);
    }
    opcion('Registrar pago recibido','Ya recibiste el dinero. Registra el método, el paquete y su vigencia.',()=>{openModal('pago');_pcSelect(cliente.nombre,null,cliente.id);});
    if(window.CoreCobros?.canCreate())opcion('Enviar enlace para pagar','El cliente todavía debe pagar. Podrás elegir pago único o mensualidad automática.',()=>CoreCobros.create(cliente.nombre,false,cliente.email||'',null,cliente.id));
    document.body.append(d);d.showModal();
  }
  return {abrir};
})();
CoreAlta.continuarCliente=(clienteId,accion)=>{
  const ctx=contextoPagoGym();
  const cliente=clientesDB.find(c=>String(c.id)===String(clienteId) &&
    (c.gym_id==null||String(c.gym_id)===String(ctx.vista)));
  if(!cliente || !pagoGymVigente(ctx))return;
  if(accion==='cobrar'){
    if(roleBlocksView('pagos'))return;
    CoreCobroEntrada.abrir(cliente);
  }else if(accion==='reservar'){
    if(!puedeReservarMostrador())return;
    window._reservaPersonaPendiente={ctx,cliente};
    abrirMostradorDesdeInicio();
    toast('Elige una clase para '+cliente.nombre+'.');
  }
};
CoreAlta.continuarPrueba=(leadId,clienteId)=>{
  CoreSeguimiento.programar({leadId,tipo:'prueba',onSaved:()=>{
    if(clienteId)CoreAlta.continuarCliente(clienteId,'reservar');
    else CoreAlta.abrir({leadId});
  }});
};
