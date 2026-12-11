// Zugriff auf die Shopify Admin-API (Dev-Dashboard-App, Client-Credentials)
// Vercel: SHOPIFY_STORE, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET
const API_VERSION = '2026-07'
let cached = { token: null, until: 0 }

async function getToken() {
  if (cached.token && Date.now() < cached.until) return cached.token
  const { SHOPIFY_STORE, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET } = process.env
  if (!SHOPIFY_STORE || !SHOPIFY_CLIENT_ID || !SHOPIFY_CLIENT_SECRET) throw new Error('Shopify-Zugang fehlt in Vercel')
  const r = await fetch(`https://${SHOPIFY_STORE}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: SHOPIFY_CLIENT_ID, client_secret: SHOPIFY_CLIENT_SECRET }),
    cache: 'no-store',
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.access_token) throw new Error('Shopify-Login fehlgeschlagen: ' + (d.error_description || d.error || r.status))
  cached = { token: d.access_token, until: Date.now() + ((d.expires_in || 86400) - 300) * 1000 }
  return cached.token
}

async function gql(query, variables) {
  const r = await fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await getToken() },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  })
  const d = await r.json()
  if (d.errors) throw new Error('Shopify: ' + JSON.stringify(d.errors).slice(0, 200))
  return d.data
}

const COMPANY = { DHL: 'DHL eCommerce', DPD: 'DPD', GLS: 'GLS', UPS: 'UPS', Hermes: 'Hermes' }

// Bestellung in Shopify als "Ausgeführt" markieren – ohne Shopify-Mail an den Kunden
export async function fulfillShopifyOrder({ orderId, trackingNumber, trackingCompany, trackingUrl }) {
  const data = await gql(`query($id: ID!) { order(id: $id) { fulfillmentOrders(first: 10) { nodes { id status } } } }`,
    { id: `gid://shopify/Order/${orderId}` })
  const open = (data.order?.fulfillmentOrders?.nodes || []).filter(f => ['OPEN', 'IN_PROGRESS', 'SCHEDULED'].includes(f.status))
  if (!open.length) return { skipped: 'Bestellung ist in Shopify schon ausgeführt' }

  const res = await gql(`mutation($f: FulfillmentInput!) { fulfillmentCreate(fulfillment: $f) { fulfillment { id status } userErrors { message } } }`, {
    f: {
      notifyCustomer: false,
      lineItemsByFulfillmentOrder: open.map(f => ({ fulfillmentOrderId: f.id })),
      trackingInfo: { number: trackingNumber, company: COMPANY[trackingCompany] || trackingCompany || 'DHL eCommerce', ...(trackingUrl ? { url: trackingUrl } : {}) },
    },
  })
  const err = res.fulfillmentCreate?.userErrors?.[0]?.message
  if (err) throw new Error('Shopify: ' + err)
  return { success: true }
}

// ================= Angebote: verstecktes Produkt + Bestellentwurf =================
const PRODUCT_TITLE = 'Individuelles LED-Neon-Schild'
let shopCache = null
async function shopInfo() {
  if (shopCache) return shopCache
  const d = await gql(`{ shop { taxesIncluded currencyCode } }`)
  shopCache = { incl: !!d.shop?.taxesIncluded, cur: d.shop?.currencyCode || 'EUR' }
  return shopCache
}
const errOf = (r) => (r?.userErrors || []).map(e => e.message).join(', ')

// Produkt anlegen oder vorhandenes holen -> { productId, variantId }
async function ensureProduct(o, { imageUrl, refreshImage } = {}) {
  // Neues Bild -> altes Produkt löschen und mit neuem Bild neu anlegen (Entwurf wird danach umgestellt)
  if (o.shopify_product_id && refreshImage && imageUrl) {
    try { await gql(`mutation($i: ProductDeleteInput!) { productDelete(input: $i) { userErrors { message } } }`, { i: { id: o.shopify_product_id } }) } catch {}
    o = { ...o, shopify_product_id: null }
  }
  if (o.shopify_product_id) {
    const d = await gql(`query($id: ID!) { product(id: $id) { id status variants(first: 1) { nodes { id } } } }`, { id: o.shopify_product_id })
    const v = d.product?.variants?.nodes?.[0]?.id
    if (d.product && v) {
      if (d.product.status !== 'ACTIVE') await gql(`mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }`, { p: { id: d.product.id, status: 'ACTIVE' } })
      return { productId: d.product.id, variantId: v }
    }
  }
  const img = imageUrl || o._vimg || o.checkout_image || o.preview_image_2 || o.preview_image
  const media = img ? [{ originalSource: img, mediaContentType: 'IMAGE', alt: PRODUCT_TITLE }] : []
  const d = await gql(`mutation($p: ProductCreateInput!, $m: [CreateMediaInput!]) {
    productCreate(product: $p, media: $m) { product { id variants(first: 1) { nodes { id } } } userErrors { message } } }`, {
    p: { title: PRODUCT_TITLE, status: 'ACTIVE', vendor: 'NeonFrame', productType: 'Angebot', tags: ['angebot', `angebot-${o.offer_num || o.id}`] },
    m: media,
  })
  const e = errOf(d.productCreate)
  if (e) throw new Error('Shopify Produkt: ' + e)
  const product = d.productCreate.product
  return { productId: product.id, variantId: product.variants.nodes[0].id }
}

// Preis am Produkt setzen (Listenpreis, Rabatt kommt im Entwurf dazu)
async function setVariantPrice(productId, variantId, unit) {
  const d = await gql(`mutation($pid: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $pid, variants: $v) { userErrors { message } } }`, {
    pid: productId,
    v: [{ id: variantId, price: unit, taxable: true, inventoryPolicy: 'CONTINUE', inventoryItem: { tracked: false, requiresShipping: true } }],
  })
  const e = errOf(d.productVariantsBulkUpdate)
  if (e) throw new Error('Shopify Preis: ' + e)
}

// Produkt + Bestellentwurf für ein Angebot anlegen bzw. aktualisieren.
// o = Angebot mit width, height, base_price (netto, vor Rabatt), disc_type, disc_val, vat_pct, ... und evtl. shopify_*_id
// Gibt { shopify_product_id, shopify_variant_id, shopify_draft_id, checkout_url } zurück
// Gewählte Variante (1 oder 2) ins Angebot übernehmen: Farben, Rückwand, Verwendung + Checkout-Bild
// Checkout-Bild: eigenes Bild der Variante, sonst Bild 2 von TNC (Design), sonst Bild 1
export function withVariant(o) {
  const nv = o?.neon_variants
  if (!nv?.versions?.length || nv.v2 == null) return o
  const sel = o.variant_sel === 1 ? 1 : 2
  const v = nv.versions[sel === 1 ? (nv.v1 ?? 0) : nv.v2]
  if (!v) return o
  const date = v.at ? new Date(v.at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Berlin' }) : ''
  const img = sel === 2 ? (o.checkout_image || v.checkout || v.images?.[1] || v.images?.[0]) : (v.checkout || v.images?.[1] || v.images?.[0])
  return {
    ...o,
    colors: v.colors || o.colors, backplate: v.backplate || o.backplate, usage: v.usage || o.usage,
    _variant: `${sel} (${sel === 1 ? 'Erste' : 'Neueste'} Version vom ${date})`,
    _vimg: img || null,
  }
}

export async function syncOfferShopify(o, opts = {}) {
  o = withVariant(o)
  const { incl, cur } = await shopInfo()
  const vatPct = parseFloat(o.vat_pct) || 19
  const f = incl ? 1 + vatPct / 100 : 1
  const unit = ((parseFloat(o.base_price) || 0) * f).toFixed(2)
  const dType = o.disc_type || 'pct'
  const dVal = parseFloat(o.disc_val) || 0
  const ex = parseFloat(o.extra_disc_pct) || 0
  let appliedDiscount = null
  if (dType === 'pct' && (dVal > 0 || ex > 0)) {
    // 20 % + 10 % Extra = 1 - 0,8 × 0,9 = 28 % (Shopify erlaubt nur einen Rabatt pro Position)
    const total = Math.round((1 - (1 - dVal / 100) * (1 - ex / 100)) * 1000000) / 10000
    appliedDiscount = { valueType: 'PERCENTAGE', value: total, title: ex > 0 ? `${dVal}% + ${ex}% Extra-Rabatt` : `${dVal}% Rabatt` }
  } else if (dVal > 0 || ex > 0) {
    const listGross = (parseFloat(o.base_price) || 0) * f
    const after = Math.max(0, listGross - dVal * f) * (1 - ex / 100)
    appliedDiscount = { valueType: 'FIXED_AMOUNT', value: Number((listGross - after).toFixed(2)), title: ex > 0 ? `Rabatt + ${ex}% Extra-Rabatt` : 'Rabatt' }
  }

  const { productId, variantId } = await ensureProduct(o, opts)
  await setVariantPrice(productId, variantId, unit)

  const attrs = [
    { key: 'Angebot', value: String(o.offer_num || o.id) },
    { key: 'Variante', value: o._variant || '' },
    { key: 'Größe', value: o.width && o.height ? `${o.width} × ${o.height} cm` : '' },
    { key: 'Farbe(n)', value: o.colors || '' },
    { key: 'Rückwand', value: (o.backplate || '').toLowerCase() === 'ohne' ? 'Ohne' : [o.backplate, o.backplate_color].filter(Boolean).join(' / ') },
    { key: 'Verwendung', value: o.usage || '' },
    { key: 'Anzahl', value: (parseInt(o.qty) || 1) > 1 ? `${parseInt(o.qty)} Stück` : '' },
    { key: 'Lieferung', value: o.express ? 'Expresslieferung (ca. 7 bis 10 Werktage)' : '' },
  ].filter(a => a.value)
  // Expresslieferung: +30 % vom Endpreis als eigene Position
  const qty = Math.min(20, Math.max(1, parseInt(o.qty) || 1))
  const lineItems = [{ variantId, quantity: qty, customAttributes: attrs, ...(appliedDiscount ? { appliedDiscount } : {}) }]
  if (o.express) {
    const b = parseFloat(o.base_price) || 0
    const after = (dType === 'pct' ? b * (1 - dVal / 100) : Math.max(0, b - dVal)) * (1 - ex / 100)
    lineItems.push({ title: 'Expresslieferung (ca. 7 bis 10 Werktage)', quantity: qty, originalUnitPriceWithCurrency: { amount: (after * f * 0.30).toFixed(2), currencyCode: cur }, taxable: true, requiresShipping: false })
  }
  const input = {
    ...(o.customer_email ? { email: o.customer_email } : {}),
    note: `Angebot ${o.offer_num || o.id}${o.project ? ' – ' + o.project : ''}${qty > 1 ? ` · ${qty} STÜCK` : ''}${o.express ? ' · EXPRESS' : ''}`,
    tags: o.express ? ['angebot', 'express'] : ['angebot'],
    lineItems,
    shippingLine: { title: 'Kostenloser Versand', priceWithCurrency: { amount: '0.00', currencyCode: cur } },
  }

  // Vorhandenen Entwurf ändern statt neu anlegen
  let draft = null
  if (o.shopify_draft_id) {
    const q = await gql(`query($id: ID!) { draftOrder(id: $id) { id status } }`, { id: o.shopify_draft_id })
    const st = q.draftOrder?.status
    if (st === 'COMPLETED') throw new Error('Dieses Angebot wurde bereits bestellt')
    if (st) {
      const u = await gql(`mutation($id: ID!, $i: DraftOrderInput!) { draftOrderUpdate(id: $id, input: $i) { draftOrder { id invoiceUrl } userErrors { message } } }`, { id: q.draftOrder.id, i: input })
      const e = errOf(u.draftOrderUpdate)
      if (e) throw new Error('Shopify Entwurf: ' + e)
      draft = u.draftOrderUpdate.draftOrder
    }
  }
  if (!draft) {
    const c = await gql(`mutation($i: DraftOrderInput!) { draftOrderCreate(input: $i) { draftOrder { id invoiceUrl } userErrors { message } } }`, { i: input })
    const e = errOf(c.draftOrderCreate)
    if (e) throw new Error('Shopify Entwurf: ' + e)
    draft = c.draftOrderCreate.draftOrder
  }
  // Shopify berechnet den Entwurf nach einer Änderung kurz neu – erst weiter, wenn er bereit ist
  // (sonst zeigt der Checkout "This invoice is not available yet")
  for (let k = 0; k < 20; k++) {
    try {
      const q = await gql(`query($id: ID!) { draftOrder(id: $id) { ready } }`, { id: draft.id })
      if (q.draftOrder?.ready) break
    } catch {}
    await new Promise(r => setTimeout(r, 600))
  }
  return { shopify_product_id: productId, shopify_variant_id: variantId, shopify_draft_id: draft.id, checkout_url: draft.invoiceUrl }
}

// Aufräumen: Entwurf löschen (falls nicht bestellt) und Produkt löschen bzw. archivieren
export async function removeOfferShopify(o, { archiveOnly = false } = {}) {
  if (o.shopify_draft_id && !archiveOnly) {
    try {
      const q = await gql(`query($id: ID!) { draftOrder(id: $id) { status } }`, { id: o.shopify_draft_id })
      if (q.draftOrder && q.draftOrder.status !== 'COMPLETED') await gql(`mutation($i: DraftOrderDeleteInput!) { draftOrderDelete(input: $i) { userErrors { message } } }`, { i: { id: o.shopify_draft_id } })
    } catch {}
  }
  if (o.shopify_product_id) {
    try {
      if (archiveOnly) await gql(`mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }`, { p: { id: o.shopify_product_id, status: 'ARCHIVED' } })
      else await gql(`mutation($i: ProductDeleteInput!) { productDelete(input: $i) { userErrors { message } } }`, { i: { id: o.shopify_product_id } })
    } catch {}
  }
}


// Shopify-Bestellnummern (#1234) zu Bestell-IDs, z. B. { "6123456789": "#1234" }
export async function shopifyOrderNames(ids) {
  const d = await gql(`query($ids: [ID!]!) { nodes(ids: $ids) { ... on Order { legacyResourceId name } } }`, { ids: ids.map(i => `gid://shopify/Order/${i}`) })
  const m = {}
  for (const n of d.nodes || []) if (n?.legacyResourceId) m[String(n.legacyResourceId)] = n.name
  return m
}

// Bestelldatum + Lieferadresse (nur Name, PLZ, Ort) einer Shopify-Bestellung
export async function shopifyOrderInfo(orderId) {
  const d = await gql(`query($id: ID!) { order(id: $id) { createdAt shippingAddress { name address1 address2 zip city } } }`, { id: `gid://shopify/Order/${orderId}` })
  return d.order
}

// Alle Bestell-Infos für die Zentrale: Liefer- und Rechnungsadresse, Kontakt, Zahlung, Link
export async function shopifyOrderDetails(orderId) {
  const A = 'name company address1 address2 zip city country phone'
  const d = await gql(`query($id: ID!) { order(id: $id) { name email phone displayFinancialStatus paymentGatewayNames shippingAddress { ${A} } billingAddress { ${A} } } }`, { id: `gid://shopify/Order/${orderId}` })
  const o = d.order
  if (!o) throw new Error('Bestellung nicht gefunden')
  const store = String(process.env.SHOPIFY_STORE || '').replace('.myshopify.com', '')
  return {
    name: o.name, email: o.email || null,
    phone: o.shippingAddress?.phone || o.billingAddress?.phone || o.phone || null,
    status: o.displayFinancialStatus || null, gateways: o.paymentGatewayNames || [],
    shipping: o.shippingAddress || null, billing: o.billingAddress || null,
    url: store ? `https://admin.shopify.com/store/${store}/orders/${orderId}` : null,
  }
}

// Echte Bestelldaten (Datum + bezahlter Betrag), über die Bestell-ID oder den Bestellentwurf
export async function shopifyOrderFacts(orderIds = [], draftIds = []) {
  const byOrder = {}, byDraft = {}
  const O = 'legacyResourceId createdAt totalPriceSet { shopMoney { amount } }'
  const run = async (ids, frag, fn) => {
    for (let i = 0; i < ids.length; i += 50) {
      const d = await gql(`query($ids: [ID!]!) { nodes(ids: $ids) { ${frag} } }`, { ids: ids.slice(i, i + 50) })
      for (const n of d.nodes || []) if (n) fn(n)
    }
  }
  await run(orderIds.map(x => `gid://shopify/Order/${x}`), `... on Order { ${O} }`, n => { if (n.legacyResourceId) byOrder[String(n.legacyResourceId)] = { date: n.createdAt, total: parseFloat(n.totalPriceSet?.shopMoney?.amount) || null } })
  await run(draftIds.map(x => String(x).startsWith('gid://') ? String(x) : `gid://shopify/DraftOrder/${x}`), `... on DraftOrder { id order { ${O} } }`, n => { if (n.order) byDraft[n.id] = { id: String(n.order.legacyResourceId), date: n.order.createdAt, total: parseFloat(n.order.totalPriceSet?.shopMoney?.amount) || null } })
  return { byOrder, byDraft }
}

// Bezahlte Gesamtbeträge (brutto) von Shopify-Bestellungen, z. B. { "6123456789": 365.42 }
export async function shopifyOrderTotals(ids) {
  const m = {}
  for (let i = 0; i < ids.length; i += 50) {
    const d = await gql(`query($ids: [ID!]!) { nodes(ids: $ids) { ... on Order { legacyResourceId totalPriceSet { shopMoney { amount } } } } }`, { ids: ids.slice(i, i + 50).map(x => `gid://shopify/Order/${x}`) })
    for (const n of d.nodes || []) if (n?.legacyResourceId) m[String(n.legacyResourceId)] = parseFloat(n.totalPriceSet?.shopMoney?.amount) || null
  }
  return m
}
