// Comparte los destinos de la barra de búsqueda y el atajo de teclado.
function resultadosBusquedaCore(texto, incluirPagos=false){
  if(!currentUser || !MOVE_GYM_ID) return [];
  const ctx=contextoPagoGym(), resultados=[];
  const normaliza=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const q=normaliza(texto);
  if(!q) return [];
  const porNumero=/^#?\d+$/.test(q) ? q.replace(/^#/,'') : '';
  const porTelefono=/^[\d+() -]+$/.test(q) ? q.replace(/\D/g,'') : '';
  const deSede=f=>f.gym_id==null || String(f.gym_id)===String(ctx.vista);
  function puntaje(valor){
    const s=normaliza(valor);
    if(s===q) return 4;
    if(s.startsWith(q)) return 3;
    if(s.includes(q)) return 2;
    let i=0;
    for(const c of s) if(c===q[i]) i++;
    return i===q.length?1:0;
  }
  function resultado(nav,cat,label,sub,abrir){
    return {cat,label,sub,icon:'',action:()=>{
      if(!pagoGymVigente(ctx)||roleBlocksView(nav))return;
      go(nav,document.getElementById('nav-'+nav));
      abrir();
    }};
  }
  function mejores(filas,max,score,crear){
    filas.map(f=>({f,s:score(f)})).filter(x=>x.s>0)
      .sort((a,b)=>b.s-a.s).slice(0,max).forEach(({f})=>resultados.push(crear(f)));
  }
  if(!roleBlocksView('clientes')){
    const socios=clientesDB.filter(deSede),cantidad=new Map();
    for(const c of socios){const clave=normaliza(c.nombre);cantidad.set(clave,(cantidad.get(clave)||0)+1);}
    const nombresHistoricos=new Set(pagos.filter(deSede).map(p=>(p.cliente||'').trim()).filter(n=>n&&!cantidad.has(normaliza(n))));
    const candidatos=socios.concat([...nombresHistoricos].map(nombre=>({nombre})));
    mejores(candidatos,5,c=>Math.max(puntaje(c.nombre),
      porNumero && String(c.numero_cliente)===porNumero?6:0,
      porTelefono.length>=4 && String(c.telefono||'').replace(/\D/g,'').includes(porTelefono)?5:0
    ),c=>{
      const ambiguo=cantidad.get(normaliza(c.nombre))>1;
      const tel=String(c.telefono||'').replace(/\D/g,'').slice(-4);
      const sub=[c.numero_cliente!=null?'Socio #'+c.numero_cliente:'',tel?'Tel. ···· '+tel:'',ambiguo?'Ver reservas':''].filter(Boolean).join(' · ')||'Ver ficha';
      return resultado('clientes','Clientes',c.nombre,sub,()=>{
        if(ambiguo){abrirReservasSocio(c.id);return;}
        openClientePanel(c.nombre,c.id);
      });
    });
  }
  if(!roleBlocksView('crm')) mejores(leads.filter(deSede),4,l=>Math.max(puntaje(l.nombre),puntaje(l.email),puntaje(l.tel)),
    l=>resultado('crm','Prospectos',l.nombre,l.estado,()=>openDetail(l.id)));
  if(!roleBlocksView('coaches')) mejores(coaches.filter(deSede),3,c=>puntaje(c.nombre),
    c=>resultado('coaches','Coaches',c.nombre,c.rol,()=>{
      const tarjeta=document.querySelector('#coaches-grid [data-coach-id="'+CSS.escape(String(c.id))+'"]');
      tarjeta?.focus();tarjeta?.scrollIntoView({block:'center'});
    }));
  if(incluirPagos && !roleBlocksView('pagos') && !roleOcultaDinero()){
    mejores(pagos.filter(p=>deSede(p)&&p.notas!=='__sin_pago__'),4,p=>puntaje(p.cliente),
      p=>resultado('pagos','Pagos',p.cliente,'Pago · $'+Number(p.monto||0).toLocaleString('es-MX')+' · '+(p.fecha||'—'),()=>{
        if(/^\d{4}-\d{2}/.test(p.fecha)) _pagosMes=p.fecha.slice(0,7);
        limpiarFiltrosPagos();
        document.getElementById('pagos-search').value=p.cliente;
        renderPagos();
      }));
  }
  return resultados;
}
