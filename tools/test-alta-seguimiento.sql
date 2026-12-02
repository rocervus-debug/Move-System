begin;
select set_config('request.jwt.claims','{"app_rol":"recepcion","gym_id":8,"sub":"99"}',true);
set local role authenticated;
do $$
declare r jsonb;r2 jsonb;l uuid;c bigint;o uuid:=gen_random_uuid();s uuid;op uuid;
begin
 r:=public.core_alta_persona(8,o,'prospecto','Ángela Muñoz','qa-ange@example.invalid','5551119900');
 l:=(r->>'id')::uuid;
 r2:=public.core_alta_persona(8,o,'prospecto','Ángela Muñoz','qa-ange@example.invalid','5551119900');
 if r<>r2 then raise exception 'Alta no idempotente';end if;
 r2:=public.core_alta_persona(8,gen_random_uuid(),'cliente','Ángela Muñoz','qa-ange@example.invalid','5551119900');
 if r2->'coincidencias' is null then raise exception 'No detecta prospecto';end if;
 r:=public.core_alta_persona(8,gen_random_uuid(),'cliente','Ángela Muñoz','qa-ange@example.invalid','5551119900',l);
 c:=(r->>'id')::bigint;
 r2:=public.core_alta_persona(8,gen_random_uuid(),'cliente','Ángela Muñoz','qa-ange@example.invalid','5551119900',l);
 if (r2->>'id')::bigint<>c then raise exception 'Conversión duplicada';end if;
 r2:=public.core_alta_persona(8,gen_random_uuid(),'cliente','Otra Ángela','otra@example.invalid','5551119900');
 if r2->'coincidencias' is null then raise exception 'No detecta teléfono';end if;
 op:=gen_random_uuid();
 s:=public.core_seguimiento_guardar(8,op,l,null,'contacto',current_date+1,'programar','Llamar mañana');
 if s<>public.core_seguimiento_guardar(8,op,l,null,'contacto',current_date+1,'programar','Llamar mañana') then raise exception 'Seguimiento no idempotente';end if;
 perform public.core_seguimiento_guardar(8,gen_random_uuid(),l,null,'contacto',current_date+2,'posponer','Nueva fecha');
 if (select count(*) from public.core_seguimiento_lista(8) where lead_id=l and tipo='contacto')<>1 then raise exception 'Duplicó pendiente';end if;
 perform public.core_seguimiento_guardar(8,gen_random_uuid(),l,null,'contacto',current_date,'contactado','Hablamos');
 if not exists(select 1 from public.core_seguimiento_lista(8) where lead_id=l and estado='contactado') then raise exception 'No cierra contacto';end if;
 perform public.core_seguimiento_guardar(8,gen_random_uuid(),l,null,'prueba',current_date,'programar','Prueba solicitada');
 begin
  perform public.core_seguimiento_guardar(8,gen_random_uuid(),l,null,'prueba',current_date,'agendado','');
  raise exception 'Acepta prueba sin reserva';
 exception when raise_exception then if sqlerrm='Acepta prueba sin reserva' then raise;end if;end;
 begin perform public.core_alta_persona(9,gen_random_uuid(),'cliente','Ajeno','ajeno@example.invalid','5559999999');raise exception 'Acepta sede ajena';
 exception when insufficient_privilege then null;end;
 begin perform public.core_seguimiento_lista(9);raise exception 'Lee sede ajena';exception when insufficient_privilege then null;end;
end $$;
reset role;
select set_config('request.jwt.claims','{"app_rol":"atleta","gym_id":8,"sub":"99"}',true);
set local role authenticated;
do $$begin
 begin perform public.core_seguimiento_lista(8);raise exception 'Atleta lee pendientes';exception when insufficient_privilege then null;end;
 begin perform public.core_alta_persona(8,gen_random_uuid(),'cliente','Atleta','atleta@example.invalid','5559999999');raise exception 'Atleta crea';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
