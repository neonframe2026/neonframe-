import { createClient } from '@supabase/supabase-js'
import { requireUser } from '../../../lib/api-auth'
import { shopifyOrderDetails } from '../../../lib/shopify-admin'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

// Kundendaten für die Zentrale (nur mit Login)
// GET /api/order-details?id=ANGEBOTS-ID
// -> { phone (aus der Anfrage), order (live aus Shopify: Adressen, Zahlung, Telefon) }
export async function GET(req) {
  const denied = await requireUser(req); if (denied) return denied
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return Response.json({ error: 'ID fehlt' }, { status: 400 })
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY))
  const { data: o } = await sb.from('offers').select('shopify_order_id, customer_email').eq('id', id).maybeSingle()
  if (!o) return Response.json({ error: 'Angebot nicht gefunden' }, { status: 404 })
  const out = { phone: null, order: null, error: null }
  // Telefonnummer aus der Kundenanfrage (Einkauf), neueste zuerst
  const mail = String(o.customer_email || '').trim()
  if (mail) {
    const { data: ek } = await sb.from('einkauf').select('phone').ilike('email', mail).not('phone', 'is', null).order('created_at', { ascending: false }).limit(1)
    out.phone = String(ek?.[0]?.phone || '').trim() || null
  }
  if (o.shopify_order_id) {
    try { out.order = await shopifyOrderDetails(o.shopify_order_id) } catch (e) { out.error = 'Shopify: ' + e.message }
  }
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } })
}
