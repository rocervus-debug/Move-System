-- Bloquear el pago elegido antes de debitar y volver a evaluar la política FIFO
-- tras la espera. Dos clases distintas pueden competir por el mismo paquete.
create function public.core_consumir_credito(p_gym bigint,p_socio bigint,p_nombre text,p_fecha date)
returns bigint language plpgsql volatile security invoker set search_path='' as $$
declare
  candidato bigint;
begin
  loop
    candidato := public.paquete_para_consumo(p_gym,p_socio,p_nombre,p_fecha);
    if candidato is null then return null; end if;
    perform 1 from public.pagos where id=candidato and gym_id=p_gym for update;
    if found and candidato=public.paquete_para_consumo(p_gym,p_socio,p_nombre,p_fecha) then
      update public.pagos set clases_usadas=coalesce(clases_usadas,0)+1
       where id=candidato and gym_id=p_gym and coalesce(clases_usadas,0)<clases_totales;
      if found then return candidato; end if;
    end if;
  end loop;
end;
$$;
revoke all on function public.core_consumir_credito(bigint,bigint,text,date) from public,anon,authenticated;
grant execute on function public.core_consumir_credito(bigint,bigint,text,date) to service_role;

create or replace function public.trg_reserva_consumo_paquete() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  consume boolean := (new.estado='checkin' or (new.estado='ausente' and new.fecha>=date '2026-10-02'))
    and (tg_op='INSERT' or coalesce(old.estado,'') not in ('checkin','ausente'));
begin
  if consume and new.pago_id is null then
    new.pago_id:=public.core_consumir_credito(new.gym_id,new.cliente_id,new.cliente_nombre,new.fecha);
    -- Membresías por tiempo, clases de prueba y llegadas sin historial de
    -- paquete mantienen su comportamiento. Una falta también puede registrarse
    -- aunque no quede saldo para descontar.
    if new.estado='checkin' and new.pago_id is null and
       (select s.sin_clases from public.estado_paquete_cliente(new.gym_id,new.cliente_id,new.cliente_nombre,new.fecha) s) then
      raise exception 'El paquete ya no tiene clases disponibles. Actualiza la lista o registra la renovación.' using errcode='P0001';
    end if;
  elsif tg_op='UPDATE' and new.estado='cancelado' and old.estado='reservado'
        and auth.jwt()->>'app_rol'='atleta' and new.fecha>=date '2026-10-02'
        and public.cancelacion_es_tardia(new.gym_id,new.fecha,new.clase_hora) then
    new.cancelacion_tardia:=true;
    if new.pago_id is null then
      new.pago_id:=public.core_consumir_credito(new.gym_id,new.cliente_id,new.cliente_nombre,new.fecha);
    end if;
  elsif tg_op='UPDATE' and old.estado in ('checkin','ausente') and new.estado not in ('checkin','ausente') and old.pago_id is not null then
    update public.pagos set clases_usadas=greatest(0,coalesce(clases_usadas,0)-1) where id=old.pago_id and gym_id=old.gym_id;
    new.pago_id:=null;
    new.cancelacion_tardia:=false;
  end if;
  return new;
end;
$$;

-- Sólo el servicio de check-in puede canjear el token. La entrada del día,
-- la asistencia a la reserva (si existe) y su crédito se confirman juntos.
create function public.core_checkin_qr(p_token text,p_sede bigint)
returns jsonb language plpgsql volatile security invoker set search_path='' as $$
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

  select p.vence,p.plan into ultimo from public.pagos p where p.gym_id=socio.gym_id and p.cliente=socio.nombre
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
$$;
revoke all on function public.core_checkin_qr(text,bigint) from public,anon,authenticated;
grant execute on function public.core_checkin_qr(text,bigint) to service_role;
