-- Ejecutar sólo en PostgreSQL local con funciones originales + migración candidata.
-- La función original debe estar renombrada a estado_paquetes_lista_original.
\set ON_ERROR_STOP on
begin;
do $$ begin
 if current_setting('velum.qa',true) is distinct from 'local' then
   raise exception 'Prueba exclusiva de fixture local; se requiere velum.qa=local';
 end if;
end $$;
insert into clientes(id,gym_id,nombre)
select i,30,case i when 1 then 'Peña José' when 2 then 'Pena Jose' when 3 then 'Ana Ñúñez'
 when 4 then '  Julia  Méndez ' when 5 then '' when 6 then null else 'Persona '||i end
from generate_series(1,327) i;
insert into clientes values(999,31,'Ana Ñúñez');
insert into pagos(id,gym_id,cliente_id,cliente,plan,clases_totales,clases_usadas,vence,fecha,notas)
select i,30,case when i%3=0 then null else 1+(i%327) end,
 (select nombre from clientes where id=1+(i%327)),
 case when i%17=0 then null else 'Plan '||(i%4) end,
 case when i%4=0 then null when i%4=1 then 0 else 8 end,
 case when i%5=0 then null else i%10 end,
 case i%5 when 0 then null when 1 then '—' when 2 then '2026-12-30' when 3 then '2026-12-31' else '2027-01-31' end,
 case i%4 when 0 then null when 1 then '2026-12-01' when 2 then '2026-12-31' else '2027-01-02' end,
 case when i%19=0 then '__sin_pago__' else '' end
from generate_series(1,568) i;
-- Identidad vinculada prevalece sobre nombre; legado homónimo nunca se hereda.
insert into pagos values
(1001,30,null,'PENA JOSE','Legado ambiguo',10,0,'2027-02-28','2026-12-01',''),
(1002,30,3,'Nombre antiguo','Tiempo',null,null,'2027-02-28','2026-12-01',''),
(1003,31,3,'Ana Ñúñez','Otro gym',90,0,'2027-02-28','2026-12-01',''),
(1004,30,999,'Ana Ñúñez','ID de otra sede',90,0,'2027-02-28','2026-12-01',''),
(1005,30,null,'ANA NUNEZ','Clases sin fecha',9,null,null,null,''),
(1006,30,3,'Ana Ñúñez',null,4,0,null,'2026-12-10','');
set local request.jwt.claims='{"role":"authenticated","app_rol":"admin","gym_id":30}';
do $$ declare d date; n integer; begin
 foreach d in array array['2026-12-31'::date,'2027-01-01'::date,'2027-01-31'::date] loop
  with original as (select * from estado_paquetes_lista_original(30,array(select id from clientes),d)),
  nuevo as (select * from estado_paquetes_lista(30,array(select id from clientes),d)),
  diferencias as ((select * from original except all select * from nuevo) union all
                 (select * from nuevo except all select * from original))
  select count(*) into n from diferencias;
  if n<>0 then raise exception 'Diferencias de estado: % fecha %',n,d; end if;
 end loop;
end $$;
-- authenticated no tiene SELECT sobre las tablas del fixture: prueba el RPC real.
set local role authenticated;
do $$ declare n integer; begin
 select count(*) into n from estado_paquetes_lista(30,array(select generate_series(1,327)::bigint),'2026-12-31');
 if n<>327 then raise exception 'Admin propio: %',n; end if;
 select count(*) into n from estado_paquetes_lista(31,array[999::bigint],'2026-12-31');
 if n<>0 then raise exception 'Fuga a gym ajeno'; end if;
end $$;
set local request.jwt.claims='{"role":"authenticated","app_rol":"atleta","gym_id":30}';
do $$ begin if exists(select 1 from estado_paquetes_lista(30,array[1::bigint],'2026-12-31')) then raise exception 'Atleta no permitido';end if;end $$;
set local request.jwt.claims='{"role":"authenticated","app_rol":"coach","gym_id":30}';
do $$ begin if exists(select 1 from estado_paquetes_lista(30,array[1::bigint],'2026-12-31')) then raise exception 'Coach no permitido';end if;end $$;
set local request.jwt.claims='{"role":"authenticated","app_rol":"recepcion","gym_id":30}';
do $$ begin if (select count(*) from estado_paquetes_lista(30,array[1::bigint,999::bigint],'2026-12-31'))<>1 then raise exception 'Recepcion propio/ajeno';end if;end $$;
set local request.jwt.claims='{"role":"authenticated","app_rol":"staff","gym_id":30}';
do $$ begin if (select count(*) from estado_paquetes_lista(30,array[1::bigint],'2026-12-31'))<>1 then raise exception 'Staff propio';end if;end $$;
reset role;
set local role anon;
set local request.jwt.claims='{"role":"anon"}';
do $$ begin if exists(select 1 from estado_paquetes_lista(30,array[1::bigint],'2026-12-31')) then raise exception 'Anon no permitido';end if;end $$;
rollback;
\echo PASS equivalencia 327 socios x 3 fechas; acentos, legado, homonimos, planes futuros/agotados, permisos admin/recepcion/staff/coach/atleta/anon y gym ajeno.
