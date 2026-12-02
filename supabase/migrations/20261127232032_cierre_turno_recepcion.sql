create schema core_turnos_privado;
revoke all on schema core_turnos_privado from public, anon, authenticated;

create table core_turnos_privado.turnos (
  id uuid primary key,
  gym_id bigint not null references public.gyms(id) on delete cascade,
  abierto_en timestamptz not null default clock_timestamp(),
  abierto_por bigint not null,
  fondo numeric(14,2) not null check (fondo>=0),
  cerrado_en timestamptz,
  cerrado_por bigint,
  cobrado numeric(14,2),
  retiros numeric(14,2),
  contado numeric(14,2),
  transferencias text not null default '',
  pendientes text not null default ''
);
create unique index turno_abierto_por_gym on core_turnos_privado.turnos(gym_id) where cerrado_en is null;
create index turno_entrega_por_gym on core_turnos_privado.turnos(gym_id,cerrado_en desc) where cerrado_en is not null;

-- La pertenencia se registra al insertar el movimiento. Dos turnos que crucen
-- medianoche o un pago editado posteriormente mantienen una sola asignación.
create table core_turnos_privado.movimientos (
  origen text not null,
  registro bigint not null,
  turno uuid not null references core_turnos_privado.turnos(id) on delete cascade,
  dia_captura date not null,
  primary key(origen,registro)
);
create index movimientos_por_turno on core_turnos_privado.movimientos(turno);
alter table core_turnos_privado.turnos enable row level security;
alter table core_turnos_privado.movimientos enable row level security;
revoke all on all tables in schema core_turnos_privado from public,anon,authenticated;

create function core_turnos_privado.registrar_movimiento() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  sede bigint;
begin
  sede:=case when tg_op='DELETE' then old.gym_id else new.gym_id end;
  if sede is null then return null; end if;
  -- El cambio de turno y las operaciones que pueden cambiar su conteo se ordenan en la misma sede.
  if tg_op='UPDATE' and old.gym_id is distinct from new.gym_id then
    perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('velum.turno/'||least(old.gym_id,new.gym_id),0));
    perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('velum.turno/'||greatest(old.gym_id,new.gym_id),0));
  else
    perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('velum.turno/'||sede,0));
  end if;
  if tg_op='INSERT' then
    insert into core_turnos_privado.movimientos(origen,registro,turno,dia_captura)
    select tg_table_name,new.id,t.id,(clock_timestamp() at time zone 'America/Mexico_City')::date
    from core_turnos_privado.turnos t where t.gym_id=sede and t.cerrado_en is null;
  end if;
  return null;
end $$;
revoke all on function core_turnos_privado.registrar_movimiento() from public,anon,authenticated;
create trigger core_turno_movimiento after insert or delete or update of metodo,monto,fecha,notas,gym_id,stripe_session_id,stripe_sub_id,source on public.pagos
  for each row execute function core_turnos_privado.registrar_movimiento();
create trigger core_turno_movimiento after insert or delete or update of metodo,monto,fecha,gym_id on public.visitas
  for each row execute function core_turnos_privado.registrar_movimiento();

create function core_turnos_privado.cobrado(p_turno uuid,p_gym bigint) returns numeric
language sql stable set search_path='' as $$
  select coalesce(sum(monto),0) from (
    select p.monto from core_turnos_privado.movimientos m join public.pagos p on m.origen='pagos' and m.registro=p.id
      where m.turno=p_turno and p.gym_id=p_gym and p.fecha=m.dia_captura::text and lower(trim(p.metodo))='efectivo'
      and coalesce(p.notas,'')<>'__sin_pago__' and p.stripe_session_id is null and p.stripe_sub_id is null
      and coalesce(p.source,'admin') not in ('storefront','domiciliacion','auto_renewal','manual_link','app')
    union all
    select v.monto from core_turnos_privado.movimientos m join public.visitas v on m.origen='visitas' and m.registro=v.id
      where m.turno=p_turno and v.gym_id=p_gym and v.fecha=m.dia_captura and lower(trim(v.metodo))='efectivo'
  ) as efectivo
$$;
revoke all on function core_turnos_privado.cobrado(uuid,bigint) from public,anon,authenticated;

create function core_turnos_privado.operar(p_gym bigint,p_accion text,p_turno uuid,p_fondo numeric,p_contado numeric,p_retiros numeric,p_transferencias text,p_pendientes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  rol text:=public.auth_app_rol();
  sede bigint:=public.auth_gym_id();
  usuario bigint;
  financiero boolean;
  escribe boolean;
  activo core_turnos_privado.turnos%rowtype;
  anterior core_turnos_privado.turnos%rowtype;
  guardado core_turnos_privado.turnos%rowtype;
  entrada jsonb;
  entrega jsonb;
  total numeric;
begin
  if (rol in ('recepcion','staff','admin','superadmin') and (sede=p_gym or rol='superadmin')) is not true then
    raise insufficient_privilege using message='Este turno no está disponible para tu cuenta.';
  end if;
  select g.activo and (g.subscription_status is distinct from 'canceled' or coalesce(g.acceso_garantizado,false)) and sede is not distinct from p_gym
    into escribe from public.gyms g where g.id=p_gym;
  if not found then raise insufficient_privilege using message='Sede no disponible.'; end if;
  financiero:=rol in ('staff','admin','superadmin');
  usuario:=(auth.jwt()->>'sub')::bigint;
  if p_accion not in ('consultar','abrir','cerrar') or p_accion is null then raise exception 'Acción de turno desconocida.'; end if;
  if p_accion<>'consultar' then
    if escribe is not true or usuario is null then raise insufficient_privilege using message='El turno está en modo de consulta.'; end if;
    if p_turno is null then raise exception 'Falta el identificador del turno.'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('velum.turno/'||p_gym,0));
    select * into guardado from core_turnos_privado.turnos where id=p_turno and gym_id=p_gym;
    if p_accion='abrir' then
      if p_fondo is null or p_fondo<0 or p_fondo>999999999999.99 or p_fondo<>round(p_fondo,2) then raise exception 'Revisa el fondo inicial.'; end if;
      if guardado.id is null then
        if exists(select 1 from core_turnos_privado.turnos where gym_id=p_gym and cerrado_en is null) then
          raise exception 'Ya se abrió un turno en esta sede. Actualiza para verlo.';
        end if;
        insert into core_turnos_privado.turnos(id,gym_id,abierto_por,fondo) values(p_turno,p_gym,usuario,p_fondo);
      elsif guardado.abierto_por<>usuario or guardado.fondo<>p_fondo or guardado.cerrado_en is not null then
        raise exception 'El turno cambió. Actualiza para ver su estado.';
      end if;
    else
      if p_contado is null or p_contado<0 or p_contado>999999999999.99 or p_contado<>round(p_contado,2)
        or p_retiros is null or p_retiros<0 or p_retiros>999999999999.99 or p_retiros<>round(p_retiros,2)
        or length(coalesce(p_transferencias,''))>600 or length(coalesce(p_pendientes,''))>600 then
        raise exception 'Revisa el conteo, los retiros y las notas del turno.';
      end if;
      if guardado.id is null then raise exception 'Falta el turno abierto en esta sede.'; end if;
      if guardado.cerrado_en is null then
        total:=core_turnos_privado.cobrado(p_turno,p_gym);
        update core_turnos_privado.turnos set cerrado_en=clock_timestamp(),cerrado_por=usuario,
          cobrado=total,contado=p_contado,retiros=p_retiros,
          transferencias=trim(coalesce(p_transferencias,'')),pendientes=trim(coalesce(p_pendientes,'')) where id=p_turno;
      elsif guardado.cerrado_por<>usuario or guardado.contado<>p_contado or guardado.retiros<>p_retiros
        or guardado.transferencias<>trim(coalesce(p_transferencias,'')) or guardado.pendientes<>trim(coalesce(p_pendientes,'')) then
        raise exception 'Este turno ya fue entregado. Actualiza para consultar el cierre.';
      end if;
    end if;
  end if;

  select * into activo from core_turnos_privado.turnos where gym_id=p_gym and cerrado_en is null;
  if found then
    entrada:=jsonb_build_object('id',activo.id,'desde',activo.abierto_en);
    if financiero then
      entrada:=entrada||jsonb_build_object('fondo',activo.fondo,'cobrado',core_turnos_privado.cobrado(activo.id,p_gym));
    end if;
  end if;
  select * into anterior from core_turnos_privado.turnos where gym_id=p_gym and cerrado_en is not null order by cerrado_en desc limit 1;
  if found then
    entrega:=jsonb_build_object('desde',anterior.abierto_en,'hasta',anterior.cerrado_en,'transferencias',anterior.transferencias,'pendientes',anterior.pendientes);
    if financiero then
      entrega:=entrega||jsonb_build_object('contado',anterior.contado,'esperado',anterior.fondo+anterior.cobrado-anterior.retiros,'diferencia',anterior.contado-anterior.fondo-anterior.cobrado+anterior.retiros);
    end if;
  end if;
  return jsonb_build_object('escribe',coalesce(escribe,false),'abierto',entrada,'ultima_entrega',entrega);
end $$;
revoke all on function core_turnos_privado.operar(bigint,text,uuid,numeric,numeric,numeric,text,text) from public,anon,authenticated;
grant usage on schema core_turnos_privado to authenticated;
grant execute on function core_turnos_privado.operar(bigint,text,uuid,numeric,numeric,numeric,text,text) to authenticated;

create function public.core_turno_recepcion(p_gym bigint,p_accion text default 'consultar',p_turno uuid default null,
  p_fondo numeric default null,p_contado numeric default null,p_retiros numeric default 0,p_transferencias text default '',p_pendientes text default '')
returns jsonb language sql security invoker set search_path='' as $$
  select core_turnos_privado.operar(p_gym,p_accion,p_turno,p_fondo,p_contado,p_retiros,p_transferencias,p_pendientes)
$$;
revoke all on function public.core_turno_recepcion(bigint,text,uuid,numeric,numeric,numeric,text,text) from public,anon;
grant execute on function public.core_turno_recepcion(bigint,text,uuid,numeric,numeric,numeric,text,text) to authenticated;
