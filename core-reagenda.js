// El diálogo identifica la reserva por ID. Las escrituras y las comprobaciones
// definitivas de cupo se realizan juntas en core_reagendar_reserva.
let sesionReagenda;
const relojReagenda=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

function agregarAccionReagenda(contenedor,id){
  const boton=document.createElement('button');
  boton.type='button';boton.className='btn btn-outline';boton.textContent='Reagendar reserva';
  boton.addEventListener('click',()=>abrirReservasSocio(id));
  contenedor.append(boton);
}

function abrirReservasSocio(clienteId){
  if(!puedeReservarMostrador()) return;
  const ctx=contextoPagoGym();
  const cliente=clientesDB.find(c=>String(c.id)===String(clienteId) && (!c.gym_id || c.gym_id===ctx.vista));
  if(!cliente) return;
  const el=id=>document.getElementById('reagenda-'+id);
  const dialogo=el('dialogo'),origen=el('origen'),fecha=el('fecha'),destino=el('destino'),estado=el('estado');
  const cambiar=el('confirmar'),recargar=el('recargar');
  if(dialogo.open) dialogo.close();
  const sesion=sesionReagenda={};
  const vigente=()=>sesionReagenda===sesion && dialogo.open && pagoGymVigente(ctx) && puedeReservarMostrador();
  let reservas=[],lectura=0,enviando=false;
  const fechaTexto=d=>new Date(d+'T12:00:00Z').toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  function opcionInicial(select,mensaje){
    select.replaceChildren(new Option(mensaje,''));select.disabled=true;
  }
  function reservaActual(){return reservas.find(r=>r.id===origen.value);}
  async function cargarReservas(aviso=''){
    const turno=++lectura;
    el('cambio').hidden=true;cambiar.disabled=true;recargar.hidden=true;
    opcionInicial(origen,'Consultando reservas…');estado.textContent=aviso;
    try{
      const rows=[];
      for(let pos=0;;){
        const {data,error,count}=await ctx.db.rpc('core_reservas_reagendables',{p_gym:ctx.vista,p_socio:cliente.id},{count:'exact'}).order('fecha').order('clase_hora').order('id').range(pos,pos+199);
        if(!vigente() || turno!==lectura)return;
        if(error || !Array.isArray(data))throw Error();
        rows.push(...data);pos+=data.length;
        if(!data.length || (count!=null?pos>=count:data.length<200)) break;
      }
      reservas=rows;fecha.disabled=false;
      if(!rows.length){opcionInicial(origen,'Sin reservas próximas');estado.textContent=aviso||'Este socio no tiene clases pendientes para reagendar.';return;}
      origen.replaceChildren(...rows.map(r=>new Option(fechaTexto(r.fecha)+' · '+fmtHoraClase(r.clase_hora)+' · '+(r.clase_tipo||'Clase')+
        (r.origen_mostrador && r.origen_mostrador!=='mostrador'?' · '+r.origen_mostrador:''),r.id)));
      origen.disabled=false;
      await elegirOrigen(aviso);
    }catch{
      if(!vigente() || turno!==lectura)return;
      opcionInicial(origen,'Reservas por confirmar');estado.textContent=aviso||'No se pudieron consultar las reservas.';recargar.hidden=false;
    }
  }
  async function elegirOrigen(aviso=''){
    const r=reservaActual();if(!r)return;
    fecha.value=r.fecha;el('cambio').hidden=false;
    el('lugar').hidden=!(r.spot!=null || _fLugaresP());
    await elegirFecha(aviso);
  }
  async function elegirFecha(aviso=''){
    const turno=++lectura,dia=fecha.value,r=reservaActual();
    cambiar.disabled=true;recargar.hidden=true;estado.textContent=aviso;
    opcionInicial(destino,'Elige una clase');
    if(!vigente()|| !r || !dia || dia<_hoyMX() || !fecha.validity.valid){estado.textContent='Elige una fecha desde hoy.';return;}
    try{
      const [clases,ocupacion]=await Promise.all([_horariosEfectivosFecha(dia,_hovDiaNombre(dia),true),_gymHoyOcupacion(dia,ctx.vista)]);
      if(!vigente() || turno!==lectura)return;
      if(!ocupacion)throw Error();
      const hoy=_hoyMX(),mins=_horaToMinutes(relojReagenda.format(new Date()));
      const opciones=clases.filter(c=>(dia!==r.fecha || (c.id!==r.horario_id && c.base_id!==r.horario_id)) &&
        (dia!==hoy || _horaToMinutes(c.hora)>mins));
      for(const c of opciones){
        const n=(ocupacion.porClase[c.id]||0)+(c.base_id?(ocupacion.porClase[c.base_id]||0):0);
        const llena=c.cupo>0 && n>=c.cupo;
        const opt=new Option(fmtHoraClase(c.hora)+' · '+(c.tipo||'Clase')+' · '+(llena?'Sin lugares':c.cupo>0?(c.cupo-n)+' disponibles':'Cupo abierto'),c.id);
        opt.disabled=llena;destino.add(opt);
      }
      destino.disabled=![...destino.options].some(o=>o.value && !o.disabled);
      if(destino.disabled)estado.textContent=[aviso,'No hay otra clase disponible para esta fecha.'].filter(Boolean).join(' ');
    }catch{
      if(!vigente()||turno!==lectura)return;
      estado.textContent=[aviso,'No se pudo consultar la agenda.'].filter(Boolean).join(' ');recargar.hidden=false;
    }
  }
  async function confirmar(){
    const r=reservaActual(),op=destino.selectedOptions[0];
    if(!vigente() || enviando || !r || !op?.value || op.disabled)return;
    const args={p_gym:ctx.vista,p_socio:cliente.id,p_reserva:r.id,p_clase_anterior:r.horario_id,p_fecha_anterior:r.fecha,
      p_clase:op.value,p_fecha:fecha.value,p_numerar:_fLugaresP()};
    enviando=true;cambiar.disabled=true;recargar.hidden=true;origen.disabled=fecha.disabled=destino.disabled=true;
    estado.textContent='Guardando el cambio…';
    try{
      const {data,error}=await ctx.db.rpc('core_reagendar_reserva',args);
      if(!vigente())return;
      if(error){
        if(error.code==='P0001' || error.code==='23505') {
          await cargarReservas(error.code==='23505'?'El lugar acaba de ocuparse. Conservas la reserva original.':error.message);
        }else throw Error();
      }else{
        const aviso='Reserva reagendada para el '+fechaTexto(args.p_fecha)+' · '+op.textContent.split(' · ').slice(0,2).join(' · ')+(data!=null?' · Lugar '+data:'')+'.';
        await cargarReservas(aviso);
      }
    }catch{
      if(vigente()){estado.textContent='No se pudo confirmar el resultado. Actualiza las reservas antes de volver a intentarlo.';recargar.hidden=false;}
    }finally{enviando=false;}
  }
  el('socio').textContent=cliente.nombre+' · '+(cliente.numero_cliente?'Socio '+cliente.numero_cliente:'Ficha '+cliente.id);
  fecha.min=_hoyMX();fecha.disabled=false;
  origen.onchange=()=>elegirOrigen();fecha.onchange=()=>elegirFecha();
  destino.onchange=()=>{cambiar.disabled=!destino.value || !vigente();};
  cambiar.onclick=confirmar;recargar.onclick=()=>cargarReservas();
  el('cerrar').onclick=()=>dialogo.close();
  dialogo.showModal();cargarReservas();
}
