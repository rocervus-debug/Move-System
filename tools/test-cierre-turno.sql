-- Ejecutar con psql en una base de QA que ya tenga la migración. Todo se revierte.
begin;
create temp table caso_turno(gym bigint,otro bigint,admin_id bigint,recepcion_id bigint,turno uuid,dia date);
do $$
declare g bigint; h bigint; a bigint; r bigint;
begin
  insert into public.gyms(nombre,slug,activo) values('QA Turno','qa-turno-'||gen_random_uuid(),true) returning id into g;
  insert into public.gyms(nombre,slug,activo) values('QA Otra sede','qa-otra-'||gen_random_uuid(),true) returning id into h;
  insert into public.usuarios(nombre,email,password,rol,activo,gym_id)
    values('QA Admin',gen_random_uuid()||'@example.test','!','admin',true,g) returning id into a;
  insert into public.usuarios(nombre,email,password,rol,activo,gym_id)
    values('QA Recepción',gen_random_uuid()||'@example.test','!','recepcion',true,g) returning id into r;
  insert into caso_turno values(g,h,a,r,gen_random_uuid(),(now() at time zone 'America/Mexico_City')::date);
  insert into public.visitas(gym_id,nombre,fecha,metodo,monto) values(g,'Anterior',current_date,'Efectivo',999);
end $$;
grant select on caso_turno to authenticated;
create function pg_temp.sesion(g bigint,u bigint,r text) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('role','authenticated','app_rol',r,'gym_id',g,'sub',u::text,'aud','authenticated','iss','supabase','exp',extract(epoch from now())+3600)::text,true)
$$;
set local role authenticated;
do $$
declare t caso_turno; j jsonb;
begin
  select * into t from caso_turno;
  perform pg_temp.sesion(t.gym,t.recepcion_id,'recepcion');
  j:=public.core_turno_recepcion(t.gym,'abrir',t.turno,40);
  if j->'abierto'->>'id' is distinct from t.turno::text or j->'abierto' ?| array['fondo','cobrado'] then raise exception 'Apertura ciega'; end if;
  perform public.core_turno_recepcion(t.gym,'abrir',t.turno,40);
  begin
    perform public.core_turno_recepcion(t.otro);
    raise exception 'Acceso cruzado permitido';
  exception when insufficient_privilege then null; end;
  foreach j in array array['"atleta"'::jsonb,'"coach"'::jsonb] loop
    perform pg_temp.sesion(t.gym,t.recepcion_id,j#>>'{}');
    begin
      perform public.core_turno_recepcion(t.gym);
      raise exception 'Rol prohibido permitido';
    exception when insufficient_privilege then null; end;
  end loop;
  perform pg_temp.sesion(t.gym,t.recepcion_id,'recepcion');
  begin
    perform public.core_turno_recepcion(t.gym,'abrir',gen_random_uuid(),40);
    raise exception 'Segunda apertura permitida' using errcode='XX000';
  exception when raise_exception then null; end;
  if has_table_privilege(current_user,'core_turnos_privado.turnos','select') or has_table_privilege(current_user,'core_turnos_privado.turnos','insert') then raise exception 'Privilegios directos'; end if;
end $$;
reset role;
do $$
declare t caso_turno; pago bigint;
begin
  select * into t from caso_turno;
  insert into public.pagos(gym_id,cliente,plan,metodo,fecha,vence,notas,monto,source,is_legacy) values
   (t.gym,'Prueba','Clase','Efectivo',t.dia::text,t.dia::text,'',65,'admin',true) returning id into pago;
  update public.pagos set monto=60.50 where id=pago;
  insert into public.pagos(gym_id,cliente,plan,metodo,fecha,vence,notas,monto,source,is_legacy) values
   (t.gym,'Prueba','Clase','Transferencia',t.dia::text,t.dia::text,'',100,'admin',true),
   (t.gym,'Prueba','Clase','Efectivo',t.dia::text,t.dia::text,'',100,'storefront',true),
   (t.gym,'Prueba','Clase','Efectivo',t.dia::text,t.dia::text,'__sin_pago__',10,'admin',true);
  insert into public.visitas(gym_id,nombre,fecha,metodo,monto) values
   (t.gym,'Visita',t.dia,'Efectivo',25),(t.gym,'Histórica',t.dia-1,'Efectivo',50),
   (t.gym,'Eliminar',t.dia,'Efectivo',25),(t.otro,'Otra sede',t.dia,'Efectivo',100);
  delete from public.visitas where gym_id=t.gym and nombre='Eliminar';
end $$;
set local role authenticated;
do $$
declare t caso_turno; j jsonb;
begin
  select * into t from caso_turno;
  perform pg_temp.sesion(t.gym,t.admin_id,'admin');
  j:=public.core_turno_recepcion(t.gym);
  if (j->'abierto'->>'cobrado')::numeric is distinct from 85.5 then raise exception 'Cobros fuera del turno o total incorrecto %',j; end if;
  perform pg_temp.sesion(t.gym,t.recepcion_id,'recepcion');
  j:=public.core_turno_recepcion(t.gym,'cerrar',t.turno,null,119,5,'Revisar referencia QA','Entregar llaves');
  if j->'abierto'<>'null'::jsonb or j->'ultima_entrega' ?| array['contado','esperado','diferencia'] then raise exception 'Cierre ciego'; end if;
  perform public.core_turno_recepcion(t.gym,'cerrar',t.turno,null,119,5,'Revisar referencia QA','Entregar llaves');
  begin
    perform public.core_turno_recepcion(t.gym,'cerrar',t.turno,null,999,5);
    raise exception 'Cambio de cierre permitido' using errcode='XX000';
  exception when raise_exception then null; end;
  perform pg_temp.sesion(t.gym,t.admin_id,'admin');
  j:=public.core_turno_recepcion(t.gym,'abrir',gen_random_uuid(),119);
  if (j->'ultima_entrega'->>'diferencia')::numeric is distinct from -1.5 or (j->'ultima_entrega'->>'esperado')::numeric is distinct from 120.5
    or (j->'abierto'->>'cobrado')::numeric is distinct from 0 or j->'ultima_entrega'->>'pendientes'<>'Entregar llaves' then raise exception 'Entrega incorrecta %',j; end if;
end $$;
reset role;
-- Editar movimientos del turno anterior no reescribe el cierre ya entregado.
do $$
declare t caso_turno; j jsonb;
begin
  select * into t from caso_turno;
  update public.pagos set monto=999 where gym_id=t.gym and metodo='Efectivo';
  perform pg_temp.sesion(t.gym,t.admin_id,'admin');
  j:=public.core_turno_recepcion(t.gym);
  if (j->'ultima_entrega'->>'esperado')::numeric is distinct from 120.5
    or (j->'abierto'->>'cobrado')::numeric is distinct from 0 then
    raise exception 'Se alteró la entrega histórica';
  end if;
end $$;
rollback;
