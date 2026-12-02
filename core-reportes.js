// Reportes por socio: un movimiento sin identidad no se reparte entre homónimos.
window.CoreReportes=(()=>{
  let lectura=0;
  const reales=lista=>lista.filter(p=>p.notas!=='__sin_pago__');
  const monto=p=>Number.isFinite(Number(p.monto))?Number(p.monto):0;
  function modelo(personas,compras,estados,hoy){
    const asignados=new Set();
    const filas=personas.map(c=>{
      const historial=CoreClientes.historialCliente(c,personas,compras);
      historial.forEach(p=>asignados.add(p));
      const ps=reales(historial),ambiguo=CoreClientes.identidadPendiente(c,personas,compras);
      const cobertura=CoreClientes.estado(c,ambiguo?null:estados[c.id],historial,hoy);
      const ultimo=[...ps].sort((a,b)=>(b.vence||'').localeCompare(a.vence||''))[0]||null;
      return {...c,historial,pagos:ps,ambiguo,...cobertura,ultimo,total:ps.reduce((s,p)=>s+monto(p),0)};
    });
    const pendientes=reales(compras).filter(p=>!asignados.has(p));
    const dias=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
    const riesgo=filas.flatMap(c=>{
      if(c.estado!=='vencido')return [];
      const ultimo=c.pagos.filter(p=>!esPaseDia(p.plan)&&p.vence&&p.vence!=='—').sort((a,b)=>b.vence.localeCompare(a.vence))[0];
      if(!ultimo || dias(hoy,ultimo.vence)<15)return [];
      return [{...c,diasVencido:dias(hoy,ultimo.vence),plan:ultimo.plan||'—',vence:ultimo.vence,tel:String(c.telefono||ultimo.telefono||'').replace(/\D/g,''),ltv:c.total}];
    }).sort((a,b)=>b.diasVencido-a.diasVencido);
    return {filas,pendientes,riesgo,compras:reales(compras),total:reales(compras).reduce((s,p)=>s+monto(p),0),totalPendiente:pendientes.reduce((s,p)=>s+monto(p),0),hoy};
  }
  // Compara meses de calendario completos por identidad; el día 31 no desplaza febrero.
  function actividadMensual(personas,compras,hoy){
    const actual=hoy.slice(0,7),[year,mes]=actual.split('-').map(Number);
    const anterior=new Date(Date.UTC(year,mes-2,1)).toISOString().slice(0,7);
    const periodo=reales(compras).filter(p=>String(p.fecha||'').startsWith(anterior)||String(p.fecha||'').startsWith(actual));
    const asignados=new Set(),previos=new Set(),presentes=new Set();
    for(const c of personas){
      const historial=CoreClientes.historialCliente(c,personas,periodo);historial.forEach(p=>asignados.add(p));
      if(historial.some(p=>p.fecha.startsWith(anterior)))previos.add(String(c.id));
      if(historial.some(p=>p.fecha.startsWith(actual)))presentes.add(String(c.id));
    }
    const repiten=[...previos].filter(id=>presentes.has(id)).length;
    const soloActual=[...presentes].filter(id=>!previos.has(id)).length;
    const pendientes=periodo.filter(p=>!asignados.has(p));
    return {actual,anterior,previos:previos.size,presentes:presentes.size,repiten,soloActual,tasa:previos.size?Math.round(repiten/previos.size*100):null,pendientes:pendientes.length,totalPendiente:pendientes.reduce((s,p)=>s+monto(p),0)};
  }
  function actividadActual(){
    if(roleOcultaDinero() || !disponible())return null;
    const ctx=contextoPagoGym();if(!pagoGymVigente(ctx))return null;
    const deSede=f=>f.gym_id==null || String(f.gym_id)===String(ctx.vista);
    return actividadMensual(clientesDB.filter(deSede),pagos.filter(deSede),_hoyMX());
  }
  function disponible(){
    return [contextoPagosInicio,contextoClientesInicio].every(c=>c && c.gym===MOVE_GYM_ID && c.user===currentUser && c.token===currentUser?.jwt);
  }
  async function consultar(){
    if(roleOcultaDinero() || !disponible())throw new Error('Actualiza clientes y pagos antes de consultar el reporte.');
    const ctx=contextoPagoGym(),hoy=_hoyMX();
    const gimnasio=(typeof gymConfig!=='undefined' && gymConfig.gym_nombre)||'VELUM';
    const vigente=()=>pagoGymVigente(ctx)&&hoy===_hoyMX()&&!roleOcultaDinero()&&disponible();
    const deSede=f=>f.gym_id==null || String(f.gym_id)===String(ctx.vista);
    const personas=clientesDB.filter(deSede).map(c=>({...c})),compras=pagos.filter(deSede).map(p=>({...p}));
    const estados={};
    for(let i=0;i<personas.length;i+=100){
      const ids=personas.slice(i,i+100).map(c=>c.id);
      try{
        const {data,error}=await ctx.db.rpc('estado_paquetes_lista',{p_gym:ctx.vista,p_cliente_ids:ids,p_fecha:hoy});
        if(!vigente())return null;
        if(!error && Array.isArray(data))for(const e of data)if(ids.some(id=>String(id)===String(e.cliente_id)))estados[e.cliente_id]=e;
      }catch{if(!vigente())return null;}
    }
    return vigente()?{...modelo(personas,compras,estados,hoy),vigente,gimnasio}:null;
  }
  function aviso(reporte){
    const partes=[];
    if(reporte.pendientes.length)partes.push(`${reporte.pendientes.length} ${reporte.pendientes.length===1?'pago pendiente':'pagos pendientes'} de vincular ($${reporte.totalPendiente.toLocaleString('es-MX')}). Se conservan en el total de pagos; no se atribuyen a un socio.`);
    const porConfirmar=reporte.filas.filter(c=>c.estado==='por-confirmar').length;
    if(porConfirmar)partes.push(`${porConfirmar} ${porConfirmar===1?'plan por confirmar':'planes por confirmar'}. No se cuentan como activos ni vencidos.`);
    return partes.join(' ');
  }
  function directorio(reporte){
    return [['Cliente ID','Número de socio','Nombre','Teléfono','Email','Plan','Vencimiento','Estado','Total pagos','Total pagado ($)','Identidad','Cumpleaños','Tipo','Portal enviado'],
      ...reporte.filas.map(c=>[c.id,c.numero_cliente??'',c.nombre,c.telefono||'',c.email||'',c.ultimo?.plan||'',c.vence||c.ultimo?.vence||'',c.label,c.pagos.length,c.total,c.ambiguo?'Revisar pagos históricos':'Identificada',c.cumpleanos||'',c.pagos.length?(c.pagos.some(p=>!esPaseDia(p.plan))?'Paquete':'Pase de día'):'Sin pagos',c.portal_token?'Sí':'No']),
      ...reporte.pendientes.map(p=>['','',p.cliente||'Sin nombre',p.telefono||'','',p.plan||'',p.vence||'','Pendiente de vincular',1,monto(p),'Pago '+p.id+' · sin atribuir',p.cumpleanos||'',esPaseDia(p.plan)?'Pase de día':'Paquete',''])];
  }
  function pagosCSV(reporte){
    return [['Pago ID','Cliente ID','Cliente','Fecha','Plan','Monto ($)','Método','Vencimiento','Identidad','Teléfono','Tipo de pago','Notas'],
      ...reporte.compras.map(p=>{
        const abono=String(p.notas||'').startsWith('[ABONO');
        const notas=abono?String(p.notas||'').replace(/\[ABONO[^\]]*\]\s*/,''):p.notas||'';
        return [p.id,p.cliente_id??'',p.cliente||'',p.fecha||'',p.plan||'',monto(p),p.metodo||'',p.vence||'',reporte.pendientes.includes(p)?'Pendiente de vincular':'Identificada',p.telefono||'',abono?'Abono':'Completo',notas];
      })];
  }
  function riesgoCSV(reporte){
    return [['Cliente ID','Número de socio','Cliente','Plan','Vencimiento','Días vencido','Total pagado ($)','Teléfono'],
      ...reporte.riesgo.map(c=>[c.id,c.numero_cliente??'',c.nombre,c.plan,c.vence,c.diasVencido,c.total,c.telefono||''])];
  }
  // Neutraliza fórmulas al abrir CSV/XLSX conservando los importes numéricos.
  function celda(valor){return typeof valor==='string' && /^[\s]*[=+@-]/.test(valor)?"'"+valor:valor??'';}
  function csv(filas){return filas.map(r=>r.map(v=>'"'+String(celda(v)).replace(/"/g,'""')+'"').join(',')).join('\n');}
  function descargar(filas,nombre){
    const url=URL.createObjectURL(new Blob(['\uFEFF'+csv(filas)],{type:'text/csv;charset=utf-8;'}));
    const a=document.createElement('a');a.href=url;a.download=nombre;a.click();URL.revokeObjectURL(url);
  }
  async function exportar(tipo){
    if(roleOcultaDinero())return;
    const ctx=contextoPagoGym();
    try{
      const r=await consultar();if(!r)return;
      const nombreGym=String(r.gimnasio).replace(/[^a-zA-Z0-9]/g,'_');
      if(tipo==='riesgo')descargar(riesgoCSV(r),'clientes_en_riesgo_'+r.hoy+'.csv');
      else if(tipo==='clientes')descargar(directorio(r),nombreGym+'_Clientes_'+r.hoy+'.csv');
      else{
        const pagosFilas=pagosCSV(r);
        const wb=XLSX.utils.book_new();
        for(const [nombre,filas] of [['Directorio',directorio({...r,pendientes:[]})],['Pagos',pagosFilas],['En riesgo',riesgoCSV(r)],['Por vincular',[pagosFilas[0],...pagosFilas.slice(1).filter(f=>f[8]==='Pendiente de vincular')]]]){
          const ws=XLSX.utils.aoa_to_sheet(filas.map(row=>row.map(celda)));ws['!cols']=filas[0].map(()=>({wch:20}));XLSX.utils.book_append_sheet(wb,ws,nombre);
        }
        if(!r.vigente())return;
        XLSX.writeFile(wb,nombreGym+'_Clientes_'+r.hoy+'.xlsx');
      }
      toast('Exportación lista.'+(aviso(r)?' '+aviso(r):''));
    }catch(e){if(pagoGymVigente(ctx))toast(e.message||'No se pudo preparar el reporte. Reintenta.');}
  }
  return {modelo,actividadMensual,actividadActual,consultar,aviso,directorio,pagosCSV,riesgoCSV,csv,exportar,nuevaLectura:()=>++lectura,lecturaVigente:n=>n===lectura};
})();
