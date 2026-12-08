import { createClient } from '@supabase/supabase-js'
import { requireUser } from '../../../lib/api-auth'

export const dynamic = 'force-dynamic'

// Varianten eines Angebots
// Kunde:  { offerId, sel: 1 | 2 }                          -> gewählte Variante speichern
// Admin:  { offerId, action: 'setV2', idx }                -> frühere Version wird wieder Variante 2
// Admin:  { offerId, action: 'checkout', slot: 1|2, image } -> eigenes Checkout-Bild (1:1) für Variante 1 oder 2
export async function POST(req) {
  try {
    const body = await req.json()
    const { offerId, action } = body
    if (!offerId) return Response.json({ error: 'Angebot fehlt' }, { status: 400 })
    if (action) { const denied = await requireUser(req); if (denied) return denied } // nur mit Login
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY))
    const { data: o } = await db.from('offers').select('*').eq('id', offerId).maybeSingle()
    const nv0 = o?.neon_variants
    if (!nv0?.versions?.length || nv0.v2 == null) return Response.json({ error: 'Keine Varianten' }, { status: 400 })
    const nv = { ...nv0, versions: nv0.versions.map(v => ({ ...v })) }
    let upd = {}

    if (!action) {
      const n = Number(body.sel)
      if (![1, 2].includes(n)) return Response.json({ error: 'Ungültige Auswahl' }, { status: 400 })
      upd = { variant_sel: n }
    } else if (action === 'setV2') {
      if (['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status)) return Response.json({ error: 'Angebot ist schon bestellt' }, { status: 400 })
      const idx = Number(body.idx)
      const v = nv.versions[idx]
      if (!v || idx === (nv.v1 ?? 0)) return Response.json({ error: 'Ungültige Version' }, { status: 400 })
      nv.versions[nv.v2] = { ...nv.versions[nv.v2], checkout: o.checkout_image || nv.versions[nv.v2].checkout || null } // aktuelles Checkout-Bild merken
      nv.v2 = idx
      nv.shop = 0 // Shopify-Bild beim nächsten „Angebot annehmen“ neu setzen
      upd = {
        neon_variants: nv, variant_sel: 2,
        preview_image: v.images?.[0] || null, preview_image_2: v.images?.[1] || null,
        checkout_image: v.checkout || null,
        ...(v.colors ? { colors: v.colors } : {}), ...(v.backplate ? { backplate: v.backplate } : {}), ...(v.usage ? { usage: v.usage } : {}),
      }
    } else if (action === 'checkout') {
      const slot = Number(body.slot)
      if (![1, 2].includes(slot)) return Response.json({ error: 'Ungültige Variante' }, { status: 400 })
      const image = body.image || null
      const idx = slot === 1 ? (nv.v1 ?? 0) : nv.v2
      nv.versions[idx] = { ...nv.versions[idx], checkout: image }
      if ((nv.shop ?? 2) === slot) nv.shop = 0 // Shopify-Bild beim nächsten „Angebot annehmen“ neu setzen
      upd = { neon_variants: nv, ...(slot === 2 ? { checkout_image: image } : {}) }
    } else return Response.json({ error: 'Unbekannte Aktion' }, { status: 400 })

    const { error } = await db.from('offers').update(upd).eq('id', o.id)
    if (error) throw new Error(error.message)
    return Response.json({ success: true })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }
}
