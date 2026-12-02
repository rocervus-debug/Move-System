// El token personal se valida en la transacción que registra la llegada.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const token = url.searchParams.get('token') || (req.method === 'POST' ? (await req.json().catch(() => ({})))?.token : null);
  if (!token) return json({ error: 'Token requerido.' }, 400);
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(token)) return json({ error: 'Token inválido.' }, 400);
  const sede = url.searchParams.get('gym');
  if (sede !== null && !/^[1-9]\d{0,15}$/.test(sede)) return json({ error: 'El gimnasio del kiosco no es válido.' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc('core_checkin_qr', { p_token: token, p_sede: sede });
  if (error || !data) return json({ error: 'No se pudo confirmar la entrada. Intenta de nuevo.' }, 503);
  if (data.error) return json({ error: data.error }, data.status);
  return json(data);
});
