-- Sólo las reservas pendientes de un socio identificado se pueden mover desde recepción.
-- Conserva el mismo id, el origen, el token de portal y el historial de pago.
create function public.core_reservas_reagendables(p_gym bigint, p_socio bigint)
returns table(id uuid, horario_id uuid, fecha date, clase_hora text, clase_tipo text, spot integer, origen_mostrador text)
language sql stable security invoker set search_path='' as $$
  select r.id,r.horario_id,r.fecha,r.clase_hora,r.clase_tipo,r.spot,r.origen_mostrador
  from public.clientes c join public.reservas r on r.gym_id=c.gym_id
    and (r.cliente_id=c.id or (r.cliente_id is null and public._norm_nombre(r.cliente_nombre)=public._norm_nombre(c.nombre)
      and not exists(select 1 from public.clientes otro where otro.gym_id=c.gym_id and otro.id<>c.id
        and public._norm_nombre(otro.nombre)=public._norm_nombre(c.nombre))))
  where public.auth_app_rol() in ('admin','staff','recepcion','superadmin')
    and (p_gym=public.auth_gym_id() or public.is_superadmin())
    and c.gym_id=p_gym and c.id=p_socio and r.estado='reservado'
    and r.fecha>=(now() at time zone 'America/Mexico_City')::date
    and public.reserva_inicio(r.fecha,r.clase_hora)>now()
  order by r.fecha,public.reserva_inicio(r.fecha,r.clase_hora),r.id
$$;

create function public.core_reagendar_reserva(p_gym bigint,p_socio bigint,p_reserva uuid,
  p_clase_anterior uuid,p_fecha_anterior date,p_clase uuid,p_fecha date,p_numerar boolean default false)
returns integer language plpgsql security definer set search_path='' as $$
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
      where p.gym_id=p_gym and public._norm_nombre(p.cliente)=public._norm_nombre(socio.nombre)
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
$$;
revoke all on function public.core_reservas_reagendables(bigint,bigint),public.core_reagendar_reserva(bigint,bigint,uuid,uuid,date,uuid,date,boolean) from public,anon;
grant execute on function public.core_reservas_reagendables(bigint,bigint),public.core_reagendar_reserva(bigint,bigint,uuid,uuid,date,uuid,date,boolean) to authenticated;
