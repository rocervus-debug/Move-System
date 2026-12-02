// stripe-checkout-create — v23: paquetes solo_primera_vez (clase muestra) se rechazan si la persona ya compró en el gym
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey' };
const APP_URL = new URL(Deno.env.get('SITE_URL') || 'https://myvelum.app').origin;
const MEMBER_LIMITS: Record<string, number> = { pro: 60, basic: 60, free: 50 };

function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } }); }
function getClientIP(req: Request): string { const h = req.headers; return ((h.get('cf-connecting-ip') || h.get('x-real-ip') || (h.get('x-forwarded-for') || '').split(',')[0]) || 'unknown').trim(); }
async function checkRateLimit(db: any, key: string, max: number, win: number): Promise<boolean> { const { data } = await db.rpc('check_rate_limit', { p_key: key, p_max_per_window: max, p_window_seconds: win, p_block_seconds: 0 }); return data !== false; }
function flatten(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === null || v === undefined) continue;
    if (Array.isArray(v)) v.forEach((item, i) => { if (typeof item === 'object') Object.assign(out, flatten(item as Record<string, unknown>, `${key}[${i}]`)); else out[`${key}[${i}]`] = String(item); });
    else if (typeof v === 'object') Object.assign(out, flatten(v as Record<string, unknown>, key));
    else out[key] = String(v);
  }
  return out;
}
async function stripeFetch(path: string, method: string, body: Record<string, unknown> | undefined, secretKey: string, stripeAccount?: string) {
  const params = body ? new URLSearchParams(flatten(body)).toString() : undefined;
  const headers: Record<string,string> = { 'Authorization': `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-11-20.acacia' };
  // Cobro DIRECTO: crear en la cuenta del gym → el gym paga su comisión de Stripe (recibe el neto).
  if (stripeAccount) headers['Stripe-Account'] = stripeAccount;
  const res = await fetch(`https://api.stripe.com/v1${path}`, { method, headers, body: params });
  const j = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${JSON.stringify(j).slice(0,300)}`);
  return j;
}
function sanitizeDescriptor(name: string): string {
  let s = (name||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-zA-Z0-9 ]/g,'').trim().slice(0,20);
  if (s.length < 5) s = (s + ' VELUM').slice(0,20).trim();
  return s;
}
function safeReturnTo(url: string | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  try { const u = new URL(url); if (u.origin === APP_URL) return url; } catch(_) {}
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const stripeSecret = Deno.env.get('STRIPE_SECRET_KEY');
    if (!stripeSecret) return json({ error: 'Stripe no configurado.' }, 500);
    const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const ip = getClientIP(req);
    const ok = await checkRateLimit(db, `checkout_ip:${ip}`, 20, 60);
    if (!ok) return json({ error: 'Demasiados intentos.' }, 429);

    const body = await req.json();
    const { slug, package_id, customer, session_id: visitorSession, return_to } = body;
    // Clase que el visitante está reservando (storefront en modo 'pago'). Validadas
    // estrictas: vienen del navegador. Sin ellas el flujo es una compra normal.
    const rHorario = (typeof body.horario_id === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.horario_id))
      ? body.horario_id : '';
    const rFecha = (typeof body.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha))
      ? body.fecha : '';
    if (!slug || !package_id || !customer?.email) return json({ error: 'slug, package_id y customer.email son requeridos.' }, 400);

    const { data: sf, error: sfErr } = await db.from('gym_storefront').select('gym_id, slug, is_enabled').eq('slug', slug.toLowerCase()).maybeSingle();
    if (sfErr) { console.error('sf:', sfErr); return json({ error: 'Error consultando storefront.' }, 500); }
    if (!sf || !sf.is_enabled) return json({ error: 'Storefront no disponible.' }, 404);

    const { data: gym, error: gymErr } = await db.from('gyms').select('id, nombre, stripe_account_id, stripe_charges_enabled, subscription_plan').eq('id', sf.gym_id).maybeSingle();
    if (gymErr) return json({ error: 'Error gym.' }, 500);
    if (!gym?.stripe_account_id) return json({ error: 'El gym aún no ha conectado Stripe.' }, 400);
    if (!gym.stripe_charges_enabled) {
      // El comercio puede regresar del alta antes de que llegue account.updated.
      const account = await stripeFetch('/accounts/' + encodeURIComponent(gym.stripe_account_id), 'GET', undefined, stripeSecret);
      if (account.id !== gym.stripe_account_id || !account.charges_enabled) {
        return json({ error: 'El gym aún no puede aceptar cobros.' }, 400);
      }
      const syncedAt = new Date().toISOString();
      const { data: synced, error: syncError } = await db.from('gyms').update({
        stripe_charges_enabled: true,
        stripe_payouts_enabled: !!account.payouts_enabled,
        stripe_details_submitted: !!account.details_submitted,
        stripe_account_status: account.payouts_enabled ? 'enabled' : 'pending',
        stripe_last_sync_at: syncedAt,
        ...(account.details_submitted ? { stripe_onboarded_at: syncedAt } : {}),
      }).eq('id', gym.id).eq('stripe_account_id', account.id).select('id').maybeSingle();
      if (syncError || !synced) return json({ error: 'No se pudo confirmar la conexión del gimnasio.' }, 503);
    }

    const { data: pkg } = await db.from('packages').select('id, name, price_mxn, num_classes, duration_days, gym_id, is_active, billing_type, solo_primera_vez').eq('id', package_id).maybeSingle();
    if (!pkg || pkg.gym_id !== sf.gym_id || !pkg.is_active) return json({ error: 'Paquete no disponible.' }, 400);
    const { data: listing } = await db.from('storefront_listings').select('id, is_public').eq('package_id', package_id).eq('gym_id', sf.gym_id).maybeSingle();
    if (!listing?.is_public) return json({ error: 'Paquete no está publicado.' }, 400);

    // Clase muestra: solo para la primera visita. Coincide por correo, teléfono o
    // nombre completo contra pagos, órdenes pagadas y visitas de ESTE gym.
    if (pkg.solo_primera_vez) {
      const { data: yaCompro, error: ycErr } = await db.rpc('ya_compro_en_gym', {
        p_gym: gym.id, p_email: customer.email || '', p_tel: customer.phone || '', p_nombre: customer.name || '',
      });
      if (ycErr) { console.error('ya_compro_en_gym:', ycErr); return json({ error: 'No pudimos validar tu compra. Intenta de nuevo.' }, 500); }
      if (yaCompro) return json({ error: `${pkg.name} es solo para tu primera visita y ya tienes compras registradas aquí. Elige otra opción, como la clase suelta.`, code: 'solo_primera_vez' }, 409);
    }

    // La identidad se resuelve en la sede por el correo de compra.
    const { data: socioCompra, error: socioError } = await db.from('clientes').select('id')
      .eq('gym_id', gym.id).eq('email', customer.email).maybeSingle();
    if (socioError) return json({ error: 'No se pudo confirmar la ficha del comprador.' }, 503);

    const isRecurring = pkg.billing_type === 'recurring';

    const planLc = (gym.subscription_plan || '').toLowerCase();
    if (planLc in MEMBER_LIMITS) {
      const { data: existingCli } = await db.from('clientes').select('id').eq('gym_id', gym.id).eq('email', (customer.email || '').toLowerCase()).maybeSingle();
      if (!existingCli) {
        const { count } = await db.from('clientes').select('id', { count: 'exact', head: true }).eq('gym_id', gym.id);
        if ((count || 0) >= MEMBER_LIMITS[planLc]) {
          return json({ error: 'Este gym alcanzó su capacidad de miembros por ahora. Contáctalos directamente para inscribirte.' }, 403);
        }
      }
    }

    const amountCents = Math.round(Number(pkg.price_mxn) * 100);
    if (amountCents < 1000) return json({ error: 'Monto mínimo $10 MXN.' }, 400);

    const descriptor = sanitizeDescriptor(gym.nombre);
    const returnTo = safeReturnTo(return_to);
    const successUrl = returnTo
      ? (returnTo + (returnTo.includes('?') ? '&' : '?') + 'session_id={CHECKOUT_SESSION_ID}')
      : `${APP_URL}/storefront-success?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = returnTo || `${APP_URL}/g/${slug}?canceled=1`;

    const productName = `${gym.nombre} — ${pkg.name}`;
    const productDesc = pkg.num_classes ? `${pkg.num_classes} clases · ${pkg.duration_days} días` : `${pkg.duration_days} días de acceso`;

    const sharedMeta = { cliente_id: socioCompra?.id ? String(socioCompra.id) : '', gym_id: String(gym.id), package_id: String(pkg.id), slug, customer_email: customer.email, customer_name: customer.name || '', customer_phone: customer.phone || '', visitor_session: visitorSession || '', reserva_horario_id: rHorario, reserva_fecha: rFecha };

    if (isRecurring) {
      // Cobro DIRECTO en la cuenta del gym (gym paga su fee de Stripe). Sin transfer_data/on_behalf_of.
      const subData: Record<string, unknown> = {
        metadata: { ...sharedMeta, velum_member_sub: 'true', velum_fee_pct: '0' },
      };

      const session = await stripeFetch('/checkout/sessions', 'POST', {
        mode: 'subscription',
        payment_method_types: ['card'],
        line_items: [{ quantity: 1, price_data: { currency: 'mxn', unit_amount: amountCents, recurring: { interval: 'month' }, product_data: { name: productName, description: `Mensualidad domiciliada · ${productDesc}` } } }],
        subscription_data: subData,
        customer_email: customer.email,
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata: { ...sharedMeta, velum_member_sub: 'true', core_checkout:'tracked' },
        locale: 'es',
      }, stripeSecret, gym.stripe_account_id) as { id: string; url: string };

      const {error: pendingError} = await db.from('member_subscriptions').insert({
        stripe_checkout_session_id:session.id,
        gym_id: gym.id, package_id: pkg.id, cliente_nombre: customer.name || null, customer_email: customer.email,
        status: 'incomplete', amount_cents: amountCents, application_fee_pct: 0, interval: 'month',
        stripe_account_id: gym.stripe_account_id,
      });

      if (pendingError) {
        await stripeFetch('/checkout/sessions/'+session.id+'/expire','POST',{},stripeSecret,gym.stripe_account_id);
        return json({error:'No se pudo guardar la mensualidad. Intenta de nuevo.'},500);
      }
      return json({ ok: true, session_id: session.id, checkout_url: session.url, recurring: true });
    }

    // Cobro DIRECTO en la cuenta del gym (gym paga su fee de Stripe). Sin transfer_data/on_behalf_of.
    const paymentIntentData: Record<string, unknown> = {
      statement_descriptor: descriptor,
      metadata: { gym_id: String(gym.id), package_id: String(pkg.id), customer_email: customer.email, customer_name: customer.name || '', velum_platform: 'true', velum_fee_pct: '0' },
    };

    const session = await stripeFetch('/checkout/sessions', 'POST', {
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [{ quantity: 1, price_data: { currency: 'mxn', unit_amount: amountCents, product_data: { name: productName, description: productDesc } } }],
      payment_intent_data: paymentIntentData,
      customer_email: customer.email,
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: sharedMeta,
      locale: 'es',
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    }, stripeSecret, gym.stripe_account_id) as { id: string; url: string };

    await db.from('storefront_orders').insert({
      gym_id: gym.id, package_id: pkg.id, stripe_session_id: session.id, stripe_account_id: gym.stripe_account_id,
      customer_email: customer.email, customer_name: customer.name || null, customer_phone: customer.phone || null,
      amount_cents: amountCents, application_fee_cents: 0, currency: 'mxn',
      cliente_id: socioCompra?.id || null, status: 'pending', metadata: { visitor_session: visitorSession || null, source: returnTo ? 'atleta_renewal' : 'storefront', fee_pct: 0, reserva_horario_id: rHorario || null, reserva_fecha: rFecha || null },
    });

    return json({ ok: true, session_id: session.id, checkout_url: session.url });
  } catch (e) {
    console.error('stripe-checkout-create:', e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
