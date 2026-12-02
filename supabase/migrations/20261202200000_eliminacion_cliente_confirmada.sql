-- Eliminación por identidad con vista previa y confirmación del mismo conjunto.
create schema core_eliminacion_privado;
revoke all on schema core_eliminacion_privado from public,anon,authenticated;
create table core_eliminacion_privado.clientes(
 gym_id bigint not null,cliente_id bigint not null,version text not null,
 actor text not null,conteos jsonb not null,eliminado_en timestamptz not null default now(),
 primary key(gym_id,cliente_id)
);
create table core_eliminacion_privado.pagos_stripe(
 gym_id bigint not null,session_id text not null,eliminado_en timestamptz not null default now(),
 primary key(gym_id,session_id)
);
alter table core_eliminacion_privado.clientes enable row level security;
alter table core_eliminacion_privado.pagos_stripe enable row level security;
revoke all on all tables in schema core_eliminacion_privado from public,anon,authenticated;

create function core_eliminacion_privado.autorizar(p_gym bigint) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if (public.auth_app_rol() in ('admin','staff','superadmin') and
   (public.is_superadmin() or p_gym=public.auth_gym_id())) is not true then
  raise exception 'Se requiere administración de esta sede para eliminar clientes.' using errcode='42501';
 end if;
end $$;
revoke all on function core_eliminacion_privado.autorizar(bigint) from public,anon,authenticated;

create function core_eliminacion_privado.resumen(p_gym bigint,p_cliente bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 c public.clientes%rowtype;tabla text;esquema text;filas jsonb;conjunto jsonb:='{}';conteos jsonb:='{}';
 bloqueos jsonb:='[]';ambiguos jsonb;externos jsonb;ajenos boolean;
begin
 select * into c from public.clientes where id=p_cliente and gym_id=p_gym;
 if not found then raise exception 'El cliente ya no está disponible en esta sede.';end if;
 conjunto:=jsonb_build_object('cliente',to_jsonb(c));
 foreach tabla in array array['pagos','cliente_notas','asistencias','medidas','reservas','citas','waitlist','seguimientos','conversiones'] loop
  esquema:=case when tabla in ('seguimientos','conversiones') then 'core_clientes_privado' else 'public' end;
  execute format('select exists(select 1 from %I.%I where cliente_id=$1 and gym_id::text is distinct from $2::text)',esquema,tabla) into ajenos using p_cliente,p_gym;
  if ajenos then raise exception 'Hay una relación de identidad inconsistente. Revisa la sede antes de eliminar.';end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),''[]''::jsonb) from %I.%I t where cliente_id=$1 and gym_id::text=$2::text',esquema,tabla) into filas using p_cliente,p_gym;
  conjunto:=conjunto||jsonb_build_object(tabla,filas);
  conteos:=conteos||jsonb_build_object(case when tabla='cliente_notas' then 'notas' else tabla end,jsonb_array_length(filas));
 end loop;
 if exists(select 1 from public.member_subscriptions where cliente_id=p_cliente and gym_id is distinct from p_gym) or
    exists(select 1 from public.storefront_orders where cliente_id=p_cliente and gym_id is distinct from p_gym) then
  raise exception 'Hay una relación de identidad inconsistente. Revisa la sede antes de eliminar.';
 end if;
 -- Los registros sin identidad nunca se eliminan ni se dejan atribuir a otro homónimo.
 select jsonb_build_object(
  'pagos',(select count(*) from public.pagos where gym_id=p_gym and cliente_id is null and public._norm_nombre(cliente)=public._norm_nombre(c.nombre)),
  'notas',(select count(*) from public.cliente_notas where gym_id=p_gym and cliente_id is null and public._norm_nombre(cliente)=public._norm_nombre(c.nombre))
 ) into ambiguos;
 if (ambiguos->>'pagos')::int+(ambiguos->>'notas')::int>0 then
  bloqueos:=bloqueos||jsonb_build_array('Vincula los pagos y notas pendientes de identidad antes de eliminar esta ficha.');
 end if;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]') into externos from public.member_subscriptions m
 where gym_id=p_gym and (cliente_id=p_cliente or (cliente_id is null and
   (public._norm_nombre(cliente_nombre)=public._norm_nombre(c.nombre) or
    (nullif(trim(c.email),'') is not null and lower(trim(customer_email))=lower(trim(c.email))))));
 conjunto:=conjunto||jsonb_build_object('suscripciones',externos);
 if exists(select 1 from jsonb_array_elements(externos) x where coalesce(x->>'status','') not in ('canceled','incomplete_expired','expired')) then
  bloqueos:=bloqueos||jsonb_build_array('Cancela la domiciliación o activación pendiente en Cobros antes de eliminar al cliente.');
 end if;
 select coalesce(jsonb_agg(to_jsonb(o) order by o.id),'[]') into externos from public.storefront_orders o
 where gym_id=p_gym and (cliente_id=p_cliente or (cliente_id is null and
   ((nullif(trim(c.email),'') is not null and lower(trim(customer_email))=lower(trim(c.email))) or public._norm_nombre(customer_name)=public._norm_nombre(c.nombre))));
 conjunto:=conjunto||jsonb_build_object('ordenes',externos);
 if exists(select 1 from jsonb_array_elements(externos) x where coalesce(x->>'status','') not in ('paid','expired','failed','refunded','canceled')) then
  bloqueos:=bloqueos||jsonb_build_array('Hay una compra pendiente en la tienda. Confirma su resultado antes de eliminar la ficha.');
 end if;
 select coalesce(jsonb_agg(to_jsonb(l) order by l.token),'[]') into externos from public.payment_links l
 where gym_id=p_gym and public._norm_nombre(cliente)=public._norm_nombre(c.nombre) and vence>now()
 and not exists(select 1 from public.pagos p where p.gym_id=p_gym and p.stripe_session_id=l.session_id);
 conjunto:=conjunto||jsonb_build_object('enlaces',externos);
 if jsonb_array_length(externos)>0 then bloqueos:=bloqueos||jsonb_build_array('Cancela los enlaces de pago pendientes de este nombre en Cobros antes de eliminar.');end if;
 -- Una reserva de otra identidad que usa este pago requiere revisión.
 if exists(select 1 from public.reservas r join public.pagos p on p.id=r.pago_id
   where p.gym_id=p_gym and p.cliente_id=p_cliente and (r.gym_id<>p_gym or r.cliente_id is distinct from p_cliente)) then
  bloqueos:=bloqueos||jsonb_build_array('Hay reservas de otra identidad relacionadas con estos pagos. Revisa la vinculación.');
 end if;
 return jsonb_build_object('cliente_id',c.id,'nombre',c.nombre,'numero_cliente',c.numero_cliente,
  'version',md5(conjunto::text),'conteos',conteos,'ambiguos',ambiguos,'bloqueos',bloqueos,
  'aviso_caja','Eliminar pagos modifica los reportes y el efectivo esperado de turnos abiertos; los cierres ya guardados conservan su resumen.',
  'aviso_externo','Los comprobantes y operaciones externas conservan sus referencias de conciliación. Eliminar aquí no reembolsa pagos en Stripe.');
end $$;
revoke all on function core_eliminacion_privado.resumen(bigint,bigint) from public,anon,authenticated;

create function public.core_cliente_eliminacion_previa(p_gym bigint,p_cliente bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform core_eliminacion_privado.autorizar(p_gym);
 return core_eliminacion_privado.resumen(p_gym,p_cliente);
end $$;
revoke all on function public.core_cliente_eliminacion_previa(bigint,bigint) from public,anon;
grant execute on function public.core_cliente_eliminacion_previa(bigint,bigint) to authenticated;

create function public.core_cliente_eliminar(p_gym bigint,p_cliente bigint,p_version text) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='3s' set statement_timeout='15s' as $$
declare actual jsonb;anterior core_eliminacion_privado.clientes%rowtype;
begin
 perform core_eliminacion_privado.autorizar(p_gym);
 if p_version is null or p_version='' then raise exception 'Revisa y confirma la eliminación.';end if;
 -- Las tablas sin FK también quedan protegidas de inserciones durante la confirmación.
 lock table public.clientes,public.pagos,public.cliente_notas,public.asistencias,public.medidas,
  public.reservas,public.citas,public.waitlist,public.member_subscriptions,public.storefront_orders,public.payment_links,
  core_clientes_privado.seguimientos,core_clientes_privado.conversiones
 in share row exclusive mode;
 select * into anterior from core_eliminacion_privado.clientes where gym_id=p_gym and cliente_id=p_cliente;
 if found then
  if anterior.version<>p_version then raise exception 'La ficha ya fue eliminada con otra confirmación.';end if;
  return jsonb_build_object('eliminado',true,'ya_eliminado',true);
 end if;
 actual:=core_eliminacion_privado.resumen(p_gym,p_cliente);
 if actual->>'version'<>p_version then raise exception 'El historial cambió. Actualiza la vista previa y confirma de nuevo.';end if;
 if jsonb_array_length(actual->'bloqueos')>0 then raise exception '%',actual->'bloqueos'->>0;end if;
 insert into core_eliminacion_privado.pagos_stripe(gym_id,session_id)
 select gym_id,stripe_session_id from public.pagos where gym_id=p_gym and cliente_id=p_cliente and stripe_session_id is not null
 union select gym_id,stripe_session_id from public.storefront_orders where gym_id=p_gym and cliente_id=p_cliente and stripe_session_id is not null
 union select gym_id,stripe_checkout_session_id from public.member_subscriptions where gym_id=p_gym and cliente_id=p_cliente and stripe_checkout_session_id is not null
 on conflict do nothing;
 delete from public.reservas where gym_id=p_gym and cliente_id=p_cliente;
 delete from public.citas where gym_id=p_gym and cliente_id=p_cliente;
 delete from public.waitlist where gym_id=p_gym and cliente_id=p_cliente;
 delete from public.cliente_notas where gym_id=p_gym and cliente_id=p_cliente;
 delete from public.pagos where gym_id=p_gym and cliente_id=p_cliente;
 delete from public.clientes where gym_id=p_gym and id=p_cliente;
 insert into core_eliminacion_privado.clientes(gym_id,cliente_id,version,actor,conteos)
 values(p_gym,p_cliente,p_version,auth.jwt()->>'sub',actual->'conteos');
 return jsonb_build_object('eliminado',true,'conteos',actual->'conteos');
end $$;
revoke all on function public.core_cliente_eliminar(bigint,bigint,text) from public,anon;
grant execute on function public.core_cliente_eliminar(bigint,bigint,text) to authenticated;

create function public.core_pago_eliminado(p_gym bigint,p_session text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from core_eliminacion_privado.pagos_stripe where gym_id=p_gym and session_id=p_session)
$$;
revoke all on function public.core_pago_eliminado(bigint,text) from public,anon,authenticated;
grant execute on function public.core_pago_eliminado(bigint,text) to service_role;
