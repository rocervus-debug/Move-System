// Directorio por identidad. El estado de acceso se consulta con las reglas del servidor.
window.CoreClientes=(()=>{
  const normalizar=valor=>String(valor??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const filtros=[['todos','Todos'],['activo','Activos'],['por-vencer','Por vencer'],['vencido','Vencidos'],['sin-plan','Sin plan'],['prospectos','Prospectos']];
  // Lotes pequeños evitan agotar el límite de ejecución en directorios grandes.
  const TAMANO_LOTE=25;
  let lectura=0;
  function estado(cliente,rpc,historial,hoy){
    const desconocido={estado:'por-confirmar',label:'Por confirmar',vence:null,dias:null,detalle:'Actualiza para confirmar su plan'};
    if(!rpc)return desconocido;
    const reales=historial.filter(p=>p.notas!=='__sin_pago__' && !esPaseDia(p.plan));
    const vigentes=reales.filter(p=>!p.congelado && (!p.vence || p.vence==='—' || p.vence>=hoy) &&
      (Number(p.clases_totales)>0?Number(p.clases_totales)>Number(p.clases_usadas||0):p.vence>=hoy));
    const activo=Boolean(rpc.membresia)||Number(rpc.restantes)>0;
    if(activo){
      if(!vigentes.length)return desconocido;
      const sinLimite=vigentes.some(p=>!p.vence || p.vence==='—');
      const vence=sinLimite?null:vigentes.map(p=>p.vence).sort().at(-1);
      const dias=vence?Math.round((Date.parse(vence+'T12:00:00Z')-Date.parse(hoy+'T12:00:00Z'))/86400000):null;
      const cerca=dias!==null && dias>=0 && dias<=7;
      return {estado:cerca?'por-vencer':'activo',label:cerca?'Por vencer':'Activo',vence,dias,
        detalle:rpc.membresia?'Acceso por tiempo':String(rpc.restantes)+' clases disponibles'};
    }
    if(reales.some(p=>p.congelado))return {estado:'congelado',label:'Congelado',vence:null,dias:null,detalle:'Revisa su plan en la ficha'};
    const agotado=reales.some(p=>Number(p.clases_totales)>0 && Number(p.clases_usadas||0)>=Number(p.clases_totales) && (!p.vence || p.vence==='—' || p.vence>=hoy));
    const vencido=!agotado && reales.some(p=>p.vence && p.vence!=='—' && p.vence<hoy);
    const vence=vencido?reales.filter(p=>p.vence && p.vence!=='—' && p.vence<hoy).map(p=>p.vence).sort().at(-1):null;
    return {estado:vencido?'vencido':'sin-plan',label:vencido?'Vencido':'Sin plan',vence,dias:null,detalle:agotado?'Clases agotadas':vencido?'Sin cobertura vigente':'Sin plan disponible'};
  }
  function historialCliente(cliente,personas,compras){
    const unico=personas.filter(c=>normalizar(c.nombre)===normalizar(cliente.nombre)).length===1;
    return compras.filter(p=>p.cliente_id!=null?String(p.cliente_id)===String(cliente.id):unico && normalizar(p.cliente)===normalizar(cliente.nombre));
  }
  function identidadPendiente(cliente,personas,compras){
    const homonimo=personas.filter(c=>normalizar(c.nombre)===normalizar(cliente.nombre)).length>1;
    return homonimo && compras.some(p=>p.cliente_id==null && p.notas!=='__sin_pago__' && normalizar(p.cliente)===normalizar(cliente.nombre));
  }
  // La instantánea vive sólo en memoria y pertenece a una sesión, sede y revisión.
  // Buscar o paginar no cancela la lectura compartida ni vuelve a consultar planes.
  const VIGENCIA_MS=30000;
  let instantanea=null,revision=0;
  function invalidar(){revision++;instantanea=null;}
  function contextoListo(c){
    return c?.gym===MOVE_GYM_ID && c.user===currentUser && c.token===currentUser?.jwt;
  }
  function preparar(ctx){
    const sede=f=>f.gym_id==null || String(f.gym_id)===String(ctx.vista);
    const personas=clientesDB.filter(sede),compras=pagos.filter(sede);
    const nombres=new Map(),historias=new Map(),ambiguos=new Set();
    for(const c of personas){const n=normalizar(c.nombre);nombres.set(n,[...(nombres.get(n)||[]),String(c.id)]);}
    for(const p of compras){
      const n=normalizar(p.cliente),ids=nombres.get(n)||[];
      if(p.cliente_id==null && ids.length>1 && p.notas!=='__sin_pago__')ambiguos.add(n);
      const id=p.cliente_id!=null?String(p.cliente_id):ids.length===1?ids[0]:null;
      if(id!=null){if(!historias.has(id))historias.set(id,[]);historias.get(id).push(p);}
    }
    return personas.map(c=>({...c,historial:historias.get(String(c.id))||[],homonimo:ambiguos.has(normalizar(c.nombre))}));
  }

  function vigente(s){
    return pagoGymVigente(s.ctx) && s.db===window.supabaseClient && s.revision===revision &&
      s.fecha===_hoyMX() && s.personas===clientesDB && s.compras===pagos &&
      s.directorio===contextoClientesInicio && s.pagos===contextoPagosInicio;
  }
  function filasConEstado(base,estados,fecha){
    const pagosListos=contextoListo(contextoPagosInicio);
    return base.map(c=>({...c,...estado(c,c.homonimo||!pagosListos?null:estados[c.id],c.historial,fecha),
      ...(c.homonimo?{detalle:'Requiere revisión de identidad'}:{})}));
  }
  async function cargar(s,base){
    const estados={};let fallo=false;
    for(let pos=0;pos<base.length;pos+=TAMANO_LOTE){
      if(!vigente(s))throw Error('Consulta vencida');
      const ids=base.slice(pos,pos+TAMANO_LOTE).map(c=>c.id),permitidos=new Set(ids.map(String));
      try{
        const {data,error}=await s.ctx.db.rpc('estado_paquetes_lista',{p_gym:s.ctx.vista,p_cliente_ids:ids,p_fecha:s.fecha});
        if(!vigente(s))throw Error('Consulta vencida');
        if(error || !Array.isArray(data)){fallo=true;continue;}
        for(const row of data)if(permitidos.has(String(row.cliente_id)))estados[row.cliente_id]=row;
      }catch(error){if(!vigente(s))throw error;fallo=true;}
    }
    if(!vigente(s))throw Error('Consulta vencida');
    const filas=filasConEstado(base,estados,s.fecha);
    return {filas,fecha:s.fecha,parcial:fallo||filas.some(f=>f.estado==='por-confirmar')};
  }
  function nueva(ctx){
    return {ctx,db:window.supabaseClient,revision,fecha:_hoyMX(),personas:clientesDB,compras:pagos,
      directorio:contextoClientesInicio,pagos:contextoPagosInicio};
  }
  function obtener(ctx){
    if(!pagoGymVigente(ctx) || !contextoListo(contextoClientesInicio))throw Error('Directorio por confirmar');
    if(instantanea && vigente(instantanea) && (instantanea.cargando || Date.now()-instantanea.hasta<VIGENCIA_MS))return instantanea;
    const s=nueva(ctx),base=preparar(ctx);instantanea=s;
    s.filas=filasConEstado(base,{},s.fecha);s.cargando=true;s.parcial=true;
    s.promesa=cargar(s,base).then(resultado=>{
      Object.assign(s,resultado,{cargando:false,hasta:Date.now()});return resultado;
    });
    return s;
  }
  // Las fichas/cobros solicitan una lectura fresca de sus IDs; el directorio y
  // los indicadores comparten el trabajo completo en curso.
  async function consultar(ctx,lecturaVigente=()=>true,clienteIds=null){
    if(!pagoGymVigente(ctx) || !lecturaVigente() || !contextoListo(contextoClientesInicio) || !contextoListo(contextoPagosInicio))throw Error('Directorio por confirmar');
    let resultado;
    if(clienteIds==null)resultado=await obtener(ctx).promesa;
    else{
      const ids=new Set(clienteIds.map(String));
      resultado=await cargar(nueva(ctx),preparar(ctx).filter(c=>ids.has(String(c.id))));
    }
    if(!pagoGymVigente(ctx) || !lecturaVigente())throw Error('Consulta vencida');
    return resultado;
  }
  function coincideFiltro(fila,filtro){
    if(filtro==='todos')return true;
    if(filtro==='activo')return ['activo','por-vencer'].includes(fila.estado);
    if(filtro==='atender')return ['vencido','por-vencer'].includes(fila.estado);
    return fila.estado===filtro;
  }
  function botones(filas,prospectos){
    const root=document.getElementById('clientes-filtros');
    root.replaceChildren(...filtros.filter(([id])=>id!=='prospectos'||!roleBlocksView('crm')).map(([id,label])=>{
      const b=document.createElement('button');b.type='button';b.className='btn btn-outline';
      const n=id==='prospectos'?prospectos:filas?.filter(f=>coincideFiltro(f,id)).length;
      b.textContent=label+(n!=null?' · '+n:'');b.setAttribute('aria-pressed',String(_cliEstado===id));
      b.onclick=()=>{_cliPage=0;_cliEstado=id;sessionStorage.setItem('velum_cliEstado',id);render();};return b;
    }));
  }
  async function render(){
    const turno=++lectura,ctx=contextoPagoGym(),root=document.getElementById('clientes-list'),panel=document.getElementById('clientes-prospectos'),aviso=document.getElementById('clientes-estado');
    if(!root || !currentUser || roleBlocksView('clientes'))return;
    const vigente=()=>turno===lectura && pagoGymVigente(ctx) && !roleBlocksView('clientes');
    const deSede=f=>f.gym_id==null || String(f.gym_id)===String(ctx.vista);
    const personas=clientesDB.filter(deSede);
    const prospectos=leads.filter(deSede).length;
    if(_cliEstado==='sin-fecha')_cliEstado='sin-plan';
    if(!filtros.some(([id])=>id===_cliEstado) && _cliEstado!=='atender')_cliEstado='todos';
    if(_cliEstado==='prospectos' && roleBlocksView('crm'))_cliEstado='todos';
    const comercial=_cliEstado==='prospectos';
    panel.hidden=!comercial;root.hidden=comercial;
    document.getElementById('clientes-pagination')?.remove();
    document.querySelector('#v-clientes .op-toolbar').hidden=comercial;
    document.querySelector('#v-clientes .op-extra').hidden=comercial;
    const revisar=document.getElementById('clientes-revisar-identidad');
    if(revisar)revisar.hidden=!window.CoreIdentidad?.permitido();
    botones(null,prospectos);aviso.replaceChildren();
    if(comercial){
      document.getElementById('clientes-kpis').textContent='';
      document.getElementById('crm-content').replaceChildren();
      if(!contextoLeadsInicio || contextoLeadsInicio.gym!==MOVE_GYM_ID || contextoLeadsInicio.user!==currentUser || contextoLeadsInicio.token!==currentUser?.jwt){
        aviso.textContent='Consultando prospectos…';await loadLeadsFromSupabase();if(!vigente())return;
      }
      if(!contextoLeadsInicio){aviso.textContent='No se pudieron consultar los prospectos.';reintentar(aviso);return;}
      aviso.textContent='';botones(null,leads.filter(deSede).length);renderCRM(currentCRMTab);return;
    }
    if(!contextoClientesInicio || contextoClientesInicio.gym!==MOVE_GYM_ID || contextoClientesInicio.user!==currentUser || contextoClientesInicio.token!==currentUser?.jwt){
      root.replaceChildren();aviso.textContent='No se pudo confirmar el directorio.';reintentar(aviso,true);return;
    }
    let snapshot;
    try{snapshot=obtener(ctx);}catch{aviso.textContent='No se pudo confirmar el directorio.';reintentar(aviso,true);return;}
    // Pintar identidades antes del primer await: la red nunca deja la lista vacía.
    pintar(snapshot.filas,snapshot.cargando);
    if(snapshot.cargando){
      try{await snapshot.promesa;}catch{
        if(vigente()){root.setAttribute('aria-busy','false');aviso.textContent='La información cambió. Actualiza el directorio.';reintentar(aviso,true);}
        return;
      }
      if(!vigente() || !pagoGymVigente(ctx))return;
      pintar(snapshot.filas,false);
    }
    function pintar(filas,cargando){
      root.setAttribute('aria-busy',String(cargando));
      aviso.replaceChildren();document.getElementById('clientes-pagination')?.remove();
      const fallo=snapshot.parcial;
      const desconocidos=filas.filter(f=>f.estado==='por-confirmar').length;
      botones(cargando||desconocidos?null:filas,prospectos);
      if(cargando){aviso.textContent='Actualizando planes… Puedes buscar y abrir las fichas.';}
      else if(desconocidos || fallo){
        const ambiguos=filas.filter(f=>f.homonimo).length;
        aviso.textContent=[ambiguos?ambiguos+' clientes requieren revisión de identidad.':'',desconocidos>ambiguos?(desconocidos-ambiguos)+' planes por confirmar.':''].filter(Boolean).join(' ');
        if(fallo||desconocidos>ambiguos)reintentar(aviso);
      }
      document.getElementById('clientes-kpis').textContent=filas.length+' clientes · '+(cargando?'Planes por confirmar':filas.filter(f=>coincideFiltro(f,'activo')).length+(desconocidos?' activos confirmados · '+desconocidos+' por confirmar':' activos'));
      const q=normalizar(document.getElementById('clientes-search').value),digitos=q.replace(/\D/g,'');
      const lista=filas.filter(f=>cargando||coincideFiltro(f,_cliEstado)).filter(f=>!q||normalizar(f.nombre).includes(q)||String(f.numero_cliente)===q.replace(/^#/,'')||(/^[\d+() -]+$/.test(q)&&digitos&&String(f.telefono||'').replace(/\D/g,'').includes(digitos)));
      if(cargando && _cliEstado!=='todos')aviso.textContent='Actualizando planes… El filtro se aplicará al terminar; mostrando el directorio.';
      const paginas=Math.max(1,Math.ceil(lista.length/50));_cliPage=Math.min(Math.max(0,typeof _cliPage==='number'?_cliPage:0),paginas-1);
      root.replaceChildren(...lista.slice(_cliPage*50,(_cliPage+1)*50).map(c=>{
        const fila=document.createElement('article');fila.className='cliente-fila';
        const identidad=document.createElement('div');const nombre=document.createElement('strong');nombre.textContent=c.nombre;
        const sub=document.createElement('div');sub.className='cliente-secundario';sub.textContent=(c.numero_cliente!=null?'Socio #'+c.numero_cliente:'Ficha '+c.id)+(c.telefono?' · '+c.telefono:'');identidad.append(nombre,sub);
        const plan=document.createElement('div');plan.className='cliente-plan';plan.textContent=cargando?'Consultando plan…':c.detalle;
        if(c.vence){const fecha=document.createElement('div');fecha.className='cliente-secundario';fecha.textContent=c.estado==='vencido'?'Venció el '+fmtDate(c.vence):c.dias===0?'Vence hoy':'Vigente hasta '+fmtDate(c.vence);plan.append(fecha);}
        const badge=document.createElement('span');badge.className='cliente-estado cliente-'+c.estado;badge.textContent=c.label;
        const ver=document.createElement('button');ver.type='button';ver.className='btn btn-outline';ver.textContent='Ver ficha';ver.onclick=()=>{if(vigente())openClientePanel(c.nombre,c.id);};
        fila.append(identidad,plan,badge,ver);return fila;
      }));
      if(!lista.length){const vacio=document.createElement('p');vacio.className='clientes-vacio';vacio.textContent=personas.length?'No hay clientes que coincidan con este filtro.':'Agrega tu primer cliente para empezar.';root.append(vacio);}
      if(paginas>1){
        const pag=document.createElement('div');pag.id='clientes-pagination';pag.className='clientes-paginacion';
        const texto=document.createElement('span');texto.textContent='Página '+(_cliPage+1)+' de '+paginas+' · '+lista.length+' clientes';
        for(const [label,delta] of [['Anterior',-1],['Siguiente',1]]){
          const b=document.createElement('button');b.className='btn btn-outline';b.textContent=label;b.disabled=delta<0?_cliPage===0:_cliPage===paginas-1;
          b.onclick=()=>{_cliPage+=delta;render();};pag.append(b);
        }
        pag.prepend(texto);root.after(pag);
      }
    }
  }

  function reintentar(root,directorio=false){
    const b=document.createElement('button');b.className='btn btn-outline btn-sm';b.textContent='Actualizar';
    b.onclick=async()=>{b.disabled=true;invalidar();if(directorio)await loadClientesFromSupabase();await loadPagosFromSupabase();await loadLeadsFromSupabase();render();};
    root.append(' ',b);
  }
  return {normalizar,estado,historialCliente,identidadPendiente,coincideFiltro,consultar,render,invalidar};
})();
