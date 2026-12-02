-- Jornada sintética en staging: no cobra en Stripe y revierte todos los registros.
begin;
create temp table jornada_qa(gym bigint,otro bigint,actor bigint,clase uuid,dia date);
do $$
declare g bigint; o bigint; a bigint; h uuid; d date:=(now() at time zone 'America/Mexico_City')::date;
begin
 insert into public.gyms(nombre,slug,activo) values('QA Jornada Ñ','qa-jornada-'||gen_random_uuid(),true) returning id into g;
 insert into public.gyms(nombre,slug,activo) values('QA Otra Jornada','qa-jornada-'||gen_random_uuid(),true) returning id into o;
 insert into public.clientes(gym_id,nombre,email) values(o,'QA Socio ajeno',gen_random_uuid()||'@example.invalid');
 insert into public.usuarios(nombre,email,password,rol,activo,gym_id) values('QA Recepción Ñ',gen_random_uuid()||'@example.invalid','!','admin',true,g) returning id into a;
 insert into public.horarios(gym_id,dia,hora,tipo,coach_id,coach_nombre,cupo,notas,fecha)
 values(g,(array['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'])[extract(dow from d)::int+1],'23:59','QA Fuerza','','',5,'QA rollback',d::text) returning id into h;
 insert into jornada_qa values(g,o,a,h,d);
end $$;
grant select on jornada_qa to authenticated;
select set_config('request.jwt.claims',jsonb_build_object('gym_id',gym,'app_rol','admin','role','authenticated','iss','supabase','aud','authenticated','sub',actor::text,'exp',extract(epoch from now())+3600)::text,true) from jornada_qa;
set local role authenticated;
do $$
declare t jornada_qa; c bigint; b bigint; p bigint; r uuid; op uuid:=gen_random_uuid(); turno uuid:=gen_random_uuid(); resultado jsonb; saldo record;
begin
 select * into t from jornada_qa;
 resultado:=public.core_alta_persona(t.gym,op,'cliente','Ángela Muñoz','jornada-a@example.invalid','5550010001');
 c:=(resultado->>'id')::bigint;
 if c is null then raise exception 'Alta sin identidad'; end if;
 if (public.core_alta_persona(t.gym,op,'cliente','Ángela Muñoz','jornada-a@example.invalid','5550010001')->>'id')::bigint<>c then raise exception 'Alta duplicada';end if;
 resultado:=public.core_alta_persona(t.gym,gen_random_uuid(),'cliente','Ángela Muñoz','jornada-b@example.invalid','5550010002');
 b:=(resultado->>'id')::bigint;
 if b is null or b=c then raise exception 'Homónimo no separado';end if;
 perform public.core_turno_recepcion(t.gym,'abrir',turno,100);
 insert into public.pagos(gym_id,cliente_id,cliente,monto,fecha,vence,plan,metodo,clases_totales,clases_usadas,is_legacy,source,notas,operacion_id)
 values(t.gym,c,'Ángela Muñoz',400,t.dia::text,(t.dia+7)::text,'QA Cuatro clases','Efectivo',4,0,true,'admin','QA rollback',gen_random_uuid()) returning id into p;
 select * into saldo from public.estado_paquete_cliente(t.gym,c,'Ángela Muñoz',t.dia);
 if saldo.restantes<>4 then raise exception 'Cobro sin saldo';end if;
 select * into saldo from public.estado_paquete_cliente(t.gym,b,'Ángela Muñoz',t.dia);
 if saldo.restantes<>0 then raise exception 'Cobro atribuido al homónimo';end if;
 perform public.core_reservar_mostrador(t.gym,t.clase,c,t.dia,'mostrador','reservado');
 select id into strict r from public.reservas where gym_id=t.gym and cliente_id=c and horario_id=t.clase and fecha=t.dia;
 update public.reservas set estado='checkin' where gym_id=t.gym and id=r;
 update public.reservas set estado='checkin' where gym_id=t.gym and id=r;
 if (select clases_usadas from public.pagos where gym_id=t.gym and id=p)<>1 then raise exception 'Llegada descontó distinto de una clase';end if;
 insert into public.pagos(gym_id,cliente_id,cliente,monto,fecha,vence,plan,metodo,clases_totales,clases_usadas,is_legacy,source,notas,operacion_id)
 values(t.gym,c,'Ángela Muñoz',400,t.dia::text,(t.dia+30)::text,'QA Renovación','Efectivo',4,0,true,'admin','QA rollback',gen_random_uuid());
 select * into saldo from public.estado_paquete_cliente(t.gym,c,'Ángela Muñoz',t.dia);
 if saldo.restantes<>7 then raise exception 'Renovación perdió saldo previo';end if;
 resultado:=public.core_turno_recepcion(t.gym);
 if (resultado->'abierto'->>'cobrado')::numeric<>800 then raise exception 'Caja no refleja los dos pagos';end if;
 resultado:=public.core_turno_recepcion(t.gym,'cerrar',turno,null,900,0,'','Jornada verificada');
 if (resultado->'ultima_entrega'->>'diferencia')::numeric<>0 then raise exception 'Cierre incorrecto';end if;
 if exists(select 1 from public.clientes where gym_id=t.otro) then raise exception 'Lee otra sede';end if;
 begin
  perform public.core_turno_recepcion(t.otro);
  raise exception 'Abre caja de otra sede' using errcode='XX000';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'PASS alta idempotente, homónimos, cobro, reserva, llegada repetida, renovación, cierre y aislamiento' as resultado;
rollback;
