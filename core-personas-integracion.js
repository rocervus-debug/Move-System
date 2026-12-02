// Conecta las nuevas acciones con los flujos de cobro y reserva del panel.
CoreAlta.continuarCliente=(clienteId,accion)=>{
  const ctx=contextoPagoGym();
  const cliente=clientesDB.find(c=>String(c.id)===String(clienteId) &&
    (c.gym_id==null||String(c.gym_id)===String(ctx.vista)));
  if(!cliente || !pagoGymVigente(ctx))return;
  if(accion==='cobrar'){
    if(roleBlocksView('pagos'))return;
    openModal('pago');_pcSelect(cliente.nombre,null,cliente.id);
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
