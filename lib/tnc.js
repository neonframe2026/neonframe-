import { createClient } from '@supabase/supabase-js'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'

// Verbindung zum TNC-Reseller-Portal (mit Erlaubnis von Kenzo)
// Der Login (Session-Cookie) liegt geschützt in Supabase (Tabelle tnc_auth, nur der Server kommt dran)
const PORTAL = 'https://reseller.theneoncompany.shop'
export const sb = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

// Cookie-Text "a=1; b=2" <-> Objekt
const parse = (s) => Object.fromEntries(String(s || '').split(/;\s*/).map(p => p.trim()).filter(p => p.includes('=')).map(p => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))
const join = (o) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join('; ')

// Eingabe aus den Einstellungen: entweder nur der Wert oder "name=wert; ..."
export function normalizeCookie(input) {
  const t = String(input || '').trim().replace(/^cookie:\s*/i, '')
  if (!t) return ''
  if (t.includes('=') && /next-auth/.test(t)) return t
  return `__Secure-next-auth.session-token=${t}`
}

async function load() {
  const { data } = await sb().from('tnc_auth').select('*').eq('id', 1).maybeSingle()
  return data || null
}
async function save(fields) {
  await sb().from('tnc_auth').upsert({ id: 1, ...fields, updated_at: new Date().toISOString() })
}

// Neue Cookies aus der Antwort übernehmen (so bleibt der Login frisch)
function merge(cookie, res) {
  let list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
  if (!list.length) { const h = res.headers.get('set-cookie'); if (h) list = h.split(/,(?=\s*[^;,=\s]+=)/) }
  if (!list.length) return cookie
  const o = parse(cookie)
  for (const c of list) {
    const first = c.split(';')[0].trim(); const i = first.indexOf('=')
    if (i > 0) { const k = first.slice(0, i), v = first.slice(i + 1); if (v) o[k] = v; else delete o[k] }
  }
  return join(o)
}

async function call(path, opts = {}, cookieOverride) {
  const row = cookieOverride ? { cookie: cookieOverride } : await load()
  if (!row?.cookie) throw new Error('TNC-Login fehlt. Bitte in den Einstellungen unter „TNC-Verbindung“ hinterlegen.')
  const res = await fetch(PORTAL + path, {
    ...opts, cache: 'no-store', redirect: 'manual',
    headers: { Accept: 'application/json', Origin: PORTAL, Referer: PORTAL + '/', ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}), Cookie: row.cookie },
  })
  const cookie = merge(row.cookie, res)
  if (!cookieOverride && cookie !== row.cookie) await save({ cookie })
  return { res, cookie }
}

// Login prüfen und verlängern
export async function refresh(cookieOverride) {
  try {
    const { res, cookie } = await call('/api/auth/session', {}, cookieOverride)
    const j = await res.json().catch(() => ({}))
    const ok = res.ok && !!j?.user
    await save({ ...(cookieOverride && ok ? { cookie } : {}), ...(cookieOverride && !ok ? {} : { ok }), checked_at: new Date().toISOString() })
    return { ok, expires: j?.expires || null, name: j?.user?.name || j?.user?.email || '' }
  } catch (e) {
    if (!cookieOverride) await save({ ok: false, checked_at: new Date().toISOString() }).catch(() => {})
    return { ok: false, error: e.message }
  }
}

export async function status() {
  const r = await load()
  return { connected: !!r?.cookie && r?.ok !== false, ok: r?.ok ?? null, checked_at: r?.checked_at || null, has: !!r?.cookie }
}

// ---------- Automatischer Neu-Login (Code per Mail an info@neonframe.de) ----------
// Ablauf wie im Browser: CSRF holen -> Code anfordern -> Code aus dem Postfach lesen -> Code abschicken
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
async function waitForCode(since, maxMs = 42000) {
  if (!process.env.IMAP_USER || !process.env.IMAP_PASSWORD) throw new Error('IMAP_USER / IMAP_PASSWORD fehlen in Vercel')
  const end = Date.now() + maxMs
  while (Date.now() < end) {
    await sleep(6000)
    const client = new ImapFlow({ host: 'imap.ionos.de', port: 993, secure: true, auth: { user: process.env.IMAP_USER, pass: process.env.IMAP_PASSWORD }, logger: false })
    try {
      await client.connect()
      const lock = await client.getMailboxLock('INBOX')
      try {
        const uids = await client.search({ from: 'theneoncompany', since: new Date(since.getTime() - 864e5) }, { uid: true })
        for (const uid of (uids || []).sort((a, b) => b - a).slice(0, 5)) {
          const m = await client.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true })
          if (!m || new Date(m.internalDate) < since) continue
          const mail = await simpleParser(m.source)
          const code = (String(mail.text || mail.html || '').replace(/(\d)\s(?=\d)/g, '$1').match(/\b(\d{6})\b/) || [])[1]
          if (code) { await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }).catch(() => {}); return code }
        }
      } finally { lock.release() }
    } finally { await client.logout().catch(() => {}) }
  }
  throw new Error('Kein TNC-Code im Postfach angekommen')
}

export async function autoLogin() {
  const email = process.env.TNC_EMAIL || process.env.IMAP_USER || 'info@neonframe.de'
  let jar = ''
  const req = async (path, opts = {}) => {
    const res = await fetch(PORTAL + path, { ...opts, cache: 'no-store', redirect: 'manual', headers: { Accept: 'application/json', Origin: PORTAL, Referer: PORTAL + '/auth/signin', ...(opts.headers || {}), ...(jar ? { Cookie: jar } : {}) } })
    jar = merge(jar, res)
    return res
  }
  const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() })
  const csrfToken = (await (await req('/api/auth/csrf')).json().catch(() => ({})))?.csrfToken
  if (!csrfToken) throw new Error('TNC: Anmeldung nicht erreichbar')
  const since = new Date(Date.now() - 30000)
  const r1 = await req('/api/auth/signin/email', form({ email, redirect: 'false', csrfToken, callbackUrl: PORTAL + '/auth/signin', json: 'true' }))
  if (r1.status >= 400) throw new Error('TNC: Code konnte nicht angefordert werden (' + r1.status + ')')
  const code = await waitForCode(since)
  await req('/api/auth/callback/credentials', form({ email, code, redirect: 'false', csrfToken, callbackUrl: `${PORTAL}/auth/verify?email=${encodeURIComponent(email)}`, json: 'true' }))
  if (!/next-auth\.session-token/.test(jar)) throw new Error('TNC hat den Code nicht angenommen')
  const r = await refresh(jar)
  if (!r.ok) throw new Error(r.error || 'TNC-Login nach dem Code ungültig')
  return { ok: true, auto: true, expires: r.expires }
}

// Login prüfen, und wenn abgelaufen: selbst neu anmelden
export async function ensureLogin() {
  const r = await refresh()
  if (r.ok) return r
  return await autoLogin()
}

// Anfrage im Portal anlegen -> TNC-Nummer zurück (bei abgelaufenem Login: 1x selbst neu anmelden und nochmal)
export async function createQuotation(body) {
  try { return await createQuotationOnce(body) }
  catch (e) {
    if (!/Login abgelaufen/.test(e.message)) {
      // nur bei kurzem Aussetzer (Netz/Server von TNC) noch 2x versuchen, nie bei einer echten Ablehnung
      const flaky = (x) => /fetch failed|ECONN|ETIMEDOUT|socket|\(5\d\d\)|Standort/i.test(x.message)
      if (!flaky(e)) throw e
      let last = e
      for (const ms of [3000, 8000]) { await sleep(ms); try { return await createQuotationOnce(body) } catch (e2) { last = e2; if (!flaky(e2)) throw e2 } }
      throw last
    }
    await autoLogin()
    return await createQuotationOnce(body)
  }
}
async function createQuotationOnce(body) {
  const loc = await call('/api/protected/business/locations')
  const lj = await loc.res.json().catch(() => ({}))
  if (!loc.res.ok) throw new Error(loc.res.status === 401 || loc.res.status === 403 ? 'TNC-Login abgelaufen. Bitte in den Einstellungen neu hinterlegen.' : `TNC-Standort konnte nicht geladen werden (${loc.res.status})`)
  const legacy = lj?.legacy || lj?.data?.legacy || {}
  const businessLocation = { id: 'legacy', name: legacy.name || '', street: legacy.street || '', housenr: legacy.housenr || '', postalCode: legacy.postalCode || '', city: legacy.city || '', country: legacy.country || '', phone: legacy.phone || '', email: legacy.email || '' }
  const { res } = await call('/api/protected/resellers/newQuotation', { method: 'POST', body: JSON.stringify({ quickRequest: false, notifyEmails: [], businessLocationId: 'legacy', businessLocation, ...body }) })
  const j = await res.json().catch(() => ({}))
  if (res.status === 401 || res.status === 403) { await save({ ok: false }); throw new Error('TNC-Login abgelaufen. Bitte in den Einstellungen neu hinterlegen.') }
  if (!res.ok || !j?.id) throw new Error(j?.message || j?.error || `TNC hat die Anfrage abgelehnt (${res.status})`)
  return String(j.id)
}
