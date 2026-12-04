// storefront-order-status — v6: soporta checkouts de SUSCRIPCIÓN (domiciliación).
//   Antes: solo buscaba en storefront_orders → las compras recurrentes daban 404 en bucle
//   y la success page se quedaba en "Confirmando tu pago..." (bug cazado en certificación 08-jul).
//   Ahora: si no hay orden, consulta la sesión en Stripe; si es suscripción pagada, responde
//   paid:true con los datos de member_subscriptions. Migrado a Deno.serve nativo.
// anon GET ?session_id=cs_xxx — devuelve info para la success page.
import { stripeSettlement } from '../_shared/stripe-settlement.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const APP_URL = new URL(Deno.env.get('SITE_URL') || 'https://myvelum.app').origin;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-portal-token',
};
function json(b: unknown, s = 200){ return new Response(JSON.stringify(b),{status:s,headers:{...CORS,'Content-Type':'application/json'}}); }

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const url = new URL(req.url);
    const sessionId = url.searchParams.get('session_id') || '';
    if (!sessionId || !sessionId.startsWith('cs_')) return json({ error: 'session_id requerido' }, 400);
    // Una referencia de compra no acredita la identidad del atleta. Solo devolver
    // su enlace secreto si el solicitante ya posee el token de esa misma ficha.
    const portalToken = req.headers.get('x-portal-token') || '';
    const portalAccess = (cliente: any) => {
      const authenticated = !!portalToken && portalToken === cliente?.portal_token;
      return {
        portal_link: authenticated ? `${APP_URL}/atleta?token=${encodeURIComponent(portalToken)}` : `${APP_URL}/atleta`,
        requires_login: !authenticated,
      };
    };

    const db = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const { data: order, error: orderError } = await db.from('storefront_orders').select('id, gym_id, package_id, status, customer_email, customer_name, amount_cents, cliente_id, paid_at, metadata, stripe_account_id, stripe_payment_intent_id, application_fee_cents').eq('stripe_session_id', sessionId).maybeSingle();
    if (orderError) {
      console.error('storefront-order-status: consulta de orden', orderError.code);
      return json({ error: 'No se pudo consultar la compra. Vuelve a intentarlo en unos segundos.' }, 503);
    }

    if (order) {
      const { data: pkg } = await db.from('packages').select('name, duration_days, num_classes, unlimited_classes').eq('id', order.package_id).maybeSingle();
      const { data: gym } = await db.from('gyms').select('nombre').eq('id', order.gym_id).maybeSingle();
      const { data: sf } = await db.from('gym_storefront').select('slug').eq('gym_id', order.gym_id).maybeSingle();
      let cliente: any = null;
      if (order.cliente_id) {
        const { data: c } = await db.from('clientes').select('nombre, email, numero_cliente, portal_token').eq('id', order.cliente_id).eq('gym_id', order.gym_id).maybeSingle();
        cliente = c;
      }
      // The charge can settle after checkout completes. Refresh only this paid order.
      if (order.status === 'paid' && order.stripe_account_id && order.stripe_payment_intent_id) {
        try {
          const { data: pago } = await db.from('pagos').select('id,stripe_balance_transaction_id')
            .eq('gym_id', order.gym_id).eq('stripe_session_id', sessionId).maybeSingle();
          if (pago && !pago.stripe_balance_transaction_id) {
            const pi = encodeURIComponent(order.stripe_payment_intent_id);
            const res = await fetch(`https://api.stripe.com/v1/payment_intents/${pi}?expand[]=latest_charge.balance_transaction`, {
              headers: { Authorization: `Bearer ${Deno.env.get('STRIPE_SECRET_KEY')}`, 'Stripe-Account': order.stripe_account_id,
                'Stripe-Version': '2024-11-20.acacia' }, signal: AbortSignal.timeout(3000),
            });
            if (res.ok) {
              const payment = await res.json();
              const fields = stripeSettlement(payment.latest_charge, order.amount_cents, order.application_fee_cents || 0, true);
              if (fields.stripe_balance_transaction_id) {
                const { error } = await db.from('pagos').update(fields).eq('id', pago.id)
                  .eq('gym_id', order.gym_id).is('stripe_balance_transaction_id', null);
                if (error) console.warn('No se pudo conciliar el pago', error.code);
              }
            }
          }
        } catch { console.warn('Conciliación de la orden pendiente'); }
      }
      return json({
        ok: true,
        status: order.status,
        paid: order.status === 'paid',
        reserva: order.metadata?.reserva_horario_id && order.metadata?.reserva_fecha
          ? (order.metadata.reserva_resultado || 'por_verificar') : null,
        gym: gym ? { nombre: gym.nombre, slug: sf?.slug } : null,
        package: pkg,
        amount_mxn: order.amount_cents / 100,
        customer: { email: order.customer_email, name: order.customer_name },
        cliente: cliente ? {
          nombre: cliente.nombre,
          email: cliente.email,
          numero_cliente: cliente.numero_cliente,
          ...portalAccess(cliente),
        } : null,
      });
    }

    // Los cargos directos viven en la cuenta conectada. Resolverla por la sesión
    // registrada, nunca por un gym o una cuenta que envíe el visitante.
    const { data: pendingMember, error: memberError } = await db.from('member_subscriptions')
      .select('gym_id,stripe_account_id').eq('stripe_checkout_session_id', sessionId).maybeSingle();
    if (memberError) return json({ error: 'No se pudo consultar la mensualidad.' }, 503);
    let accountId = pendingMember?.stripe_account_id || null;
    let gymId = pendingMember?.gym_id || null;
    if (!pendingMember) {
      const { data: link, error: linkError } = await db.from('payment_links')
        .select('gym_id').eq('session_id', sessionId).maybeSingle();
      if (linkError) return json({ error: 'No se pudo consultar el enlace.' }, 503);
      const { data: recorded, error: recordedError } = await db.from('pagos')
        .select('gym_id').eq('stripe_session_id', sessionId).maybeSingle();
      if (recordedError) return json({ error: 'No se pudo consultar el pago.' }, 503);
      if (link && recorded && link.gym_id !== recorded.gym_id) return json({ error: 'Referencia inconsistente.' }, 409);
      gymId = link?.gym_id || recorded?.gym_id || null;
      if (gymId) {
        const { data: merchant, error: merchantError } = await db.from('gyms')
          .select('stripe_account_id').eq('id', gymId).maybeSingle();
        if (merchantError || !merchant) return json({ error: 'No se pudo consultar el comercio.' }, 503);
        accountId = merchant.stripe_account_id || null;
      }
    }
    if (pendingMember && !accountId) return json({ error: 'La cuenta de cobro requiere revisión.' }, 503);

    // Las sesiones históricas sin cuenta asociada se consultan en la plataforma.
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    if (stripeKey) {
      const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { 'Authorization': `Bearer ${stripeKey}`, 'Stripe-Version': '2024-11-20.acacia',
          ...(accountId ? { 'Stripe-Account': accountId } : {}) },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok && res.status !== 404) return json({ error: 'No se pudo confirmar la compra con Stripe. Vuelve a consultar.' }, 503);
      if (res.ok) {
        const session = await res.json();
        if (session.id !== sessionId || (gymId && session.metadata?.gym_id && Number(session.metadata.gym_id) !== gymId)) {
          return json({ error: 'Orden no encontrada' }, 404);
        }
        if (session.status === 'expired') return json({ ok: true, status: 'expired', paid: false });
        if (session.mode === 'subscription') {
          const paid = session.payment_status === 'paid';
          const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;
          let ms: any = null, cliente: any = null, gym: any = null, sfSlug: string | null = null, pkg: any = null;
          if (subId) {
            let query = db.from('member_subscriptions').select('gym_id, package_id, cliente_id, cliente_nombre, customer_email, amount_cents, status').eq('stripe_subscription_id', subId);
            if (gymId) query = query.eq('gym_id', gymId);
            const { data, error } = await query.maybeSingle();
            if (error) return json({ error: 'No se pudo consultar la activación.' }, 503);
            ms = data;
          }
          if (ms) {
            const { data: g } = await db.from('gyms').select('nombre').eq('id', ms.gym_id).maybeSingle();
            gym = g;
            const { data: sf } = await db.from('gym_storefront').select('slug').eq('gym_id', ms.gym_id).maybeSingle();
            sfSlug = sf?.slug ?? null;
            const { data: p } = await db.from('packages').select('name, duration_days, num_classes, unlimited_classes').eq('id', ms.package_id).maybeSingle();
            pkg = p;
            if (ms.cliente_id) {
              const { data: c } = await db.from('clientes').select('nombre, email, numero_cliente, portal_token').eq('id', ms.cliente_id).eq('gym_id', ms.gym_id).maybeSingle();
              cliente = c;
            }
          }
          return json({
            ok: true,
            status: paid ? 'paid' : 'pending',
            paid,
            recurring: true,
            gym: gym ? { nombre: gym.nombre, slug: sfSlug } : null,
            package: pkg,
            amount_mxn: ms ? ms.amount_cents / 100 : (session.amount_total || 0) / 100,
            customer: { email: ms?.customer_email || session.customer_email || '', name: ms?.cliente_nombre || '' },
            cliente: cliente ? {
              nombre: cliente.nombre,
              email: cliente.email,
              numero_cliente: cliente.numero_cliente,
              ...portalAccess(cliente),
            } : null,
          });
        }
        // Pago único SIN orden de storefront: puede ser un LINK DE COBRO manual
        // (source='manual_link') — no crea storefront_orders, el webhook lo registra
        // directo en `pagos` por stripe_session_id. Si la sesión está pagada, buscamos ahí.
        const paidPay = session.payment_status === 'paid';
        if (paidPay) {
          const { data: pago } = await db.from('pagos')
            .select('gym_id, cliente_id, cliente, monto, plan')
            .eq('stripe_session_id', sessionId).maybeSingle();
          if (pago && (!gymId || pago.gym_id === gymId)) {
            const { data: g } = await db.from('gyms').select('nombre').eq('id', pago.gym_id).maybeSingle();
            const { data: sf } = await db.from('gym_storefront').select('slug').eq('gym_id', pago.gym_id).maybeSingle();
            // El nombre no identifica al comprador: no entregar el portal de un homónimo.
            let cliente: { nombre: string; email: string | null; numero_cliente: number | null; portal_link: string; requires_login: boolean } | null = null;
            if (pago.cliente_id) {
              const { data: c } = await db.from('clientes')
                .select('nombre, email, numero_cliente, portal_token')
                .eq('gym_id', pago.gym_id).eq('id', pago.cliente_id).maybeSingle();
              if (c) cliente = {
                nombre: c.nombre, email: c.email, numero_cliente: c.numero_cliente,
                ...portalAccess(c),
              };
            }
            return json({
              ok: true,
              status: 'paid',
              paid: true,
              gym: g ? { nombre: g.nombre, slug: sf?.slug } : null,
              package: pago.plan ? { name: pago.plan } : null,
              amount_mxn: Number(pago.monto) || (session.amount_total || 0) / 100,
              customer: { email: session.customer_email || cliente?.email || '', name: pago.cliente || '' },
              cliente,
            });
          }
          // Pagada en Stripe pero el webhook aún no registró el pago: aún "procesando".
        }
        // Sesión de pago único que aún no aterriza: el webhook va en camino.
        return json({ ok: true, status: 'pending', paid: false });
      }
    }
    return json({ error: 'Orden no encontrada' }, 404);
  } catch (e) {
    console.error('storefront-order-status:', e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
