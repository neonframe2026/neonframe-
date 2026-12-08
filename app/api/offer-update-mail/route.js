import { createClient } from '@supabase/supabase-js'
import { requireUser } from '../../../lib/api-auth'
import { logEmail } from '../../../lib/email-log'
import { buildUpdateMail } from '../../../lib/update-mail'

export const dynamic = 'force-dynamic'
const SITE = 'https://angebote.neonframe.de'
const SUBJECT = 'Dein Angebot wurde aktualisiert 💡'

// Mail „Dein Angebot wurde aktualisiert“ nach „Angebot bearbeiten“
// POST { offerId, preview: true, override: {...} } -> nur HTML zurückgeben (Mail ansehen, mit den Werten aus dem Formular)
// POST { offerId }                                  -> Mail an den Kunden senden
export async function POST(req) {
  const denied = await requireUser(req); if (denied) return denied // nur mit Login
  try {
    const { offerId, preview, override } = await req.json()
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY))
    const { data: o0 } = await db.from('offers').select('*').eq('id', offerId).maybeSingle()
    if (!o0) return Response.json({ error: 'Angebot nicht gefunden' }, { status: 404 })
    const o = { ...o0, ...(preview && override ? override : {}) }
    const html = buildUpdateMail({
      first: (o.project || '').trim().split(' ')[0] || 'dort',
      link: `${SITE}/angebot/${o.custom_id || o.id}`,
      image: o.preview_image || o.preview_image_2 || null,
      size: o.width && o.height ? `${o.width} × ${o.height} cm` : '',
      colors: o.colors || '', usage: o.usage || '',
      price: parseFloat(o.final_price) || 0,
      hasVariants: !!(o.neon_variants?.versions?.length && o.neon_variants.v2 != null),
    })
    if (preview) return Response.json({ html, subject: SUBJECT, to: o.customer_email || '' })

    if (!o.customer_email) return Response.json({ error: 'Keine E-Mail-Adresse beim Angebot' }, { status: 400 })
    if (!process.env.RESEND_API_KEY) return Response.json({ error: 'RESEND_API_KEY fehlt' }, { status: 500 })
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'NeonFrame <angebote@neonframe.de>', to: [o.customer_email], subject: SUBJECT, html }),
    })
    if (!res.ok) return Response.json({ error: 'Mail konnte nicht gesendet werden (' + res.status + ')' }, { status: 500 })
    await logEmail(o.id, 'angebot_update', SUBJECT, html, o.customer_email)
    return Response.json({ success: true })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }
}
