import { createClient } from '@supabase/supabase-js'
import { removeOfferShopify, fulfillShopifyOrder } from '../../../lib/shopify-admin'
import { expireAll } from '../../../lib/discount'
import { syncTnc } from '../../../lib/tnc-status'
import { sendPush } from '../../../lib/push'
import { buildShippedEmail, buildTodayEmail, sendMail, SUBJECT_SHIPPED, SUBJECT_TODAY, trackingLink } from '../../../lib/shipping-emails'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const maxDuration = 60

// Wird stündlich von cron-job.org aufgerufen:
//   https://angebote.neonframe.de/api/track-shipments?key=DEIN_CRON_SECRET
// Fragt bei DHL den Status aller versendeten Schilder ab:
//   "in Zustellung" -> Mail "Heute kommt dein Schild"   |   "zugestellt" -> Status "Zugestellt"
//
// Test (schickt die Mail an die Kunden-E-Mail des Angebots, ohne Status zu ändern):
//   ...?key=DEIN_CRON_SECRET&test=ANGEBOTS-ID&mail=versand   oder   &mail=heute

const OUT_FOR_DELIVERY = /out for delivery|with delivery courier|with the courier|loaded onto the delivery vehicle|in (der )?zustellung|zustellung durch|zustellfahrzeug|wird heute zugestellt|voraussichtlich heute|bezorger|onderweg naar/i

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  if (!process.env.CRON_SECRET || searchParams.get('key') !== process.env.CRON_SECRET) {
    return Response.json({ error: 'Nicht erlaubt' }, { status: 401 })
  }
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,    (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY))

  // ---- Testversand ----
  const testId = searchParams.get('test')
  if (testId) {
    const { data: o } = await supabase.from('offers').select('*').eq('id', testId).maybeSingle()
    if (!o?.customer_email) return Response.json({ error: 'Angebot oder E-Mail nicht gefunden' }, { status: 404 })
    const today = searchParams.get('mail') === 'heute'
    await sendMail(o.customer_email, today ? SUBJECT_TODAY : SUBJECT_SHIPPED, today ? buildTodayEmail(o) : buildShippedEmail(o))
    return Response.json({ success: true, test: today ? 'heute' : 'versand', to: o.customer_email })
  }

  // ---- Abgelaufene Extra-Rabatte automatisch entfernen (Preis + Shopify-Entwurf) ----
  let expired = 0
  try { const before = await expireAll(supabase); expired = before.filter(x => x.extra_discount_expired_at).length } catch (e) { console.error('Extra-Rabatt:', e) }

  // ---- Shopify aufräumen: Angebots-Produkte von beendeten Angeboten entfernen ----
  const cleaned = []
  try {
    const today = new Date().toISOString().slice(0, 10)
    const { data: done } = await supabase.from('offers').select('id, status, valid_until, shopify_product_id, shopify_draft_id').not('shopify_product_id', 'is', null)
    for (const o of done || []) {
      const open = ['offer_sent', 'recontacted', 'discount_offered', 'discount_reminded'].includes(o.status)
      const expired = open && o.valid_until && o.valid_until < today
      if (o.status === 'unsubscribed' || expired || o.status === 'delivered') {
        await removeOfferShopify(o)
        await supabase.from('offers').update({ shopify_product_id: null, shopify_variant_id: null, ...(o.status === 'delivered' ? {} : { shopify_draft_id: null }) }).eq('id', o.id)
        cleaned.push(o.id)
      }
    }
  } catch (e) { cleaned.push('Fehler: ' + e.message) }

  // ---- TNC-Stand übernehmen: In Produktion, Versendet (Sendungsnummer), Zugestellt ----
  let tnc = []
  try { tnc = await syncTnc(supabase) } catch (e) { tnc = ['Fehler: ' + e.message] }

  // ---- Shopify: Sendungsnummer eintragen, sobald „Versendet“ (ohne Shopify-Mail, für PayPal-Verkäuferschutz) ----
  const shopify = []
  try {
    const { data: todo } = await supabase.from('offers').select('*').in('status', ['shipped', 'delivered'])
      .not('shopify_order_id', 'is', null).not('tracking_number', 'is', null).is('shopify_fulfilled_at', null).limit(8)
    for (const o of todo || []) {
      try {
        const r = await fulfillShopifyOrder({ orderId: o.shopify_order_id, trackingNumber: o.tracking_number, trackingCompany: o.tracking_company || 'DHL', trackingUrl: trackingLink(o) })
        await supabase.from('offers').update({ shopify_fulfilled_at: new Date().toISOString(), shopify_fulfill_error: null }).eq('id', o.id)
        shopify.push({ id: o.id, ok: r.skipped || 'eingetragen' })
      } catch (e) {
        // Push nur einmal pro neuem Fehler
        if (o.shopify_fulfill_error !== e.message) {
          await supabase.from('offers').update({ shopify_fulfill_error: e.message }).eq('id', o.id)
          await sendPush({ title: 'Shopify: Sendungsnummer fehlt', body: `#${o.custom_id || o.id.slice(0, 8)} ${o.project || ''}: ${e.message}`, tag: 'sf-' + o.id }).catch(() => {})
        }
        shopify.push({ id: o.id, error: e.message })
      }
    }
  } catch (e) { shopify.push('Fehler: ' + e.message) }
    // Schneller Lauf alle 10 Min. (&nur=tnc): nur TNC, kein DHL
  if (searchParams.get('nur') === 'tnc') return Response.json({ success: true, tnc, shopify })
  // Nur tagsüber prüfen (spart DHL-Abfragen)
  const hour = Number(new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hour12: false, timeZone: 'Europe/Berlin' }).format(new Date()))
  if (hour < 5 || hour > 21) return Response.json({ skipped: 'Nachtruhe', cleaned })

  if (!process.env.DHL_API_KEY) return Response.json({ error: 'DHL_API_KEY fehlt' }, { status: 500 })

  const { data: list } = await supabase.from('offers').select('*').in('status', ['in_production', 'shipped']).not('tracking_number', 'is', null)
  const results = []

  for (const o of list || []) {
    // Nur DHL-Sendungen (andere Paketdienste bekommen nur die Versand-Mail)
    if (o.tracking_company && !/dhl/i.test(o.tracking_company)) { results.push({ id: o.id, skipped: o.tracking_company }); continue }
    try {
      const r = await fetch(`https://api-eu.dhl.com/track/shipments?trackingNumber=${encodeURIComponent(o.tracking_number)}&language=de`, {
        headers: { 'DHL-API-Key': process.env.DHL_API_KEY, Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!r.ok) { results.push({ id: o.id, dhl: r.status }); continue }
      const s = (await r.json()).shipments?.[0]
      const code = s?.status?.statusCode || ''
      const text = [s?.status?.status, s?.status?.description, ...(s?.events || []).slice(0, 2).map(e => `${e.status || ''} ${e.description || ''}`)].join(' ')

      // Label erstellt, aber DHL hat das Paket noch nicht -> bleibt bei "Prüfung & Verpackung"
      const moving = code && code !== 'pre-transit' && code !== 'unknown'
      if (o.status === 'in_production' && !moving) {
        results.push({ id: o.id, status: 'Prüfung & Verpackung (wartet auf DHL)' })
        await new Promise(res => setTimeout(res, 5500))
        continue
      }
      // Erster echter DHL-Scan -> jetzt "Versendet"
      if (o.status === 'in_production') {
        const at = new Date().toISOString()
        await supabase.from('offers').update({ status: 'shipped', shipped_at: at }).eq('id', o.id)
        o.status = 'shipped'; o.shipped_at = at
      }

            // Versand-Mail erst, wenn DHL das Paket wirklich hat (abgeholt / unterwegs), nie doppelt, nur bei frischem Versand (max. 7 Tage)
      if (!o.shipped_email_sent_at && code && code !== 'pre-transit' && code !== 'unknown') {
        const fresh = Date.now() - new Date(o.shipped_at || 0).getTime() < 7 * 864e5
        if (fresh && code !== 'delivered' && o.customer_email) await sendMail(o.customer_email, SUBJECT_SHIPPED, buildShippedEmail(o), { offerId: o.id, type: 'versand' })
        await supabase.from('offers').update({ shipped_email_sent_at: new Date().toISOString() }).eq('id', o.id)
      }
      if (code === 'delivered') {
        await supabase.from('offers').update({ status: 'delivered', delivered_at: s.status.timestamp || new Date().toISOString() }).eq('id', o.id)
        results.push({ id: o.id, status: 'delivered' })
      } else if (!o.today_email_sent_at && OUT_FOR_DELIVERY.test(text)) {
        if (o.customer_email) await sendMail(o.customer_email, SUBJECT_TODAY, buildTodayEmail(o), { offerId: o.id, type: 'heute' })
        await supabase.from('offers').update({ today_email_sent_at: new Date().toISOString() }).eq('id', o.id)
        results.push({ id: o.id, status: 'in Zustellung – Mail gesendet' })
      } else {
        results.push({ id: o.id, status: code || 'unbekannt' })
      }
    } catch (e) {
      results.push({ id: o.id, error: e.message })
    }
    await new Promise(res => setTimeout(res, 5500)) // DHL erlaubt max. 1 Abfrage pro 5 Sek.
  }

    return Response.json({ checked: results.length, results, cleaned, expired, tnc, shopify })
}
