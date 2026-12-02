-- Identidad estable para registros nuevos y revisión explícita del legado.
alter table public.pagos add column if not exists cliente_id bigint references public.clientes(id);
alter table public.cliente_notas add column if not exists cliente_id bigint references public.clientes(id);
create index if not exists pagos_socio_identidad on public.pagos(gym_id,cliente_id);
create index if not exists notas_socio_identidad on public.cliente_notas(gym_id,cliente_id);
create table public.identidad_historial_audit(
 id bigint generated always as identity primary key,
 gym_id bigint not null references public.gyms(id),
 tabla text not null check(tabla in ('pagos','cliente_notas')),
 movimiento_id bigint not null,
 cliente_anterior bigint,
 cliente_nuevo bigint,
 actor text,
 motivo text,
 created_at timestamptz not null default now()
);
alter table public.identidad_historial_audit enable row level security;
revoke all on public.identidad_historial_audit from anon,authenticated;
grant select on public.identidad_historial_audit to authenticated;
create policy identidad_audit_admin on public.identidad_historial_audit for select to authenticated
 using(public.is_superadmin() or (gym_id=public.auth_gym_id() and public.auth_app_rol()='admin'));

-- El fallback se limita a un único socio; nunca se usa para reasignar filas.
create function public.core_historial_pertenece(p_gym bigint,p_id bigint,p_nombre text,p_socio bigint)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.clientes c where c.id=p_socio and c.gym_id=p_gym
 and (p_id=c.id or (p_id is null and public._norm_nombre(p_nombre)=public._norm_nombre(c.nombre)
 and not exists(select 1 from public.clientes otro where otro.gym_id=p_gym and otro.id<>c.id
 and public._norm_nombre(otro.nombre)=public._norm_nombre(c.nombre)))))
$$;
revoke all on function public.core_historial_pertenece(bigint,bigint,text,bigint) from public,anon,authenticated;
grant execute on function public.core_historial_pertenece(bigint,bigint,text,bigint) to service_role;

create function public.core_validar_identidad_historial() returns trigger
language plpgsql security definer set search_path='' as $$
declare socio public.clientes%rowtype;
begin
 if new.cliente_id is not null then
  select * into socio from public.clientes where id=new.cliente_id and gym_id=new.gym_id;
  if not found then raise exception 'El socio pertenece a otra sede o ya no existe.' using errcode='23514'; end if;
 end if;
 if tg_op='UPDATE' and (new.cliente_id is distinct from old.cliente_id or new.gym_id is distinct from old.gym_id) then
  if new.gym_id is distinct from old.gym_id then
   raise exception 'El historial conserva su sede original.' using errcode='23514';
  end if;
  if auth.role() is distinct from 'service_role' and
   (public.is_superadmin() or (public.auth_app_rol()='admin' and public.auth_gym_id()=old.gym_id)) is not true then
   raise exception 'La revisión de identidad requiere administrador.' using errcode='42501';
  end if;
  insert into public.identidad_historial_audit(gym_id,tabla,movimiento_id,cliente_anterior,cliente_nuevo,actor,motivo)
   values(old.gym_id,tg_table_name,old.id,old.cliente_id,new.cliente_id,auth.jwt()->>'sub',
    coalesce(nullif(current_setting('velum.identidad_motivo',true),''),'Actualización de identidad'));
 end if;
 return new;
end;
$$;
create trigger validar_identidad_pago before insert or update on public.pagos
 for each row execute function public.core_validar_identidad_historial();
create trigger validar_identidad_nota before insert or update on public.cliente_notas
 for each row execute function public.core_validar_identidad_historial();

create function public.core_identidad_movimientos(p_gym bigint,p_tipo text,p_solo_pendientes boolean default true,p_limite integer default 50,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare resultado jsonb;
begin
 if (public.is_superadmin() or (public.auth_app_rol()='admin' and public.auth_gym_id()=p_gym)) is not true then
  raise exception 'Se requiere administrador de esta sede.' using errcode='42501';
 end if;
 if p_tipo not in ('pagos','notas') then raise exception 'Tipo de historial inválido.'; end if;
 with movimientos as (
  select p.id,p.cliente,p.cliente_id,p.fecha,p.plan detalle,p.monto::numeric monto,p.telefono
  from public.pagos p where p_tipo='pagos' and p.gym_id=p_gym
  union all
  select n.id,n.cliente,n.cliente_id,n.fecha::text,n.nota,null::numeric,null::text
  from public.cliente_notas n where p_tipo='notas' and n.gym_id=p_gym
 ), filtrados as(select * from movimientos where not p_solo_pendientes or cliente_id is null),
 pagina as(select * from filtrados order by id desc limit least(greatest(p_limite,1),100) offset greatest(p_offset,0)),
 filas as(select to_jsonb(p)||jsonb_build_object('candidatos',coalesce((
  select jsonb_agg(jsonb_build_object('id',c.id,'nombre',c.nombre,'email',c.email,'telefono',c.telefono,'numero_cliente',c.numero_cliente) order by c.id)
  from public.clientes c where c.gym_id=p_gym and (c.id=p.cliente_id or public._norm_nombre(c.nombre)=public._norm_nombre(p.cliente)
    or (length(regexp_replace(coalesce(p.telefono,''),'\D','','g'))>=7 and regexp_replace(c.telefono,'\D','','g')=regexp_replace(p.telefono,'\D','','g')))
 ),'[]'::jsonb)) fila from pagina p)
 select jsonb_build_object('movimientos',coalesce((select jsonb_agg(fila) from filas),'[]'::jsonb),'total',(select count(*) from filtrados)) into resultado;
 return resultado;
end;
$$;
revoke all on function public.core_identidad_movimientos(bigint,text,boolean,integer,integer) from public,anon;
grant execute on function public.core_identidad_movimientos(bigint,text,boolean,integer,integer) to authenticated;

create function public.core_vincular_identidad(p_gym bigint,p_tipo text,p_movimiento bigint,p_cliente bigint,p_anterior bigint,p_motivo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare anterior bigint; tabla text; filas integer;
begin
 if (public.is_superadmin() or (public.auth_app_rol()='admin' and public.auth_gym_id()=p_gym)) is not true then
  raise exception 'Se requiere administrador de esta sede.' using errcode='42501';
 end if;
 if p_tipo not in ('pagos','notas') or length(trim(coalesce(p_motivo,'')))<3 then
  raise exception 'Indica el tipo de movimiento y el motivo de la revisión.';
 end if;
 if p_cliente is not null and not exists(select 1 from public.clientes where id=p_cliente and gym_id=p_gym) then
  raise exception 'El socio pertenece a otra sede o ya no existe.' using errcode='23514';
 end if;
 tabla:=case p_tipo when 'pagos' then 'pagos' else 'cliente_notas' end;
 execute format('select cliente_id from public.%I where id=$1 and gym_id=$2 for update',tabla)
  into anterior using p_movimiento,p_gym;
 get diagnostics filas=row_count;
 if filas=0 then raise exception 'El movimiento ya no está disponible.'; end if;
 if anterior is not distinct from p_cliente then return jsonb_build_object('ok',true); end if;
 if anterior is distinct from p_anterior then raise exception 'Otra persona modificó este vínculo. Actualiza la lista.' using errcode='40001'; end if;
 perform set_config('velum.identidad_motivo',trim(p_motivo),true);
 execute format('update public.%I set cliente_id=$1 where id=$2 and gym_id=$3',tabla) using p_cliente,p_movimiento,p_gym;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.core_vincular_identidad(bigint,text,bigint,bigint,bigint,text) from public,anon;
grant execute on function public.core_vincular_identidad(bigint,text,bigint,bigint,bigint,text) to authenticated;

alter table public.pagos add column if not exists operacion_id uuid;
create unique index if not exists pagos_operacion_unica on public.pagos(gym_id,operacion_id) where operacion_id is not null;
create function public.core_socio_unico(p_gym bigint,p_nombre text)
returns bigint language sql stable security definer set search_path='' as $$
 select case when count(*)=1 then min(id) end from public.clientes
 where gym_id=p_gym and public._norm_nombre(nombre)=public._norm_nombre(p_nombre)
$$;
revoke all on function public.core_socio_unico(bigint,text) from public,anon,authenticated;
grant execute on function public.core_socio_unico(bigint,text) to service_role;

CREATE OR REPLACE FUNCTION public.paquete_para_consumo(p_gym bigint, p_cliente_id bigint, p_nombre text, p_fecha date)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id from pagos p
  where p.gym_id = p_gym
    and public.core_historial_pertenece(p_gym,p.cliente_id,p.cliente,coalesce(p_cliente_id,public.core_socio_unico(p_gym,p_nombre)))
    and p.clases_totales > 0
    and coalesce(p.clases_usadas,0) < p.clases_totales
    and coalesce(p.notas,'') <> '__sin_pago__'
    and (_fecha_pago(p.vence) is null or _fecha_pago(p.vence) >= p_fecha)
    and (_fecha_pago(p.fecha) is null or _fecha_pago(p.fecha) <= p_fecha)
  order by _fecha_pago(p.vence) asc nulls last, _fecha_pago(p.fecha) asc nulls last, p.id asc
  limit 1
$function$

;
CREATE OR REPLACE FUNCTION public.estado_paquete_cliente(p_gym bigint, p_cliente_id bigint, p_nombre text, p_fecha date)
 RETURNS TABLE(membresia boolean, pago_id bigint, plan text, totales integer, usadas integer, restantes integer, vence text, pendientes integer, sin_clases boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with mine as (
    select p.* from pagos p
    where p.gym_id = p_gym and public.core_historial_pertenece(p_gym,p.cliente_id,p.cliente,coalesce(p_cliente_id,public.core_socio_unico(p_gym,p_nombre)))
      and coalesce(p.notas,'') <> '__sin_pago__'
  ),
  memb as (
    select exists(select 1 from mine where coalesce(clases_totales,0) = 0
                  and _fecha_pago(vence) >= p_fecha) v
  ),
  pk as (select * from mine where id = paquete_para_consumo(p_gym, p_cliente_id, p_nombre, p_fecha)),
  disp as (
    select coalesce(sum(clases_totales - coalesce(clases_usadas,0)),0)::int r from mine
    where clases_totales > 0 and coalesce(clases_usadas,0) < clases_totales
      and (_fecha_pago(vence) is null or _fecha_pago(vence) >= p_fecha)
  ),
  pend as (
    select count(*)::int n from reservas r
    where r.gym_id = p_gym and r.estado = 'reservado' and r.fecha >= p_fecha
      and (r.origen_mostrador is null or r.origen_mostrador='mostrador')
      and public.core_historial_pertenece(p_gym,r.cliente_id,r.cliente_nombre,coalesce(p_cliente_id,public.core_socio_unico(p_gym,p_nombre)))
  ),
  ultimo as (  -- el último paquete de clases (aunque esté agotado o vencido), para mostrarlo
    select * from mine where clases_totales > 0
    order by _fecha_pago(fecha) desc nulls last, id desc limit 1
  )
  select (select v from memb),
         coalesce((select id from pk), (select id from ultimo)),
         coalesce((select plan from pk), (select plan from ultimo)),
         coalesce((select clases_totales from pk), (select clases_totales from ultimo)),
         coalesce((select clases_usadas from pk), (select clases_usadas from ultimo)),
         (select r from disp),
         coalesce((select vence from pk), (select vence from ultimo)),
         (select n from pend),
         -- sin clases = tiene historial de paquetes, ninguno disponible y sin membresía por tiempo
         (not (select v from memb)) and (select r from disp) = 0 and exists(select 1 from mine where clases_totales > 0)
$function$

;
CREATE OR REPLACE FUNCTION public.core_checkin_qr(p_token text, p_sede bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  socio public.clientes%rowtype;
  ahora timestamp:=statement_timestamp() at time zone 'America/Mexico_City';
  hoy date:=ahora::date;
  hora time;
  previa boolean;
  acceso boolean;
  membresia boolean;
  reserva public.reservas%rowtype;
  pago bigint;
  totales integer;
  restantes integer;
  ultimo record;
  historial jsonb;
begin
  begin
    select c.* into strict socio from public.clientes c
    where c.qr_token=p_token or c.portal_token=case when p_token ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then p_token::uuid end
    for no key update;
  exception when no_data_found or too_many_rows then
    return jsonb_build_object('error','Cliente no encontrado. Verifica el número o QR.','status',404);
  end;
  if p_sede is not null and p_sede is distinct from socio.gym_id then
    return jsonb_build_object('error','Este QR es de otro negocio.','status',403);
  end if;
  select a.hora into hora from public.asistencias a where a.gym_id=socio.gym_id and a.cliente_id=socio.id and a.fecha=hoy
     order by a.created_at desc,a.id desc limit 1;
  previa:=found;

  select r.* into reserva from public.reservas r where r.gym_id=socio.gym_id and r.cliente_id=socio.id and r.fecha=hoy and r.estado in ('checkin','reservado','ausente')
    order by case r.estado when 'checkin' then 1 when 'reservado' then 2 else 3 end,r.clase_hora,r.id limit 1 for update;
  select coalesce(s.membresia,false) into membresia from public.estado_paquete_cliente(socio.gym_id,socio.id,socio.nombre,hoy) s;
  pago:=public.paquete_para_consumo(socio.gym_id,socio.id,socio.nombre,hoy);
  -- Una llegada ya cobrada por recepción, o una falta cobrada que llega tarde,
  -- no debe exigir una segunda clase para reconocer el mismo ingreso.
  acceso:=previa or membresia or pago is not null or (reserva.pago_id is not null and reserva.estado in ('checkin','ausente'));
  if acceso and not previa then
    if reserva.estado in ('reservado','ausente') then
      begin
        update public.reservas set estado='checkin' where id=reserva.id returning pago_id into pago;
      exception when sqlstate 'P0001' then
        if sqlerrm not like 'El paquete ya no tiene clases disponibles.%' then raise; end if;
        acceso:=false; pago:=null;
      end;
    elsif reserva.estado='checkin' then
      pago:=coalesce(reserva.pago_id,pago);
    else
      pago:=public.core_consumir_credito(socio.gym_id,socio.id,socio.nombre,hoy);
      acceso:=membresia or pago is not null;
    end if;
    if acceso then
      hora:=date_trunc('second',ahora)::time;
      insert into public.asistencias(cliente_id,gym_id,fecha,hora,metodo) values(socio.id,socio.gym_id,hoy,hora,'qr');
    end if;
  end if;

  select p.vence,p.plan into ultimo from public.pagos p where p.gym_id=socio.gym_id and public.core_historial_pertenece(socio.gym_id,p.cliente_id,p.cliente,socio.id)
    and nullif(p.vence,'') is not null and coalesce(p.notas,'')<>'__sin_pago__' order by p.created_at desc,p.id desc limit 1;
  if pago is not null then
    select p.clases_totales,p.clases_totales-coalesce(p.clases_usadas,0) into totales,restantes from public.pagos p where p.id=pago and p.gym_id=socio.gym_id;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h) order by h.fecha desc,h.hora desc),'[]'::jsonb) into historial
  from (select a.fecha,a.hora from public.asistencias a where a.gym_id=socio.gym_id and a.cliente_id=socio.id order by a.fecha desc,a.hora desc limit 5) h;
  return jsonb_build_object('ok',true,'cliente',jsonb_build_object('id',socio.id,'nombre',socio.nombre,'vence',ultimo.vence,'plan',ultimo.plan),
    'membership_ok',acceso,'already_checked_in',previa,'check_in_time',hora,'vence_date',ultimo.vence,'historial',historial,
    'paquete',case when totales is not null then jsonb_build_object('clases_totales',totales,'clases_restantes',restantes,'agotado',restantes<=0) end);
end;
$function$

;

-- Mantiene las firmas y permisos de los consumidores existentes.
alter table public.cliente_notas add column if not exists operacion_id uuid;
create unique index if not exists notas_operacion_unica on public.cliente_notas(gym_id,operacion_id) where operacion_id is not null;

create function public.core_ultima_vigencia(p_gym bigint,p_cliente bigint)
returns table(vence text) language sql stable security definer set search_path='' as $$
 select p.vence from public.pagos p where p.gym_id=p_gym
 and public.core_historial_pertenece(p_gym,p.cliente_id,p.cliente,p_cliente)
 and coalesce(p.notas,'')<>'__sin_pago__'
 order by p.fecha desc,p.id desc limit 1
$$;
revoke all on function public.core_ultima_vigencia(bigint,bigint) from public,anon,authenticated;
grant execute on function public.core_ultima_vigencia(bigint,bigint) to service_role;
CREATE OR REPLACE FUNCTION public.core_reagendar_reserva(p_gym bigint, p_socio bigint, p_reserva uuid, p_clase_anterior uuid, p_fecha_anterior date, p_clase uuid, p_fecha date, p_numerar boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actual public.reservas%rowtype;
  destino public.horarios%rowtype;
  socio public.clientes%rowtype;
  v_dia text := (array['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'])[extract(dow from p_fecha)::int+1];
  grupo uuid[];
  candidatas uuid[];
  extras uuid[];
  ocupados integer;
  lugar integer;
  frente public.waitlist%rowtype;
  estado_plan record;
  max_dia integer;
begin
  if (public.auth_app_rol() in ('admin','staff','recepcion','superadmin')
    and (p_gym=public.auth_gym_id() or public.is_superadmin())) is not true then
    raise exception 'Se requiere acceso de recepción a esta sede.' using errcode='42501';
  end if;
  select * into socio from public.clientes where gym_id=p_gym and id=p_socio;
  if not found then raise exception 'El socio ya no está en esta sede.'; end if;
  select * into actual from public.reservas where gym_id=p_gym and id=p_reserva;
  if not found or (actual.cliente_id=p_socio or (actual.cliente_id is null and
    public._norm_nombre(actual.cliente_nombre)=public._norm_nombre(socio.nombre)
    and not exists(select 1 from public.clientes c where c.gym_id=p_gym and c.id<>p_socio
      and public._norm_nombre(c.nombre)=public._norm_nombre(socio.nombre)))) is not true then
    raise exception 'No se pudo identificar la reserva de este socio.';
  end if;
  select * into destino from public.horarios where gym_id=p_gym and id=p_clase for share;
  if not found or p_fecha is null then raise exception 'La clase elegida ya no está disponible.'; end if;
  -- Mismo candado que usan el mostrador, la tienda y las cancelaciones. Orden
  -- estable también cuando dos personas intercambian clases en sentido opuesto.
  perform pg_advisory_xact_lock(k) from (select distinct unnest(array[
    hashtextextended(concat_ws('/',p_gym,actual.fecha,actual.clase_hora),0),
    hashtextextended(concat_ws('/',p_gym,p_fecha,destino.hora),0)]) k order by k) llaves;
  select * into actual from public.reservas where gym_id=p_gym and id=p_reserva for update;
  if not found or actual.estado is distinct from 'reservado' or (actual.cliente_id is not null and actual.cliente_id<>p_socio)
    or (actual.cliente_id is null and public._norm_nombre(actual.cliente_nombre) is distinct from public._norm_nombre(socio.nombre)) then
    raise exception 'La reserva cambió. Actualiza la ficha.';
  end if;
  if actual.horario_id=p_clase and actual.fecha=p_fecha then return actual.spot; end if;
  if actual.horario_id is distinct from p_clase_anterior or actual.fecha is distinct from p_fecha_anterior then
    raise exception 'La reserva ya se movió. Actualiza la ficha.';
  end if;
  if public.reserva_inicio(actual.fecha,actual.clase_hora)<=clock_timestamp()
    or public.reserva_inicio(p_fecha,destino.hora)<=clock_timestamp() then
    raise exception 'Sólo se pueden reagendar clases que aún no empiezan.';
  end if;
  select array_agg(h.id) into extras from public.horarios h where h.gym_id=p_gym and h.hora=destino.hora and h.fecha=p_fecha::text;
  select array_agg(h.id) into candidatas from public.horarios h where h.gym_id=p_gym and h.hora=destino.hora and h.dia=v_dia and coalesce(h.fecha,'')='';
  if destino.tipo='CERRADO' or (coalesce(destino.fecha,'')='' and (destino.dia is distinct from v_dia
      or (cardinality(extras)=1 and cardinality(candidatas)=1)))
    or (coalesce(destino.fecha,'')<>'' and destino.fecha<>p_fecha::text)
    or exists(select 1 from public.horario_cancelaciones c where c.gym_id=p_gym and c.horario_id=p_clase and c.fecha=p_fecha) then
    raise exception 'La clase elegida ya no está disponible.';
  end if;
  grupo:=array[p_clase];
  if destino.fecha=p_fecha::text and cardinality(extras)=1 and cardinality(candidatas)=1 then grupo:=grupo||candidatas; end if;
  if exists(select 1 from public.reservas r where r.gym_id=p_gym and r.fecha=p_fecha and r.horario_id=any(grupo)
      and r.estado<>'cancelado' and r.id<>p_reserva and (r.cliente_id=p_socio or
        (r.cliente_id is null and public._norm_nombre(r.cliente_nombre)=public._norm_nombre(socio.nombre)))) then
    raise exception 'El socio ya tiene una reserva en esa clase.';
  end if;
  select count(*) into ocupados from public.reservas r where r.gym_id=p_gym and r.fecha=p_fecha and r.horario_id=any(grupo)
    and r.estado<>'cancelado' and r.id<>p_reserva;
  if destino.cupo>0 and ocupados>=destino.cupo then raise exception 'La nueva clase se llenó. Conservas la reserva original.'; end if;
  select * into frente from public.waitlist w where w.gym_id=p_gym and w.fecha=p_fecha and w.horario_id=any(grupo)
    and w.estado='espera' order by w.posicion,w.created_at,w.id limit 1 for update;
  if found and frente.cliente_id is distinct from p_socio then raise exception 'El siguiente lugar corresponde a la lista de espera.'; end if;
  if actual.origen_mostrador is null or actual.origen_mostrador='mostrador' then
    select * into estado_plan from public.estado_paquete_cliente(p_gym,p_socio,socio.nombre,p_fecha);
    if not estado_plan.membresia and (estado_plan.sin_clases or (estado_plan.restantes=0 and exists(
      select 1 from public.estado_paquete_cliente(p_gym,p_socio,socio.nombre,actual.fecha) anterior where anterior.membresia))
      or (estado_plan.pago_id is not null and
      estado_plan.restantes < estado_plan.pendientes + case when actual.fecha>=p_fecha then 0 else 1 end)) then
      raise exception 'El paquete no tiene una clase disponible para esa fecha.';
    end if;
    select k.max_reservas_dia into max_dia from public.pagos p join public.packages k on k.id=p.package_id and k.gym_id=p_gym
      where p.gym_id=p_gym and public.core_historial_pertenece(p_gym,p.cliente_id,p.cliente,socio.id)
        and coalesce(p.notas,'')<>'__sin_pago__' and ((p.id=estado_plan.pago_id and p.clases_totales>coalesce(p.clases_usadas,0) and (public._fecha_pago(p.vence) is null or public._fecha_pago(p.vence)>=p_fecha)) or
          (coalesce(p.clases_totales,0)=0 and public._fecha_pago(p.vence)>=p_fecha))
      order by (p.id=estado_plan.pago_id) desc nulls last, public._fecha_pago(p.fecha) desc nulls last,p.id desc limit 1;
    if not found then max_dia:=1; end if;
    if max_dia is not null and (select count(*) from public.reservas r where r.gym_id=p_gym and r.cliente_id=p_socio
       and r.id<>p_reserva and r.fecha=p_fecha and r.estado not in ('cancelado','bloqueado')
       and (r.origen_mostrador is null or r.origen_mostrador='mostrador'))>=max_dia then
      raise exception 'El plan alcanzó su límite diario de reservas para esa fecha.';
    end if;
  end if;
  if p_numerar or actual.spot is not null then
    if coalesce(destino.cupo,0)<=0 then raise exception 'La nueva clase requiere un cupo definido para asignar lugar.'; end if;
    select s into lugar from generate_series(1,destino.cupo) s where not exists
      (select 1 from public.reservas r where r.gym_id=p_gym and r.fecha=p_fecha and r.horario_id=any(grupo)
       and r.id<>p_reserva and r.estado<>'cancelado' and r.spot=s)
      order by (s=actual.spot) desc nulls last,s limit 1;
    if lugar is null then raise exception 'No queda un lugar numerado disponible.'; end if;
  end if;
  update public.reservas set horario_id=p_clase,fecha=p_fecha,clase_tipo=destino.tipo,clase_hora=destino.hora,
    clase_dia=v_dia,spot=lugar,cliente_id=p_socio where id=actual.id and gym_id=p_gym;
  if frente.id is not null then update public.waitlist set estado='promovido' where id=frente.id and gym_id=p_gym; end if;
  return lugar;
end;
$function$

;
CREATE OR REPLACE FUNCTION public.cancelar_clase_baja_ocupacion(p_horario_id uuid, p_fecha date, p_dias_credito integer DEFAULT 30)
 RETURNS TABLE(ok boolean, mensaje text, cliente text, credito_hasta text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_gym bigint := (select auth_gym_id());
  v_rol text := (select auth_app_rol());
  v_clase public.horarios%rowtype;
  v_dia text := (array['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'])[extract(dow from p_fecha)::int+1];
  v_grupo uuid[];
  v_base uuid;
  v_excepcion uuid;
  v_reserva public.reservas%rowtype;
  v_pago public.pagos%rowtype;
  v_nuevo text;
begin
  if v_gym is null or (v_rol in ('admin','staff','superadmin','recepcion')) is not true then
    return query select false,'Sin permiso para cancelar clases.',null::text,null::text; return;
  end if;
  select * into v_clase from public.horarios h where h.id=p_horario_id and h.gym_id=v_gym;
  if not found then
    return query select false,'Esa clase no es de tu negocio.',null::text,null::text; return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('/',v_gym,p_fecha,v_clase.hora),0));
  if (coalesce(v_clase.fecha,'')='' and v_clase.dia is distinct from v_dia)
     or (coalesce(v_clase.fecha,'')<>'' and v_clase.fecha<>p_fecha::text) then
    return query select false,'La clase no corresponde a ese día.',null::text,null::text; return;
  end if;
  v_grupo:=array[v_clase.id];
  -- Como en mostrador, una excepción sólo hereda la plantilla si ambos lados son inequívocos.
  select (array_agg(h.id))[1] into v_base from public.horarios h where h.gym_id=v_gym and h.hora=v_clase.hora
    and h.dia=v_dia and coalesce(h.fecha,'')='' having count(*)=1;
  select (array_agg(h.id))[1] into v_excepcion from public.horarios h where h.gym_id=v_gym and h.hora=v_clase.hora
    and h.fecha=p_fecha::text having count(*)=1;
  if v_base is not null and v_excepcion is not null then
    v_grupo:=array[v_base,v_excepcion];
    v_clase.id:=v_excepcion;
  end if;
  -- Un segundo clic o una reserva posterior al aviso exige volver a leer la clase.
  perform 1 from public.reservas r where r.gym_id=v_gym and r.horario_id=any(v_grupo)
    and r.fecha=p_fecha and r.estado not in ('cancelado','bloqueado') order by r.id for update;
  if exists(select 1 from public.reservas r where r.gym_id=v_gym and r.horario_id=any(v_grupo)
            and r.fecha=p_fecha and r.estado='checkin') then
    return query select false,'Alguien ya hizo check-in: la clase no se cancela.',null::text,null::text; return;
  end if;
  if (select count(*) from public.reservas r where r.gym_id=v_gym and r.horario_id=any(v_grupo)
      and r.fecha=p_fecha and r.estado not in ('cancelado','bloqueado')) <> 1 then
    return query select false,'Cambió la lista de la clase. Actualiza antes de cancelar.',null::text,null::text; return;
  end if;
  select r.* into strict v_reserva from public.reservas r where r.gym_id=v_gym and r.horario_id=any(v_grupo)
    and r.fecha=p_fecha and r.estado not in ('cancelado','bloqueado');
  insert into public.horario_cancelaciones (horario_id,fecha,gym_id,motivo)
    values (v_clase.id,p_fecha,v_gym,'Baja ocupación') on conflict do nothing;
  update public.reservas set estado='cancelado' where id=v_reserva.id and gym_id=v_gym;
  if v_reserva.origen_mostrador is not null and v_reserva.origen_mostrador<>'mostrador' then
    return query select true,'Clase cancelada. La plataforma cubría la reserva.',v_reserva.cliente_nombre,null::text; return;
  end if;
  if v_reserva.cliente_id is null and (select count(*) from public.clientes c where c.gym_id=v_gym
      and public._norm_nombre(c.nombre)=public._norm_nombre(v_reserva.cliente_nombre))>1 then
    return query select true,'Clase cancelada. Hay socios con el mismo nombre. Revisa el crédito en Clientes.',v_reserva.cliente_nombre,null::text; return;
  end if;
  select p.* into v_pago from public.pagos p where p.gym_id=v_gym and public.core_historial_pertenece(v_gym,p.cliente_id,p.cliente,coalesce(v_reserva.cliente_id,public.core_socio_unico(v_gym,v_reserva.cliente_nombre)))
    and coalesce(p.notas,'')<>'__sin_pago__' order by p.fecha desc,p.id desc limit 1 for update;
  if not found then
    return query select true,'Clase cancelada. No se encontró un pago personal para extender.',v_reserva.cliente_nombre,null::text; return;
  end if;
  v_nuevo:=to_char(greatest(current_date,coalesce(nullif(v_pago.vence,'')::date,current_date))+p_dias_credito,'YYYY-MM-DD');
  update public.pagos set vence=v_nuevo,notas=trim(both ' ' from coalesce(notas,'')||
    ' [Crédito por clase cancelada del '||to_char(p_fecha,'DD/MM')||']') where id=v_pago.id and gym_id=v_gym;
  return query select true,'Clase cancelada y crédito aplicado.',v_reserva.cliente_nombre,v_nuevo;
end;
$function$

;
