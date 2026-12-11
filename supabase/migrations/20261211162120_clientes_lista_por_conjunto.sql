-- Conserva la firma y las reglas de acceso; calcula el historial del lote una vez.
-- No cambia pagos, vigencias ni la función individual usada al consumir créditos.
create or replace function public.estado_paquetes_lista(p_gym bigint, p_cliente_ids bigint[], p_fecha date)
returns table(cliente_id bigint, membresia boolean, plan text, totales integer,
              usadas integer, restantes integer, vence text, sin_clases boolean)
language sql stable security definer set search_path = '' as $function$
  with permiso as materialized (
    select public.is_superadmin() or (p_gym = public.auth_gym_id()
      and public.auth_app_rol() = any(array['admin','staff','superadmin','recepcion'])) as ok
  ),
  personas as materialized (
    select c.id, public._norm_nombre(c.nombre) as nombre
    from public.clientes c where c.gym_id=p_gym and (select ok from permiso)
  ),
  unicos as (
    select nombre, min(id) as id from personas where nombre is not null
    group by nombre having count(*)=1
  ),
  elegidos as materialized (select id from personas where id=any(p_cliente_ids)),
  compras as materialized (
    select p.id, p.cliente_id, public._norm_nombre(p.cliente) as nombre,
           p.plan, p.clases_totales, p.clases_usadas, p.vence, p.fecha
    from public.pagos p
    where p.gym_id=p_gym and (select ok from permiso) and coalesce(p.notas,'') <> '__sin_pago__'
  ),
  vinculadas as materialized (
    select e.id as socio, p.* from compras p join elegidos e on e.id=p.cliente_id
    union all
    select e.id as socio, p.* from compras p join unicos u on u.nombre=p.nombre
    join elegidos e on e.id=u.id where p.cliente_id is null
  ),
  historial as materialized (
    select v.*,
      case when coalesce(clases_totales,0)>=0 then public._fecha_pago(vence) end as fin,
      case when clases_totales>0 then public._fecha_pago(fecha) end as inicio
    from vinculadas v
  ),
  resumen as (
    select socio,
      bool_or(coalesce(clases_totales,0)=0 and fin>=p_fecha) as membresia,
      coalesce(sum(clases_totales-coalesce(clases_usadas,0)) filter (
        where clases_totales>0 and coalesce(clases_usadas,0)<clases_totales
          and (fin is null or fin>=p_fecha)),0)::int as restantes,
      bool_or(clases_totales>0) as tiene_paquete
    from historial group by socio
  ),
  disponible as (
    select distinct on (socio) socio, plan, clases_totales, clases_usadas, vence
    from historial where clases_totales>0 and coalesce(clases_usadas,0)<clases_totales
      and (fin is null or fin>=p_fecha) and (inicio is null or inicio<=p_fecha)
    order by socio, fin asc nulls last, inicio asc nulls last, id asc
  ),
  ultimo as (
    select distinct on (socio) socio, plan, clases_totales, clases_usadas, vence
    from historial where clases_totales>0
    order by socio, inicio desc nulls last, id desc
  )
  select e.id, coalesce(r.membresia,false), coalesce(d.plan,u.plan),
    coalesce(d.clases_totales,u.clases_totales), coalesce(d.clases_usadas,u.clases_usadas),
    coalesce(r.restantes,0), coalesce(d.vence,u.vence),
    not coalesce(r.membresia,false) and coalesce(r.restantes,0)=0 and coalesce(r.tiene_paquete,false)
  from elegidos e left join resumen r on r.socio=e.id
  left join disponible d on d.socio=e.id left join ultimo u on u.socio=e.id
$function$;
-- CREATE OR REPLACE conserva los grants existentes; el predicado de roles es idéntico.
