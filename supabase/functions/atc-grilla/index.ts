// Edge Function "atc-grilla": ingresa a ATC con un usuario del club, lee la grilla de un día y la devuelve a la app.
// Solo LEE de ATC (el único POST es el ingreso). Vía no oficial: si ATC cambia su web, puede dejar de andar.
// Secretos (Edge Functions -> Secrets): ATC_EMAIL y ATC_PASSWORD. Publicar con "Verify JWT" desactivado.
// Entrada: POST { "fecha": "YYYY-MM-DD", "token": "<sesión de la app>" }
import { normalizar } from './normalizar.ts'

const BASE = 'https://alquilatucancha.com'
const CLUB = 1669
const PAGINA = `${BASE}/club/nodo-club-de-padel-co-villa-ramallo`
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno
const env = (k: string) => D.env.get(k) as string | undefined

function juntarCookies(r: Response, jar: Map<string, string>) {
  for (const c of r.headers.getSetCookie()) {
    const par = c.split(';')[0]
    const i = par.indexOf('=')
    jar.set(par.slice(0, i), par.slice(i + 1))
  }
}
const cookies = (jar: Map<string, string>) => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')

async function leerATC(fecha: string) {
  const email = env('ATC_EMAIL'), password = env('ATC_PASSWORD')
  if (!email || !password) throw new Error('Faltan los secretos ATC_EMAIL y ATC_PASSWORD')
  const jar = new Map<string, string>()
  const p = await fetch(PAGINA)
  juntarCookies(p, jar)
  const html = await p.text()
  const csrf = html.match(/crsfToken["']?\s*[:=]\s*["']([^"']+)/)?.[1] ?? html.match(/name="csrf-token" content="([^"]+)/)?.[1]
  const cabeceras = () => {
    const h: Record<string, string> = { Accept: 'application/json', Cookie: cookies(jar), Referer: PAGINA, 'X-Requested-With': 'XMLHttpRequest' }
    if (csrf) h['X-CSRF-TOKEN'] = csrf
    const x = jar.get('XSRF-TOKEN')
    if (x) h['X-XSRF-TOKEN'] = decodeURIComponent(x)
    return h
  }
  const l = await fetch(`${BASE}/c/account/login?sportclub=${CLUB}`, {
    method: 'POST', headers: { ...cabeceras(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, remember: false }),
  })
  if (!l.ok) throw new Error(`ATC rechazó el ingreso (${l.status})`)
  juntarCookies(l, jar)
  const r = await fetch(`${BASE}/c/sportclubs/${CLUB}/bookings?day=${fecha}`, { headers: cabeceras() })
  if (!r.ok) throw new Error(`ATC no entregó la grilla (${r.status})`)
  return normalizar(await r.json())
}

D.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const { fecha, token } = await req.json().catch(() => ({}))
    if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || typeof token !== 'string') return json({ error: 'Pedido inválido' }, 400)
    const url = env('SUPABASE_URL')!, clave = env('SUPABASE_SERVICE_ROLE_KEY')!
    const h = { apikey: clave, Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' }
    // primero se valida la sesión de la app: sin ella no se consulta ATC ni se entregan nombres
    const s = await fetch(`${url}/rest/v1/rpc/reservas_nodo_validar`, { method: 'POST', headers: h, body: JSON.stringify({ p_token: token }) })
    if (!s.ok || (await s.json()) !== true) return json({ error: 'La sesión venció. Volvé a ingresar.' }, 401)
    const reservas = await leerATC(fecha)
    const actualizado = new Date().toISOString()
    const g = await fetch(`${url}/rest/v1/reservas_nodo_atc_grilla?on_conflict=fecha`, {
      method: 'POST', headers: { ...h, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ fecha, reservas, actualizado }),
    })
    if (!g.ok) throw new Error(`No se pudo guardar (${g.status})`)
    return json({ reservas, actualizado })
  } catch (e) {
    return json({ error: (e as Error).message }, 502)
  }
})
