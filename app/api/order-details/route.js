import { createClient } from '@supabase/supabase-js'
import { requireUser } from '../../../lib/api-auth'
import { shopifyOrderDetails } from '../../../lib/shopify-admin'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

// Liefer-/Rechnungsadresse, Kontakt und Zahlung einer Bestellung live aus Shopify (nur mit Login)
// GET /api/order-details?id=ANGEBOTS-ID
export async function GET(req) {
  const denied = await requireUser(req); if (denied) return denied
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return Response.json({ error: 'ID fehlt' }, { status: 400 })
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY))
  const { data: o } = await sb.from('offers').select('shopify_order_id').eq('id', id).maybeSingle()
  if (!o?.shopify_order_id) return Response.json({ error: 'Keine Shopify-Bestellung verknüpft.' })
  try {
    return Response.json(await shopifyOrderDetails(o.shopify_order_id), { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    return Response.json({ error: 'Shopify: ' + e.message })
  }
}
