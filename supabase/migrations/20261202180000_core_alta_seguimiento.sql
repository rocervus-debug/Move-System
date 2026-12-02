create schema core_clientes_privado;
revoke all on schema core_clientes_privado from public,anon,authenticated;

create table core_clientes_privado.operaciones(
  gym_id bigint not null references public.gyms(id),
  id uuid not null,
  usuario bigint not null,
  entrada jsonb not null,
  resultado jsonb not null,
  creado_en timestamptz not null default now(),
  primary key(gym_id,id)
);
create table core_clientes_privado.conversiones(
  lead_id uuid primary key references public.leads(id) on delete cascade,
  gym_id bigint not null references public.gyms(id),
  cliente_id bigint not null references public.clientes(id) on delete cascade,
  usuario bigint not null,
  creado_en timestamptz not null default now()
);
create table core_clientes_privado.seguimientos(
  id uuid primary key default gen_random_uuid(),
  gym_id bigint not null references public.gyms(id),
  lead_id uuid references public.leads(id) on delete cascade,
  cliente_id bigint references public.clientes(id) on delete cascade,
  tipo text not null check(tipo in ('contacto','prueba','renovacion')),
  fecha date not null,
  ciclo date,
  reserva_id uuid references public.reservas(id) on delete set null,
  estado text not null default 'pendiente' check(estado in ('pendiente','contactado','agendado')),
  nota text not null default '',
  actualizado_por bigint not null,
  actualizado_en timestamptz not null default now(),
  check((lead_id is null) <> (cliente_id is null)),
  check((tipo='renovacion')=(cliente_id is not null)),
  check((tipo='renovacion')=(ciclo is not null))
);
create unique index seguimiento_unico on core_clientes_privado.seguimientos
 (gym_id,tipo,coalesce(lead_id::text,cliente_id::text),coalesce(ciclo,'0001-01-01'::date));
alter table core_clientes_privado.operaciones enable row level security;
alter table core_clientes_privado.conversiones enable row level security;
alter table core_clientes_privado.seguimientos enable row level security;
revoke all on all tables in schema core_clientes_privado from public,anon,authenticated;

create function core_clientes_privado.autorizar(p_gym bigint) returns bigint
language plpgsql stable security definer set search_path='' as $$
begin
  if (public.auth_app_rol() in ('admin','staff','recepcion','superadmin') and
    (p_gym=public.auth_gym_id() or public.is_superadmin())) is not true then
    raise exception 'Se requiere acceso de recepción a esta sede.' using errcode='42501';
  end if;
  return (auth.jwt()->>'sub')::bigint;
end $$;
revoke all on function core_clientes_privado.autorizar(bigint) from public,anon,authenticated;

-- La misma operación devuelve siempre el mismo resultado, incluso tras perder la respuesta.
create function public.core_alta_persona(p_gym bigint,p_operacion uuid,p_tipo text,p_nombre text,
  p_email text,p_telefono text,p_lead uuid default null,p_existente bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor bigint:=core_clientes_privado.autorizar(p_gym);
  entrada jsonb; anterior core_clientes_privado.operaciones%rowtype;
  socio public.clientes%rowtype; prospecto public.leads%rowtype;
  resultado jsonb; candidatos jsonb; correo text:=lower(trim(coalesce(p_email,'')));
  tel text:=regexp_replace(coalesce(p_telefono,''),'[^0-9]','','g');
begin
  if p_operacion is null or p_tipo not in ('cliente','prospecto') or p_tipo is null or
    length(trim(coalesce(p_nombre,''))) not between 1 and 200 or length(correo)>254 or length(tel)>20 then
    raise exception 'Revisa los datos de la persona.';
  end if;
  if p_tipo='cliente' and correo !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Ingresa un correo válido para el cliente.';
  end if;
  if p_tipo='prospecto' and length(tel)<7 then raise exception 'Ingresa el teléfono del prospecto.'; end if;
  if p_tipo='prospecto' and (p_lead is not null or p_existente is not null) then raise exception 'Conversión inválida.'; end if;
  entrada:=jsonb_build_object('tipo',p_tipo,'nombre',trim(p_nombre),'email',correo,'telefono',tel,'lead',p_lead,'existente',p_existente);
  -- Serializa altas en la sede para detectar coincidencias simultáneas.
  perform pg_advisory_xact_lock(hashtextextended('velum.alta/'||p_gym,0));
  select * into anterior from core_clientes_privado.operaciones where gym_id=p_gym and id=p_operacion;
  if found then
    if anterior.entrada<>entrada or anterior.usuario<>actor then raise exception 'La operación ya fue utilizada con otros datos.'; end if;
    return anterior.resultado;
  end if;
  if p_lead is not null then
    select * into prospecto from public.leads where id=p_lead and gym_id=p_gym for update;
    if not found then raise exception 'El prospecto ya no está disponible.'; end if;
    select c.* into socio from core_clientes_privado.conversiones v join public.clientes c on c.id=v.cliente_id and c.gym_id=v.gym_id
      where v.lead_id=p_lead and v.gym_id=p_gym;
    if found then return jsonb_build_object('tipo','cliente','id',socio.id,'nombre',socio.nombre,'existente',true); end if;
  end if;
  if p_existente is not null then
    select * into socio from public.clientes where id=p_existente and gym_id=p_gym;
    if not found or not (lower(trim(coalesce(socio.email,'')))=correo or (length(tel)>=7 and regexp_replace(coalesce(socio.telefono,''),'[^0-9]','','g')=tel)) then
      raise exception 'La ficha elegida no coincide con los datos de contacto.';
    end if;
  else
    select jsonb_agg(jsonb_build_object('tipo','cliente','id',id,'nombre',nombre,'email',email,'telefono',telefono))
      into candidatos from public.clientes where gym_id=p_gym and
       ((correo<>'' and lower(trim(coalesce(email,'')))=correo) or (length(tel)>=7 and regexp_replace(coalesce(telefono,''),'[^0-9]','','g')=tel));
    if candidatos is not null then return jsonb_build_object('coincidencias',candidatos); end if;
    if p_lead is null then
      select jsonb_agg(jsonb_build_object('tipo','prospecto','id',id,'nombre',name,'email',email,'telefono',phone))
        into candidatos from public.leads where gym_id=p_gym and
         ((correo<>'' and lower(trim(coalesce(email,'')))=correo) or (length(tel)>=7 and regexp_replace(coalesce(phone,''),'[^0-9]','','g')=tel));
      if candidatos is not null then return jsonb_build_object('coincidencias',candidatos); end if;
    end if;
    if p_tipo='cliente' then
      insert into public.clientes(gym_id,nombre,email,telefono) values(p_gym,trim(p_nombre),correo,tel) returning * into socio;
    else
      insert into public.leads(gym_id,name,email,phone,status,source,historial)
        values(p_gym,trim(p_nombre),correo,tel,'Lead Nuevo','Recepción','[]') returning * into prospecto;
    end if;
  end if;
  if p_lead is not null then
    insert into core_clientes_privado.conversiones(lead_id,gym_id,cliente_id,usuario) values(p_lead,p_gym,socio.id,actor);
    update public.leads set status='Cerrado – Ganado',
      historial=coalesce(historial,'[]')||jsonb_build_array(jsonb_build_object('fecha',now(),'estado','Cerrado – Ganado','nota','Vinculado al cliente #'||socio.id))
      where id=p_lead and gym_id=p_gym;
  end if;
  resultado:=case when p_tipo='cliente' then jsonb_build_object('tipo','cliente','id',socio.id,'nombre',socio.nombre,'existente',p_existente is not null)
    else jsonb_build_object('tipo','prospecto','id',prospecto.id,'nombre',prospecto.name) end;
  insert into core_clientes_privado.operaciones(gym_id,id,usuario,entrada,resultado) values(p_gym,p_operacion,actor,entrada,resultado);
  return resultado;
end $$;
revoke all on function public.core_alta_persona(bigint,uuid,text,text,text,text,uuid,bigint) from public,anon;
grant execute on function public.core_alta_persona(bigint,uuid,text,text,text,text,uuid,bigint) to authenticated;

create function public.core_seguimiento_guardar(p_gym bigint,p_operacion uuid,p_lead uuid,p_cliente bigint,
  p_tipo text,p_fecha date,p_accion text,p_nota text default '',p_ciclo date default null,p_reserva uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor bigint:=core_clientes_privado.autorizar(p_gym);
 entrada jsonb; anterior core_clientes_privado.operaciones%rowtype;
 destino uuid; persona bigint; v_estado text;
begin
 if p_operacion is null or p_tipo is null or p_tipo not in ('contacto','prueba','renovacion') or
   p_accion is null or p_accion not in ('programar','posponer','contactado','agendado') or
   p_fecha is null or (p_lead is null)=(p_cliente is null) or
   (p_tipo='renovacion')<>(p_cliente is not null) or (p_tipo='renovacion')<>(p_ciclo is not null) or
   length(coalesce(p_nota,''))>2000 then raise exception 'Revisa el seguimiento.'; end if;
 if p_accion in ('programar','posponer') and p_fecha<(now() at time zone 'America/Mexico_City')::date then
   raise exception 'Elige una fecha desde hoy.';
 end if;
 if p_lead is not null then
   perform 1 from public.leads where id=p_lead and gym_id=p_gym for update;
 else perform 1 from public.clientes where id=p_cliente and gym_id=p_gym for share;
 end if;
 if not found then raise exception 'La persona ya no está en esta sede.'; end if;
 entrada:=jsonb_build_object('lead',p_lead,'cliente',p_cliente,'tipo',p_tipo,'fecha',p_fecha,'accion',p_accion,'nota',coalesce(p_nota,''),'ciclo',p_ciclo,'reserva',p_reserva);
 perform pg_advisory_xact_lock(hashtextextended('velum.seguimiento/'||p_gym||'/'||p_operacion,0));
 select * into anterior from core_clientes_privado.operaciones where gym_id=p_gym and id=p_operacion;
 if found then
   if anterior.entrada<>entrada or anterior.usuario<>actor then raise exception 'La operación ya se utilizó con otros datos.'; end if;
   return (anterior.resultado->>'id')::uuid;
 end if;
 if p_accion='agendado' then
   if p_tipo<>'prueba' then raise exception 'Sólo una prueba puede marcarse agendada.'; end if;
   select cliente_id into persona from core_clientes_privado.conversiones where lead_id=p_lead and gym_id=p_gym;
   if persona is null or p_reserva is null or not exists(select 1 from public.reservas where id=p_reserva and gym_id=p_gym and cliente_id=persona and estado in ('reservado','checkin') and fecha>=(now() at time zone 'America/Mexico_City')::date) then
     raise exception 'Primero registra la reserva de esta persona.';
   end if;
 end if;
 v_estado:=case when p_accion='agendado' then 'agendado' when p_accion='contactado' and p_tipo<>'prueba' then 'contactado' else 'pendiente' end;
 insert into core_clientes_privado.seguimientos(gym_id,lead_id,cliente_id,tipo,fecha,ciclo,estado,nota,actualizado_por)
 values(p_gym,p_lead,p_cliente,p_tipo,p_fecha,p_ciclo,v_estado,coalesce(p_nota,''),actor)
 on conflict(gym_id,tipo,coalesce(lead_id::text,cliente_id::text),coalesce(ciclo,'0001-01-01'::date))
 do update set fecha=excluded.fecha,estado=excluded.estado,nota=excluded.nota,actualizado_por=actor,actualizado_en=now()
 returning id into destino;
 if p_accion='agendado' then update core_clientes_privado.seguimientos set reserva_id=p_reserva where id=destino;end if;
 if p_lead is not null then
   update public.leads set
     next_followup=case when p_tipo='contacto' then case when v_estado='pendiente' then p_fecha else null end else next_followup end,
     last_contact=case when p_accion='contactado' then (now() at time zone 'America/Mexico_City')::date else last_contact end,
     historial=coalesce(historial,'[]')||jsonb_build_array(jsonb_build_object('fecha',now(),'estado',p_accion,'nota',coalesce(p_nota,''),'tipo',p_tipo))
   where id=p_lead and gym_id=p_gym;
 end if;
 insert into core_clientes_privado.operaciones(gym_id,id,usuario,entrada,resultado) values(p_gym,p_operacion,actor,entrada,jsonb_build_object('id',destino));
 return destino;
end $$;
revoke all on function public.core_seguimiento_guardar(bigint,uuid,uuid,bigint,text,date,text,text,date,uuid) from public,anon;
grant execute on function public.core_seguimiento_guardar(bigint,uuid,uuid,bigint,text,date,text,text,date,uuid) to authenticated;

create function public.core_seguimiento_lista(p_gym bigint)
returns table(id uuid,lead_id uuid,cliente_id bigint,tipo text,fecha date,ciclo date,estado text,nota text,
  nombre text,telefono text,responsable text,cliente_convertido bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 perform core_clientes_privado.autorizar(p_gym);
 return query select s.id,s.lead_id,s.cliente_id,s.tipo,s.fecha,s.ciclo,
   case when s.estado='agendado' and not exists(select 1 from public.reservas r where r.id=s.reserva_id and r.gym_id=p_gym and r.estado in ('reservado','checkin'))
    then 'pendiente' else s.estado end,
   s.nota,coalesce(l.name,c.nombre),coalesce(l.phone,c.telefono),l.assigned_to,v.cliente_id
 from core_clientes_privado.seguimientos s
 left join public.leads l on l.id=s.lead_id and l.gym_id=s.gym_id
 left join public.clientes c on c.id=s.cliente_id and c.gym_id=s.gym_id
 left join core_clientes_privado.conversiones v on v.lead_id=s.lead_id and v.gym_id=s.gym_id
 where s.gym_id=p_gym order by s.fecha,s.id;
 -- Conserva los contactos programados antes de introducir la bandeja.
 return query select l.id,l.id,null::bigint,'contacto'::text,l.next_followup,null::date,
   'pendiente'::text,''::text,l.name,l.phone,l.assigned_to,v.cliente_id
 from public.leads l left join core_clientes_privado.conversiones v on v.lead_id=l.id and v.gym_id=l.gym_id
 where l.gym_id=p_gym and l.next_followup is not null
   and not exists(select 1 from core_clientes_privado.seguimientos s where s.gym_id=p_gym and s.lead_id=l.id and s.tipo='contacto');
end $$;
revoke all on function public.core_seguimiento_lista(bigint) from public,anon;
grant execute on function public.core_seguimiento_lista(bigint) to authenticated;
