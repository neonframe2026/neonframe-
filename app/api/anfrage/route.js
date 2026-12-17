import { pushDb } from '../../../lib/push'
import { addAlert } from '../../../lib/alerts'
import { requireUser } from '../../../lib/api-auth'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 60

// Konfigurator-Anfragen von neonframe.de
// 1. sofort in Supabase speichern (konfigurator_anfragen)
// 2. serverseitig an Make weiterleiten
// 3. bei Fehler: Warnung in der Zentrale (Anfrage bleibt gespeichert)
// PUT ?id=… (nur eingeloggt): gespeicherte Anfrage erneut an Make senden (Knopf in der Zentrale)
// Braucht in Vercel: MAKE_KONFIGURATOR_WEBHOOK, SUPABASE_SERVICE_ROLE_KEY
const ORIGINS = ['https://neonframe.de', 'https://www.neonframe.de', 'https://atcbcn-sh.myshopify.com']
const cors = req => {
  const o = req.headers.get('origin') || ''
  return { 'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }
}

// Bilder nach erfolgreichem Versand aus der Datenbank entfernen (Speicherplatz sparen)
const ohneBilder = p => {
  const out = { ...p }
  for (const k of Object.keys(out)) if (/Base64$/.test(k)) out[k] = out[k] ? '(an Make gesendet)' : ''
  return out
}

async function sendToMake(payload) {
  const url = process.env.MAKE_KONFIGURATOR_WEBHOOK
  if (!url) return { ok: false, error: 'MAKE_KONFIGURATOR_WEBHOOK fehlt in Vercel' }
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000)
    })
    if (!r.ok) return { ok: false, error: 'Make antwortet mit Fehler ' + r.status }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: 'Make nicht erreichbar (' + (e?.name || 'Fehler') + ')' }
  }
}

export async function OPTIONS(req) {
  return new Response(null, { status: 204, headers: cors(req) })
}

export async function POST(req) {
  const headers = cors(req)
  if (!ORIGINS.includes(req.headers.get('origin') || '')) return Response.json({ error: 'Nicht erlaubt' }, { status: 403, headers })

  let payload
  try { payload = await req.json() } catch { return Response.json({ error: 'Ungültige Anfrage' }, { status: 400, headers }) }
  if (!payload || typeof payload !== 'object') return Response.json({ error: 'Ungültige Anfrage' }, { status: 400, headers })

  const c = s => String(s || '').slice(0, 200)
  const sb = pushDb()

  // 1. speichern
  let id = null
  try {
    const { data, error } = await sb.from('konfigurator_anfragen')
      .insert({ name: c(payload.name), email: c(payload.email), telefon: c(payload.telefon), payload })
      .select('id').single()
    if (error) throw error
    id = data.id
  } catch (e) { console.error('anfrage speichern', e) }

  // 2. an Make weiterleiten
  const make = await sendToMake(payload)

  if (id) {
    try {
      await sb.from('konfigurator_anfragen').update(make.ok
        ? { make_status: 'gesendet', make_sent_at: new Date().toISOString(), make_error: null, payload: ohneBilder(payload) }
        : { make_status: 'fehler', make_error: make.error }
      ).eq('id', id)
    } catch (e) { console.error('anfrage status', e) }
  }

  // 3. Warnung bei Fehler
  if (!make.ok) {
    const kunde = [c(payload.name) || 'Unbekannt', c(payload.email), c(payload.telefon)].filter(Boolean).join(' · ')
    await addAlert({
      kind: 'make',
      title: '⚠️ Make: Anfrage nicht weitergeleitet',
      body: `${kunde} · ${make.error} · ${id ? 'Anfrage #' + id + ' ist gespeichert.' : 'Anfrage konnte NICHT gespeichert werden, bitte Kunden direkt melden.'}`,
      anfrage: id, email: c(payload.email)
    })
  }

  // Kunde bekommt nur dann einen Fehler, wenn die Anfrage weder gespeichert noch an Make gesendet wurde
  if (!id && !make.ok) return Response.json({ success: false }, { status: 502, headers })
  return Response.json({ success: true, id }, { headers })
}

export async function PUT(req) {
  const no = await requireUser(req); if (no) return no
  const id = Number(new URL(req.url).searchParams.get('id'))
  if (!id) return Response.json({ error: 'id fehlt' }, { status: 400 })
  const sb = pushDb()
  const { data: row, error } = await sb.from('konfigurator_anfragen').select('id, payload, make_status').eq('id', id).maybeSingle()
  if (error || !row) return Response.json({ error: 'Anfrage #' + id + ' nicht gefunden' }, { status: 404 })
  if (row.make_status === 'gesendet') return Response.json({ success: true, schon: true })
  const make = await sendToMake(row.payload)
  await sb.from('konfigurator_anfragen').update(make.ok
    ? { make_status: 'gesendet', make_sent_at: new Date().toISOString(), make_error: null, payload: ohneBilder(row.payload) }
    : { make_status: 'fehler', make_error: make.error }
  ).eq('id', id)
  if (!make.ok) return Response.json({ error: make.error }, { status: 502 })
  return Response.json({ success: true })
}
