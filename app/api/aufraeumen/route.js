import { pushDb } from '../../../lib/push'
import { requireUser } from '../../../lib/api-auth'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 60

// Speicher aufräumen: verwaiste Bilder in offer-images (von keiner Tabelle mehr benutzt)
// Liste kommt aus der SQL-Funktion verwaiste_bilder()
// GET  = Probe (nur anzeigen)   POST = wirklich löschen
const BUCKET = 'offer-images'
const mb = b => Math.round(b / 1024 / 1024 * 10) / 10

async function liste(sb) {
  const { data, error } = await sb.rpc('verwaiste_bilder')
  if (error) throw error
  return data || []
}

export async function GET(req) {
  const no = await requireUser(req); if (no) return no
  try {
    const l = await liste(pushDb())
    return Response.json({ bilder: l.length, mb: mb(l.reduce((s, x) => s + Number(x.bytes || 0), 0)), beispiele: l.slice(0, 5).map(x => x.name) })
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }) }
}

export async function POST(req) {
  const no = await requireUser(req); if (no) return no
  const sb = pushDb()
  try {
    const l = await liste(sb)
    let geloescht = 0, bytes = 0
    const fehler = []
    for (let i = 0; i < l.length; i += 100) {
      const pack = l.slice(i, i + 100)
      const { error } = await sb.storage.from(BUCKET).remove(pack.map(x => x.name))
      if (error) { fehler.push(error.message); continue }
      geloescht += pack.length
      bytes += pack.reduce((s, x) => s + Number(x.bytes || 0), 0)
    }
    return Response.json({ geloescht, mb: mb(bytes), fehler })
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }) }
}
