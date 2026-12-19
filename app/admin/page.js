'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import '../../lib/auth-fetch'
// Admin und Zentrale sind immer dunkel (Hell/Dunkel-Schalter entfernt)
if (typeof window !== 'undefined') { try { localStorage.setItem('nf_theme', 'dark'); localStorage.setItem('nf_admin_theme', 'dark') } catch {} }
import ZentraleFrame from './zentrale-frame'
import TncUpdatePage2 from './tnc-update-page'
import AdminLogin from './login-screen'
import SettingsPage from './settings-page'
import StatsPage from './stats-page'
import DavidPage from './david-page'
import ContentPage from './content-page'
import AdsPage from './ads-page'
import { authSignOut, authClient } from '../../lib/admin-auth'

const STATUS_OPTIONS = [
  { value: 'offer_sent',      label: 'Angebot erhalten',    color: '#22d3ee', bg: '#ecfeff', border: '#a5f3fc' },
  { value: 'recontacted',     label: 'Nochmals kontaktiert', color: '#22d3ee', bg: '#ecfeff', border: '#a5f3fc' },
  { value: 'discount_offered', label: 'Rabatt angeboten',    color: '#22d3ee', bg: '#ecfeff', border: '#a5f3fc' },
  { value: 'discount_reminded', label: 'Rabatt erinnert',    color: '#22d3ee', bg: '#ecfeff', border: '#a5f3fc' },
  { value: 'confirmed',       label: 'Bestellt',             color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
  { value: 'in_production',   label: 'In Produktion',        color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
  { value: 'shipped',         label: 'Versendet',            color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
  { value: 'delivered',       label: 'Zugestellt',           color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
  { value: 'unsubscribed',    label: 'Abgemeldet',           color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
]

function calcPrices(basePrice, discType, discVal, vatPct, extraPct) {
  const base = parseFloat(basePrice) || 0
  const dv = parseFloat(discVal) || 0
  const vat = parseFloat(vatPct) || 19
  const ex = parseFloat(extraPct) || 0
  const net1 = discType === 'pct' ? base * (1 - dv / 100) : Math.max(0, base - dv)
  const extraAmt = net1 * ex / 100
  const net = net1 - extraAmt
  const vatAmt = net * (vat / 100)
  const total = net + vatAmt
  const rrp = base * (1 + vat / 100)
  const discAmt = discType === 'pct' ? base * (dv / 100) : dv
  return { net, vatAmt, total, rrp, discAmt, extraAmt }
}

// Endpreis (brutto) -> Listenpreis (netto) zurückrechnen
function baseFromEnd(endPrice, discType, discVal, vatPct) {
  const end = parseFloat(String(endPrice).replace(',', '.')) || 0
  const dv = parseFloat(discVal) || 0
  const vat = parseFloat(vatPct) || 19
  if (end <= 0) return ''
  const net = end / (1 + vat / 100)
  if (discType === 'pct') return dv >= 100 ? '' : String(net / (1 - dv / 100))
  return String(net + dv)
}

function colorDot(s = '') {
  const c = s.toLowerCase()
  if (c.includes('lake blue')) return '#2ee6d6'
  if (c.includes('ice blue')) return '#38bdf8'
  if (c.includes('blue') || c.includes('blau')) return '#2f3dff'
  if (c.includes('warm white') || c.includes('warm')) return '#fef3c7'
  if (c.includes('white') || c.includes('weiß')) return '#e5e5e5'
  if (c.includes('peachy pink')) return '#fb7185'
  if (c.includes('soft pink')) return '#f9a8d4'
  if (c.includes('pink')) return '#ec4899'
  if (c.includes('red') || c.includes('rot')) return '#ef4444'
  if (c.includes('light green')) return '#84cc16'
  if (c.includes('green') || c.includes('grün')) return '#22c55e'
  if (c.includes('purple') || c.includes('lila')) return '#a855f7'
  if (c.includes('yellow') || c.includes('gelb')) return '#eab308'
  if (c.includes('soft orange')) return '#fdba74'
  if (c.includes('orange')) return '#f97316'
  return '#9ca3af'
}

// Verkleinert & komprimiert ein hochgeladenes Bild im Browser, BEVOR es irgendwo
// hochgeladen oder in eine Anfrage gepackt wird. Ohne das können z.B. KI-generierte
// Bilder (ElevenLabs, Canva AI, etc.) mehrere MB groß sein und die Server-Anfrage
// sprengen ("Request Entity Too Large" -> Vorschau-Fehler).
function compressImage(file, maxDim = 2560, quality = 0.92) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (ev) => {
      const img = new Image()
      img.onload = () => {
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          if (width > height) { height = Math.round(height * (maxDim / width)); width = maxDim }
          else { width = Math.round(width * (maxDim / height)); height = maxDim }
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'))
      img.src = ev.target.result
    }
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })
}

function ThemeVars() {
  return (
    <style>{`
      .nf-admin { --bg:#ffffff; --bg-alt:#f9fafb; --panel:#ffffff; --border:#e5e7eb; --text:#111111; --text-muted:#6b7280; --text-faint:#9ca3af; --input-bg:#f9fafb; --email-bg:#f0fbff; --email-border:#60c8f044; }
      @media (max-width: 760px) {
        .nf-admin .nf-top { padding: 0 10px !important; height: 56px !important; gap: 6px; }
        .nf-admin .nf-top > div { gap: 4px !important; }
        .nf-admin .nf-top > div:first-child { gap: 12px !important; }
        .nf-admin .nf-acts { flex-direction: column; align-items: flex-start; }
        .nf-admin .nf-top img { height: 30px !important; }
        .nf-admin .nf-top button:not(.nf-hb):not(.nf-hu) { padding: 7px 10px !important; }
        .nf-admin .nf-logout { display: none !important; }
        .nf-admin .nf-g3 { grid-template-columns: minmax(0,1fr) !important; }
        .nf-admin .nf-cmain { padding: 18px 12px 40px !important; }
        .nf-admin .nf-cmain h1 { font-size: 24px !important; }
        .nf-admin .nf-mwrap .nf-mlist { width: 100% !important; border-right: 0 !important; }
        .nf-admin .nf-mwrap[data-open='1'] .nf-mlist { display: none !important; }
        .nf-admin .nf-mwrap[data-open='0'] .nf-mdet { display: none !important; }
        .nf-admin .nf-back { display: flex !important; }
        .nf-admin .nf-mpad { padding: 14px 12px 40px !important; }
        .nf-admin .nf-mpad .nf-mtitle { font-size: 24px !important; }
        .nf-admin .nf-mpad .nf-msub { font-size: 20px !important; }
        .nf-modal { padding: 0 !important; align-items: stretch !important; }
        .nf-modal > div { max-width: none !important; max-height: none !important; height: 100% !important; border-radius: 0 !important; }
        .nf-sizes { grid-template-columns: 1fr 1fr 1.3fr 22px !important; }
        .nf-sizes > .nf-sz-h { display: none !important; }
        .nf-sizes > .nf-sz-pay { grid-column: 1 / 4; margin-top: -2px; font-size: 13px !important; }
        .nf-sizes input { padding: 9px 8px !important; }
        .nf-sz-l { display: inline !important; color: var(--text-muted); font-weight: 500; }
        .nf-seg { flex-wrap: wrap; }
        .nf-seg > * { flex: 1 1 30% !important; padding: 8px 4px !important; }
        .nf-admin input, .nf-admin select, .nf-admin textarea { font-size: 16px !important; min-width: 0; }
      }
      .nf-back { display: none; }
      .nf-sz-l { display: none; }
      .nf-segb:hover { color: var(--text) !important; background: #1f2229 !important; }
      .nf-admin[data-theme='dark'], .nf-admin[data-theme='dark'] * { color-scheme:dark; scrollbar-color:#3a3d46 transparent; }
      .nf-admin[data-theme='dark'] { --bg:#0f1115; --bg-alt:#16181d; --panel:#1a1c22; --border:#2b2e36; --text:#f3f4f6; --text-muted:#9ca3af; --text-faint:#71757f; --input-bg:#20222a; --email-bg:#132732; --email-border:#3a7ca844; }
    `}</style>
  )
}

function ThemeToggle({ theme, onToggle }) {
  if (true) return null
  return (
    <button
      type="button"
      onClick={onToggle}
      title={theme === 'dark' ? 'Helles Design' : 'Dunkles Design'}
      style={{background:'transparent',border:'1px solid var(--border)',borderRadius:8,width:36,height:36,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',fontSize:16,lineHeight:1}}
    >
      {theme === 'dark' ? '🌙' : '☀️'}
    </button>
  )
}

async function extractPdfText(file) {
  const pdfjsLib = (await import('pdfjs-dist')).default || (await import('pdfjs-dist'))
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
  const buf = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise
  let txt = ''
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    txt += '\n' + content.items.map(x => x.str).join(' ')
  }
  return txt
}

function parsePdfFields(txt) {
  const get = (patterns) => { for (const p of patterns) { const m = txt.match(p); if (m) return (m[1] || m[0]).trim() } return '' }
  const num = get([/Angebotsnummer\s*:\s*(\d{8,})/i, /Angebotsnummer\s*:\s*[\d-]+\s+(\d{8,})/i])
  const project = get([/Project\s*:\s*(.+?)\s*Beschreibung/i, /Projekt\s*:\s*(.+?)\s*Beschreibung/i, /Project\s*:\s*(\S+)/i, /Projekt\s*:\s*(\S+)/i])
  let w = '', h = ''
  for (const p of [/Abmessungen\s*:\s*(\d+)\s*x\s*(\d+)/i, /(\d+)\s*x\s*(\d+)\s*CM/i]) {
    const m = txt.match(p); if (m) { w = m[1]; h = m[2]; break }
  }
  const colors = get([/Farbe\(n\)\s*:\s*(.+?)\s*Gesamt/i, /Farbe\(n\)\s*:\s*(\S+)/i])
  const backplateRaw = get([/Rückplatte\s*:\s*(.+?)\s*Verwendung/i, /Rückplatte\s*:\s*(\S+)/i])
  let backplate = ''
  const bp = backplateRaw.toLowerCase()
  if (bp.includes('ausschneiden') || bp.includes('ausgeschnitten')) backplate = 'Ausgeschnitten'
  else if (bp.includes('quadrat')) backplate = 'Quadratisch'
  else if (bp.includes('ohne')) backplate = 'Ohne'

  const usageRaw = get([/Verwendung\s*:\s*(\S+)/i])
  let usage = ''
  const uw = usageRaw.toLowerCase()
  if (uw.includes('innen')) usage = 'Innen'
  else if (uw.includes('außen') || uw.includes('aussen')) usage = 'Außen IP65'

  return { num, project, w, h, colors, backplate, usage }
}

const BACKPLATE_OPTIONS = ['Ausgeschnitten', 'Quadratisch', 'Ohne']
const BACKPLATE_COLOR_OPTIONS = ['Transparent', 'Schwarz', 'Weiß']
const USAGE_OPTIONS = ['Innen', 'Außen IP65']
const COLOR_OPTIONS = ['White', 'Warm White', 'Soft Orange', 'Orange', 'Red', 'Purple', 'Peachy Pink', 'Soft Pink', 'Pink', 'Light Green', 'Green', 'Yellow', 'Lake Blue', 'Ice Blue', 'Blue']

const PAYMENT_ICONS_HTML = `
<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;align-items:center">
  <div style="background:#003087;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb">
    <svg width="36" height="20" viewBox="0 0 48 32" xmlns="http://www.w3.org/2000/svg"><text x="4" y="22" font-size="16" font-weight="800" font-family="Arial,sans-serif" fill="#009cde">P</text><text x="14" y="22" font-size="16" font-weight="800" font-family="Arial,sans-serif" fill="#012169">ay</text><text x="28" y="22" font-size="16" font-weight="800" font-family="Arial,sans-serif" fill="#009cde">Pa</text></svg>
  </div>
  <div style="background:#ffb3c7;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb">
    <span style="font-weight:900;font-size:11px;color:#17120e;font-family:Arial,sans-serif;letter-spacing:-0.5px">klarna</span>
  </div>
  <div style="background:#1a1f71;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb">
    <span style="font-weight:900;font-size:16px;color:#fff;font-family:Arial,sans-serif;font-style:italic;letter-spacing:-1px">VISA</span>
  </div>
  <div style="background:#fff;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb">
    <svg width="36" height="22" viewBox="0 0 36 22"><circle cx="13" cy="11" r="10" fill="#eb001b"/><circle cx="23" cy="11" r="10" fill="#f79e1b"/><path d="M18 4a10 10 0 0 1 0 14A10 10 0 0 1 18 4z" fill="#ff5f00"/></svg>
  </div>
  <div style="background:#000;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #333">
    <svg width="38" height="16" viewBox="0 0 60 26" fill="white" xmlns="http://www.w3.org/2000/svg"><path d="M11.5 5.2c-.8 1-2.1 1.7-3.3 1.6-.2-1.3.5-2.6 1.2-3.4C10.2 2.5 11.6 1.8 12.7 1.8c.1 1.3-.4 2.5-1.2 3.4zM12.7 7c-1.8-.1-3.4 1-4.2 1s-2.2-1-3.6-1C2.9 7 1 8.5.3 10.7c-1.4 2.5.4 7.8 1.9 10.4.7 1.1 1.6 2.3 2.8 2.2 1.1 0 1.5-.7 2.9-.7s1.7.7 2.9.7c1.2 0 2-1.1 2.7-2.2.8-1.3 1.2-2.6 1.2-2.6s-2.3-.9-2.3-3.5c0-2.2 1.8-3.2 1.9-3.3-1-1.5-2.7-1.7-3.2-1.7h-.1z" fill="white"/><text x="18" y="19" font-size="13" font-weight="500" font-family="-apple-system,BlinkMacSystemFont,sans-serif" fill="white"> Pay</text></svg>
  </div>
  <div style="background:#fff;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb">
    <svg width="40" height="16" viewBox="0 0 60 22" xmlns="http://www.w3.org/2000/svg"><text x="0" y="16" font-size="12" font-family="Arial,sans-serif" font-weight="500"><tspan fill="#4285F4">G</tspan><tspan fill="#EA4335">o</tspan><tspan fill="#FBBC05">o</tspan><tspan fill="#4285F4">g</tspan><tspan fill="#34A853">l</tspan><tspan fill="#EA4335">e</tspan></text><text x="38" y="16" font-size="12" font-family="Arial,sans-serif" font-weight="500" fill="#5f6368"> Pay</text></svg>
  </div>
  <div style="background:#007bc1;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb">
    <span style="font-weight:900;font-size:8px;color:#fff;font-family:Arial,sans-serif;letter-spacing:0.2px;text-align:center;line-height:1.2">AMERICAN<br>EXPRESS</span>
  </div>
  <div style="background:#fff;border-radius:6px;width:52px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb">
    <svg width="36" height="22" viewBox="0 0 36 22"><circle cx="13" cy="11" r="10" fill="#009be0"/><circle cx="23" cy="11" r="10" fill="#ee0005"/><path d="M18 4a10 10 0 0 1 0 14A10 10 0 0 1 18 4z" fill="#7b2d8b"/></svg>
  </div>
</div>`


// Größen-Tabelle (Breite, Höhe, Empf. VK) – Kunde zahlt Empf. VK + 10 %
function SizeTable({ rows, onChange, lblStyle, inStyle, factor = 1.10 }) {
  const upd = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const num = (v) => { const t = String(v ?? '').trim(); return (t.includes(',') ? parseFloat(t.replace(/\./g, '').replace(',', '.')) : parseFloat(t)) || 0 }
  const eur = (n) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
  return (
    <div>
      <div className="nf-sizes" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.3fr 1fr 24px', gap: 8, alignItems: 'center' }}>
        <span style={{ ...lblStyle, marginBottom: 0 }}>Breite (cm)</span>
        <span style={{ ...lblStyle, marginBottom: 0 }}>Höhe (cm)</span>
        <span style={{ ...lblStyle, marginBottom: 0 }}>Empf. VK (TNC)</span>
        <span className="nf-sz-h" style={{ ...lblStyle, marginBottom: 0 }}>Kunde zahlt</span>
        <span />
        {rows.map((r, i) => (
          <SizeRow key={i} r={r} i={i} upd={upd} inStyle={inStyle} pay={num(r.vk) > 0 ? eur(num(r.vk) * factor) : '–'} onDel={() => onChange(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ w: '', h: '', vk: '' }])} />
        ))}
      </div>
      <button type="button" onClick={() => onChange([...rows, { w: '', h: '', vk: '' }])} style={{ marginTop: 10, background: 'transparent', border: '1px dashed #22d3ee', color: '#22d3ee', borderRadius: 8, padding: '8px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>+ Größe hinzufügen</button>
      <div style={{ fontSize: 11, opacity: 0.6, marginTop: 8 }}>Kleinste Größe = Mindestgröße (ⓘ auf der Angebotsseite). Kunde zahlt = Empf. VK + {Math.round((factor - 1) * 100)}% (inkl. MwSt.). Leer lassen = feste Größe.</div>
    </div>
  )
}
function SizeRow({ r, i, upd, inStyle, pay, onDel }) {
  return (
    <>
      <input style={inStyle} type="number" value={r.w} onChange={e => upd(i, 'w', e.target.value)} placeholder="70" />
      <input style={inStyle} type="number" value={r.h} onChange={e => upd(i, 'h', e.target.value)} placeholder="70" />
      <input style={inStyle} type="text" inputMode="decimal" value={r.vk} onChange={e => upd(i, 'vk', e.target.value)} placeholder="430,65" />
      <span className="nf-sz-pay" style={{ color: '#22c55e', fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap' }}><span className="nf-sz-l">Kunde zahlt: </span>{pay}</span>
      <span onClick={onDel} style={{ cursor: 'pointer', opacity: 0.5, textAlign: 'center' }}>✕</span>
    </>
  )
}
function cleanSizeRows(rows) {
  const n = (v) => { const s = String(v ?? '').trim(); if (!s) return 0; return s.includes(',') ? parseFloat(s.replace(/\./g, '').replace(',', '.')) : parseFloat(s) }
  const out = (rows || []).map(r => ({ w: n(r.w), h: n(r.h), vk: n(r.vk) })).filter(r => r.w > 0 && r.h > 0 && r.vk > 0)
  return out.length ? out : null
}


// Bild quadratisch (1:1) machen und hochladen – für das Shopify-Produktbild im Checkout
// Nichts wird abgeschnitten: das Bild wird mittig auf eine dunkle quadratische Fläche gesetzt
// Checkout-Bild (schon 1:1) hochladen; ist es schon eine URL, wird es direkt genommen
async function uploadCheckoutImage(src, offerId) {
  if (!src) return null
  if (!src.startsWith('data')) return src
  try {
    const blob = await (await fetch(src)).blob()
    const fd = new FormData(); fd.append('file', blob, `checkout-${Date.now()}.jpg`); fd.append('offerId', String(offerId || 'new'))
    const up = await fetch('/api/upload', { method: 'POST', body: fd })
    return (await up.json()).url || null
  } catch { return null }
}

async function makeSquareUpload(src, offerId) {
  if (!src) return null
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src })
    const iw = img.naturalWidth, ih = img.naturalHeight
    const out = Math.min(Math.max(iw, ih), 1200)
    const c = document.createElement('canvas'); c.width = out; c.height = out
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, out, out)
    const sc = out / Math.max(iw, ih), dw = iw * sc, dh = ih * sc
    ctx.drawImage(img, (out - dw) / 2, (out - dh) / 2, dw, dh)
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))
    if (!blob) return null
    const fd = new FormData(); fd.append('file', blob, `shopify-${Date.now()}.jpg`); fd.append('offerId', String(offerId || 'new'))
    const up = await fetch('/api/upload', { method: 'POST', body: fd })
    return (await up.json()).url || null
  } catch { return null }
}


// Quadrat aus einem Bild ausschneiden (Ziehen = verschieben, Regler oder Mausrad = Größe)
function CropModal({ src, onDone, onClose }) {
  const boxRef = useRef(null)
  const drag = useRef(null)
  const [nat, setNat] = useState(null)
  const [sq, setSq] = useState(null)
  useEffect(() => {
    const i = new Image()
    i.onload = () => { const w = i.naturalWidth, h = i.naturalHeight, s = Math.min(w, h); setNat({ w, h }); setSq({ x: (w - s) / 2, y: (h - s) / 2, s }) }
    i.src = src
  }, [src])
  const clamp = (q) => { const s = Math.max(50, Math.min(q.s, nat.w, nat.h)); return { s, x: Math.max(0, Math.min(q.x, nat.w - s)), y: Math.max(0, Math.min(q.y, nat.h - s)) } }
  const resize = (s) => setSq(q => clamp({ s, x: q.x + q.s / 2 - s / 2, y: q.y + q.s / 2 - s / 2 }))
  const down = (e) => { e.preventDefault(); drag.current = { px: e.clientX, py: e.clientY, x: sq.x, y: sq.y }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e) => {
    if (!drag.current || !boxRef.current) return
    const k = boxRef.current.clientWidth / nat.w, d = drag.current
    setSq(q => clamp({ ...q, x: d.x + (e.clientX - d.px) / k, y: d.y + (e.clientY - d.py) / k }))
  }
  async function apply() {
        const img = await new Promise((r, j) => { const im = new Image(); if (!String(src).startsWith('data')) im.crossOrigin = 'anonymous'; im.onload = () => r(im); im.onerror = j; im.src = src })
    const out = Math.min(1200, Math.round(sq.s))
    const c = document.createElement('canvas'); c.width = out; c.height = out
    c.getContext('2d').drawImage(img, sq.x, sq.y, sq.s, sq.s, 0, 0, out, out)
    onDone(c.toDataURL('image/jpeg', 0.9))
  }
  const btn = { padding: '8px 16px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#111', border: '1px solid #333', borderRadius: 14, padding: 16, width: 'min(720px, 100%)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: '#fff' }}>Checkout-Bild zuschneiden</div>
        <div style={{ fontSize: 12, color: '#9ca3af' }}>Quadrat mit der Maus verschieben. Größe mit dem Regler oder dem Mausrad ändern.</div>
        {nat && sq ? (
          <div ref={boxRef} onWheel={e => resize(sq.s * (e.deltaY > 0 ? 1.05 : 0.95))} style={{ position: 'relative', width: '100%', aspectRatio: `${nat.w} / ${nat.h}`, overflow: 'hidden', borderRadius: 8, userSelect: 'none', touchAction: 'none' }}>
            <img src={src} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
            <div onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null }} style={{ position: 'absolute', left: `${sq.x / nat.w * 100}%`, top: `${sq.y / nat.h * 100}%`, width: `${sq.s / nat.w * 100}%`, height: `${sq.s / nat.h * 100}%`, border: '2px solid #22d3ee', boxShadow: '0 0 0 9999px rgba(0,0,0,.55)', cursor: 'move' }} />
          </div>
        ) : <div style={{ color: '#9ca3af', fontSize: 13 }}>Bild wird geladen...</div>}
        {nat && sq && <input type="range" min={50} max={Math.min(nat.w, nat.h)} value={Math.round(sq.s)} onChange={e => resize(+e.target.value)} />}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ ...btn, background: 'transparent', border: '1px solid #444', color: '#ddd' }}>Abbrechen</button>
          <button onClick={apply} disabled={!sq} style={{ ...btn, background: '#22d3ee', border: 'none', color: '#04101f' }}>Übernehmen</button>
        </div>
      </div>
    </div>
  )
}
// Feld für das Checkout-Bild (1:1)
function CheckoutImageField({ src, onChange, inputId, dark, cropSrc, cropSrcs, noUpload, title }) {
  const [crop, setCrop] = useState(false)
  const [cropFrom, setCropFrom] = useState(null)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12, border: '1px dashed #22d3ee', borderRadius: 12, background: dark ? 'rgba(34,211,238,.05)' : 'var(--input-bg)' }}>
      <label htmlFor={inputId} style={{ width: 84, height: 84, borderRadius: 10, overflow: 'hidden', flexShrink: 0, cursor: 'pointer', background: '#0a0a0a', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)' }}>
        {src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 26 }}>🛒</span>}
      </label>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>{title || 'Checkout-Bild (1:1)'}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 3, lineHeight: 1.45 }}>{noUpload ? 'Wird im Shopify-Checkout angezeigt. Ohne Zuschnitt wird automatisch Bild 2 genommen.' : 'Wird im Shopify-Checkout angezeigt. Quadratisch hochladen. Ohne Bild wird automatisch Bild 2 genommen.'}</div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          {!noUpload && <label htmlFor={inputId} style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#22d3ee', border: '1px solid #22d3ee', borderRadius: 8, padding: '5px 10px' }}>{src ? 'Ändern' : 'Hochladen'}</label>}
          {src && <span onClick={() => onChange(null)} style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#ef4444', border: '1px solid #ef444466', borderRadius: 8, padding: '5px 10px' }}>Entfernen</span>}
                      {cropSrc && <span onClick={() => setCrop(true)} style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#22d3ee', border: '1px solid #22d3ee', borderRadius: 8, padding: '5px 10px' }}>✂ Aus Bild 1 zuschneiden</span>}
          {cropSrcs && cropSrcs.map((c, i) => c ? <span key={i} onClick={() => setCropFrom(c)} style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#22d3ee', border: '1px solid #22d3ee', borderRadius: 8, padding: '5px 10px' }}>✂ Aus Bild {i + 1}</span> : null)}
        </div>
      </div>
      {cropFrom && <CropModal src={cropFrom} onClose={() => setCropFrom(null)} onDone={d => { onChange(d); setCropFrom(null) }} />}
      {crop && <CropModal src={cropSrc} onClose={() => setCrop(false)} onDone={d => { onChange(d); setCrop(false) }} />}                  
      <input id={inputId} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (f) compressImage(f).then(onChange).catch(err => alert('Bild konnte nicht verarbeitet werden: ' + err.message))
      }} />
    </div>
  )
}

function EditModal({ offer, onClose, onSaved }) {
  const [form, setForm] = useState({
    offer_num: offer.offer_num || offer.custom_id || '',
    project: offer.project || '',
    width: offer.width || '',
    height: offer.height || '',
    colors: offer.colors || '',
    backplate: offer.backplate || 'Ausgeschnitten',
    backplate_color: offer.backplate_color || 'Transparent',
    usage: offer.usage || 'Innen',
    base_price: offer.base_price || '',
    disc_type: offer.disc_type || 'pct',
    disc_val: offer.disc_val || '20',
    extra_disc_pct: offer.extra_disc_pct || '',
    vat_pct: offer.vat_pct || '19',
    delivery: offer.delivery || '',
    checkout_url: offer.checkout_url || '',
    tracking_number: offer.tracking_number || '',
    tracking_company: offer.tracking_company || 'DHL',
    customer_note: offer.customer_note || '',
    valid_until: offer.valid_until ? offer.valid_until.slice(0, 10) : '',
    status: offer.status || 'offer_sent',
    customer_email: offer.customer_email || '',
    size_warning_enabled: offer.size_warning_enabled || false,
    size_options: Array.isArray(offer.size_options) && offer.size_options.length ? offer.size_options.map(r => ({ w: r.w, h: r.h, vk: String(r.vk).replace('.', ',') })) : [{ w: '', h: '', vk: '' }],
    size_warning_text: offer.size_warning_text || 'Für dieses Design benötigen wir leider eine Mindestgröße von 120 x 25 CM, da sonst Details und Lesbarkeit darunter leiden würden. Kleiner gewünscht? Kontaktiere uns - wir können dein Design eventuell vereinfachen.',
  })
  const [saving, setSaving] = useState(false)
  const [ask, setAsk] = useState(false) // Fenster „Änderungen speichern“
  const [notifyMail, setNotifyMail] = useState(false) // Kunde per Mail informieren (standardmäßig aus)
  const [checkoutImg, setCheckoutImg] = useState(offer.checkout_image || null)
  const [imgSrcs, setImgSrcs] = useState([
    offer.preview_image || null,
    offer.preview_image_2 || null,
    offer.preview_image_3 || null,
  ])

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))
  const prices = calcPrices(form.base_price, form.disc_type, form.disc_val, form.vat_pct, form.extra_disc_pct)

  async function handleImage(e, idx) {
    const file = e.target.files[0]; if (!file) return
    try {
      const compressed = await compressImage(file)
      setImgSrcs(prev => { const next = [...prev]; next[idx] = compressed; return next })
    } catch (err) {
      alert('Bild konnte nicht verarbeitet werden: ' + err.message)
    }
  }

  async function save() {
    setSaving(true)
    try {
      const uploadedImgs = [...imgSrcs]
      for (let i = 0; i < 3; i++) {
        if (imgSrcs[i] && imgSrcs[i].startsWith('data')) {
          const blob = await (await fetch(imgSrcs[i])).blob()
          const fd = new FormData()
          fd.append('file', blob, `offer-edit-${Date.now()}-${i}.jpg`)
          fd.append('offerId', offer.id)
          const up = await fetch('/api/upload', { method: 'POST', body: fd })
          const upData = await up.json()
          if (upData.url) uploadedImgs[i] = upData.url
        }
      }
      const payload = {
        offer_num: form.offer_num, project: form.project,
        width: form.width, height: form.height, colors: form.colors,
        backplate: form.backplate, backplate_color: form.backplate_color, usage: form.usage,
        base_price: parseFloat(form.base_price) || 0, disc_type: form.disc_type,
        disc_val: parseFloat(form.disc_val) || 0, vat_pct: parseFloat(form.vat_pct) || 19,
        extra_disc_pct: parseFloat(form.extra_disc_pct) || 0,
        net_price: prices.net, final_price: prices.total,
        delivery: form.delivery, checkout_url: form.checkout_url,
        customer_note: form.customer_note || null,
        valid_until: form.valid_until || null, status: form.status, unsubscribed: form.status === 'unsubscribed',
        customer_email: form.customer_email || null,
        size_warning_enabled: form.size_warning_enabled, size_warning_text: form.size_warning_text || null,
        size_options: cleanSizeRows(form.size_options),
        preview_image: uploadedImgs[0], preview_image_2: uploadedImgs[1], preview_image_3: uploadedImgs[2],
      }
      // Angebot mit Varianten: Änderungen gehören zur Variante 2 (neueste)
      const nv = offer.neon_variants
      if (nv?.versions?.length && nv.v2 != null) {
        const versions = nv.versions.map(v => ({ ...v }))
        versions[nv.v2] = { ...versions[nv.v2], images: [uploadedImgs[0], uploadedImgs[1]].filter(Boolean), colors: form.colors, backplate: form.backplate, usage: form.usage }
        payload.neon_variants = { ...nv, versions }
      }
      const res = await fetch(`/api/offers?id=${offer.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      // Shopify-Produkt + Entwurf an neue Maße/Preise anpassen (nur solange noch nicht bestellt)
      if (!['confirmed', 'in_production', 'shipped', 'delivered', 'unsubscribed'].includes(form.status)) {
        try {
          let squareUrl = null
          if (checkoutImg !== (offer.checkout_image || null)) {
            // Checkout-Bild neu, geändert oder entfernt
            squareUrl = checkoutImg ? await uploadCheckoutImage(checkoutImg, offer.id) : await makeSquareUpload(uploadedImgs[1] || uploadedImgs[0], offer.id)
            await fetch(`/api/offers?id=${offer.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ checkout_image: checkoutImg ? squareUrl : null }) })
          } else if (!checkoutImg && (!offer.shopify_product_id || (uploadedImgs[1] || null) !== (offer.preview_image_2 || null) || (uploadedImgs[0] || null) !== (offer.preview_image || null))) {
            squareUrl = await makeSquareUpload(uploadedImgs[1] || uploadedImgs[0], offer.id)
          }
          const sr = await fetch('/api/offer-shopify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: offer.id, imageUrl: squareUrl, refreshImage: !!squareUrl }) })
          const sd = await sr.json()
          if (sd.error) alert('Shopify: ' + sd.error)
        } catch {}
      }
      // Neue Sendungsnummer -> Versand-Mail + Status "Versendet"
      const tn = form.tracking_number.trim()
      if (tn && tn !== (offer.tracking_number || '')) {
        if (confirm(`Versand-Mail mit Sendungsnummer ${tn} an ${form.customer_email || offer.customer_email} senden?\n\nDer Status wird auf „Versendet“ gesetzt.`)) {
          const r = await fetch('/api/ship', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: offer.id, trackingNumber: tn, trackingCompany: form.tracking_company }) })
          const d = await r.json()
          alert(d.error ? 'Versand-Mail Fehler: ' + d.error : `✅ Versand-Mail gesendet – Status: Versendet${d.shopify ? '\n\nShopify: ' + d.shopify : ''}`)
        } else {
          await fetch(`/api/offers?id=${offer.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tracking_number: tn, tracking_company: form.tracking_company }) })
        }
      } else if (tn && form.tracking_company !== (offer.tracking_company || 'DHL')) {
        await fetch(`/api/offers?id=${offer.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tracking_company: form.tracking_company }) })
      }
      if (form.status === 'confirmed' && (offer.status !== 'confirmed' || NF_TEST_MODE)) {
        const r = await fetch('/api/order-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: offer.id, delayMinutes: NF_TEST_MODE ? 0 : 15, force: NF_TEST_MODE }) })
        const d = await r.json()
        if (d.error) alert('Produktions-Mail Fehler: ' + d.error)
        else alert(NF_TEST_MODE ? '✅ Produktions-Mail sofort gesendet (Testmodus)' : '✅ Produktions-Mail wird in 15 Minuten gesendet')
      }
      // Kunde per Mail informieren (nur wenn im Fenster angehakt)
      if (notifyMail) {
        const r = await fetch('/api/offer-update-mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: offer.id }) })
        const d = await r.json()
        alert(d.error ? 'Mail Fehler: ' + d.error : `✅ Mail „Dein Angebot wurde aktualisiert“ an ${form.customer_email} gesendet`)
      }
      onSaved()
    } catch (err) { alert('Fehler: ' + err.message) }
    setSaving(false)
  }

  // Mail ansehen: so wie sie mit den aktuellen Werten aus dem Formular rausgehen würde
  async function previewMail() {
    const w = window.open('', '_blank')
    try {
      const override = { project: form.project, width: form.width, height: form.height, colors: form.colors, usage: form.usage, final_price: prices.total, customer_email: form.customer_email, ...(imgSrcs[0] && !imgSrcs[0].startsWith('data') ? { preview_image: imgSrcs[0] } : {}) }
      const d = await (await fetch('/api/offer-update-mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: offer.id, preview: true, override }) })).json()
      if (d.error) throw new Error(d.error)
      w.document.open(); w.document.write(d.html); w.document.close(); w.document.title = d.subject
    } catch (e) { w && w.close(); alert('Vorschau Fehler: ' + e.message) }
  }

  const inp = { background: 'var(--input-bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', outline: 'none', width: '100%' }
  const sel = { ...inp, cursor: 'pointer' }
  const lbl = { fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 5 }

  return (
    <div className="nf-modal" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ background: 'var(--panel)', color: 'var(--text)', borderRadius: 16, width: '100%', maxWidth: 620, maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Angebot bearbeiten</div>
            <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 2 }}>#{offer.custom_id || offer.id.slice(0,8)}{offer.project ? ` · ${offer.project}` : ''}</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: 'var(--text-faint)', lineHeight: 1, padding: 4 }}>×</button>
        </div>

        <div style={{ overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <div style={{ marginBottom: 14 }}><CheckoutImageField src={checkoutImg} onChange={setCheckoutImg} inputId="edit-checkout-img" cropSrcs={[imgSrcs[0], imgSrcs[1]]} /></div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>Vorschaubilder</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              {[0,1,2].map(idx => (
                <div key={idx} style={{ position: 'relative' }}>
                  <label htmlFor={`edit-img-${idx}`} style={{ border: '1px dashed var(--border)', borderRadius: 10, padding: 8, textAlign: 'center', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, background: 'var(--input-bg)' }}>
                    <input id={`edit-img-${idx}`} type="file" accept="image/*" style={{ display: 'none' }} onClick={e => { e.target.value = '' }} onChange={e => handleImage(e, idx)} />
                    {imgSrcs[idx]
                      ? <img src={imgSrcs[idx]} style={{ width: '100%', height: 64, objectFit: 'cover', borderRadius: 6 }} alt="" />
                      : <><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg><span style={{ fontSize: 10, color: 'var(--text-faint)' }}>Bild {idx+1}</span></>
                    }
                  </label>
                  {imgSrcs[idx] && (
                    <button type="button" title={`Bild ${idx+1} entfernen`} onClick={e => { e.preventDefault(); e.stopPropagation(); setImgSrcs(prev => { const next = [...prev]; next[idx] = null; return next }) }}
                      style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: '50%', border: 'none', background: '#dc2626', color: '#fff', fontSize: 14, lineHeight: '22px', fontWeight: 700, cursor: 'pointer', padding: 0, boxShadow: '0 2px 6px rgba(0,0,0,.4)' }}>×</button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>Angebotsdaten</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><label style={lbl}>Angebotsnummer</label><input style={inp} value={form.offer_num} onChange={e => set('offer_num', e.target.value)} /></div>
                <div><label style={lbl}>Projekt / Kundenname</label><input style={inp} value={form.project} onChange={e => set('project', e.target.value)} /></div>
              </div>
              <div><label style={lbl}>Kunden-E-Mail</label><input style={{...inp, borderColor: 'var(--email-border)', background: 'var(--email-bg)'}} type="email" value={form.customer_email} onChange={e => set('customer_email', e.target.value)} placeholder="kunde@email.de" /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><label style={lbl}>Breite (cm)</label><input style={inp} type="number" value={form.width} onChange={e => set('width', e.target.value)} /></div>
                <div><label style={lbl}>Höhe (cm)</label><input style={inp} type="number" value={form.height} onChange={e => set('height', e.target.value)} /></div>
              </div>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: form.size_warning_enabled ? 8 : 0 }}>
                  <input type="checkbox" checked={form.size_warning_enabled} onChange={e => set('size_warning_enabled', e.target.checked)} />
                  <span style={lbl}>Mindestgröße-Hinweis anzeigen</span>
                </label>
                {form.size_warning_enabled && (
                  <textarea style={{ ...inp, minHeight: 90, resize: 'vertical', lineHeight: 1.5 }} value={form.size_warning_text} onChange={e => set('size_warning_text', e.target.value)} placeholder="Warntext für den Kunden..." />
                )}
              </div>
              <div>
                <label style={lbl}>Größen-Auswahl für den Kunden (optional)</label>
                <SizeTable rows={form.size_options} onChange={v => set('size_options', v)} lblStyle={lbl} inStyle={inp} factor={1 + ((offer.markup != null && offer.markup !== '' ? +offer.markup : 10) / 100)} />
              </div>
              <div><label style={lbl}>Farbe(n) – kommagetrennt</label><input style={inp} value={form.colors} onChange={e => set('colors', e.target.value)} /></div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>Konfiguration</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <div><label style={lbl}>Rückwandform</label>
                <select style={sel} value={form.backplate} onChange={e => set('backplate', e.target.value)}>
                  {BACKPLATE_OPTIONS.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div><label style={lbl}>Rückwandfarbe</label>
                <select style={sel} value={form.backplate_color} onChange={e => set('backplate_color', e.target.value)}>
                  {BACKPLATE_COLOR_OPTIONS.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div><label style={lbl}>Verwendungszweck</label>
                <select style={sel} value={form.usage} onChange={e => set('usage', e.target.value)}>
                  {USAGE_OPTIONS.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>Preiskalkulation</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div><label style={lbl}>Listenpreis (netto)</label><input style={inp} type="number" step="0.01" value={form.base_price} onChange={e => set('base_price', e.target.value)} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><label style={lbl}>Rabatt-Typ</label>
                  <select style={sel} value={form.disc_type} onChange={e => set('disc_type', e.target.value)}>
                    <option value="pct">Prozent (%)</option>
                    <option value="eur">Euro (€)</option>
                  </select>
                </div>
                <div><label style={lbl}>Rabatt ({form.disc_type === 'pct' ? '%' : '€'})</label><input style={inp} type="number" step="0.01" value={form.disc_val} onChange={e => set('disc_val', e.target.value)} /></div>
              </div>
              <div>
                <label style={lbl}>Extra-Rabatt (%) – wird zusätzlich auf den Preis nach Rabatt gegeben</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input style={{ ...inp, flex: 1 }} type="number" step="1" value={form.extra_disc_pct} onChange={e => set('extra_disc_pct', e.target.value)} placeholder="z. B. 10 (leer = kein Extra-Rabatt)" />
                  {[10, 15].map(v => <button key={v} type="button" onClick={() => set('extra_disc_pct', String(v))} style={{ ...inp, width: 'auto', cursor: 'pointer', fontWeight: 700 }}>+{v} %</button>)}
                </div>
                {prices.extraAmt > 0 && <div style={{ fontSize: 11, color: '#16a34a', marginTop: 5 }}>Extra-Rabatt: − € {(prices.extraAmt * (1 + (parseFloat(form.vat_pct) || 19) / 100)).toFixed(2)} (brutto)</div>}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><label style={lbl}>MwSt. (%)</label><input style={inp} type="number" value={form.vat_pct} onChange={e => set('vat_pct', e.target.value)} /></div>
                <div><label style={lbl}>Kalkuliert</label>
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '9px 12px', fontSize: 13, fontWeight: 700, color: '#16a34a' }}>
                    {prices.total > 0 ? `€ ${prices.total.toFixed(2)}` : '–'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 10 }}>Weitere Einstellungen</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><label style={lbl}>Lieferdatum</label><input style={inp} value={form.delivery} onChange={e => set('delivery', e.target.value)} placeholder="27. Mai – 3. Juni" /></div>
                <div><label style={lbl}>Gültig bis</label><input style={inp} type="date" value={form.valid_until} onChange={e => set('valid_until', e.target.value)} /></div>
              </div>
              <div><label style={lbl}>Status</label>
                <select style={sel} value={form.status} onChange={e => set('status', e.target.value)}>
                  {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div><label style={lbl}>Checkout-URL</label><input style={inp} value={form.checkout_url} onChange={e => set('checkout_url', e.target.value)} placeholder="https..." /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px', gap: 12 }}>
                <div><label style={lbl}>Sendungsnummer</label><input style={inp} value={form.tracking_number} onChange={e => set('tracking_number', e.target.value)} placeholder="z. B. JVGL06275671001431507884" /></div>
                <div><label style={lbl}>Paketdienst</label>
                  <select style={sel} value={form.tracking_company} onChange={e => set('tracking_company', e.target.value)}>
                    {['DHL', 'DPD', 'GLS', 'UPS', 'Hermes', 'Sonstige'].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: -6 }}>Neue Sendungsnummer speichern → Versand-Mail geht raus, Status „Versendet“.</div>
              <div><label style={lbl}>Notizen für den Kunden</label>
                <select style={{ ...inp, marginBottom: 8, cursor: 'pointer' }} value="" onChange={e => { const t = e.target.value; if (!t) return; set('customer_note', form.customer_note ? form.customer_note + '\n' + t : t) }}>
                  <option value="">Fertigen Text einfügen …</option>
                  <option value={'"TEXT" wird hochwertig per UV-Druck umgesetzt.'}>UV-Druck</option>
                  <option value="Das Neonschild muss mit einer Rückwand geliefert werden. Dies ist bei diesem Entwurf die einzig mögliche Ausführung und sorgt gleichzeitig für das schönste Ergebnis.">Rückwand notwendig</option>
                </select>
                <textarea style={{ ...inp, minHeight: 72, resize: 'vertical', lineHeight: 1.5 }} value={form.customer_note} onChange={e => set('customer_note', e.target.value)} placeholder="z.B. Bitte überprüfen Sie die Maße nochmals..." />
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border)', display: 'flex', gap: 10, flexShrink: 0 }}>
          <button onClick={onClose} style={{ flex: 1, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: 10, padding: 12, fontWeight: 500, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Abbrechen</button>
          <button onClick={() => { setNotifyMail(false); setAsk(true) }} disabled={saving} style={{ flex: 2, background: '#16a34a', color: '#fff', border: 'none', borderRadius: 10, padding: 12, fontWeight: 700, fontSize: 14, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'inherit', opacity: saving ? 0.6 : 1 }}>
            {saving ? 'Wird gespeichert...' : '✓ Änderungen speichern'}
          </button>
        </div>
        {ask && (
          <div onClick={() => !saving && setAsk(false)} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 16, padding: 22, width: '100%', maxWidth: 460, boxSizing: 'border-box', boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
              <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>Änderungen speichern</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>#{offer.custom_id || offer.id.slice(0, 8)}{form.project ? ` · ${form.project}` : ''}</div>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, border: '1px solid var(--border)', borderRadius: 12, padding: 14, margin: '16px 0', background: 'var(--bg-alt)', cursor: form.customer_email ? 'pointer' : 'not-allowed', opacity: form.customer_email ? 1 : .6 }}>
                <input type="checkbox" checked={notifyMail} disabled={!form.customer_email} onChange={e => setNotifyMail(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, accentColor: '#16a34a', flexShrink: 0 }} />
                <span>
                  <b style={{ fontSize: 14 }}>Kunde per Mail informieren</b>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    {form.customer_email ? <>„Dein Angebot wurde aktualisiert“ an {form.customer_email} · <u onClick={e => { e.preventDefault(); previewMail() }} style={{ cursor: 'pointer', color: '#0ea5e9' }}>Mail ansehen</u></> : 'Keine E-Mail-Adresse hinterlegt'}
                  </span>
                </span>
              </label>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setAsk(false)} disabled={saving} style={{ flex: 1, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: 10, padding: 12, fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Abbrechen</button>
                <button onClick={async () => { await save(); setAsk(false) }} disabled={saving} style={{ flex: 1, background: '#16a34a', color: '#fff', border: 'none', borderRadius: 10, padding: 12, fontWeight: 800, fontSize: 14, cursor: saving ? 'wait' : 'pointer', fontFamily: 'inherit', opacity: saving ? .6 : 1 }}>{saving ? 'Wird gespeichert...' : '✓ Speichern'}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ===================== STARTSEITE =====================
const NF_LOGO = 'https://cdn.shopify.com/s/files/1/0922/0911/9605/files/neonframe-logo-black-background_800x800.png?v=1778426735'
const NEON = '#60c8f0'
const SHOPIFY_DRAFTS = 'https://admin.shopify.com/store/atcbcn-sh/draft_orders'
const SHOPIFY_PRODUCT = 'https://admin.shopify.com/store/atcbcn-sh/products/15730680365429'

const daysSince = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000)

function HomeCSS() {
  return <style>{`
    .nf-b{transition:transform .15s,box-shadow .15s,filter .15s,border-color .15s}
    .nf-b:hover{transform:translateY(-2px);box-shadow:0 0 12px ${NEON}40;border-color:${NEON}!important;filter:brightness(1.04)}
        .nf-b:active{transform:scale(.95);box-shadow:none;filter:none;transition:transform .05s}
    @keyframes nfPulse{0%,100%{opacity:1}50%{opacity:.35}}
  `}</style>
}

function HomeBtn({ c }) {
  const s = {
    marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
    padding: '14px 16px', borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
    textDecoration: 'none', boxSizing: 'border-box',
    background: c.primary ? NEON : 'transparent', color: c.primary ? '#fff' : (c.dark ? '#fff' : 'var(--text)'),
    border: c.primary ? `1px solid ${NEON}` : `1px solid ${c.dark ? '#2b2e36' : 'var(--border)'}`,
  }
  if (c.links) return (
    <div style={{ marginTop: 'auto', display: 'flex', gap: 10 }}>
      {c.links.map(l => <a key={l.href} className="nf-b" href={l.href} target="_blank" rel="noopener" style={{ ...s, marginTop: 0, flex: 1 }}>{l.btn}</a>)}
    </div>
  )
  return c.href
    ? <a className="nf-b" href={c.href} target="_blank" rel="noopener" style={s}>{c.btn}</a>
    : <button className="nf-b" onClick={c.onClick} style={s}>{c.btn}</button>
}

// Kopfzeile rechts wie in der Zentrale: Aktualisieren, Glocke, Benutzer-Menü
function HeadUser({ setTab, onLogout }) {
  const [u, setU] = useState(null)
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  // Testmodus (nur in diesem Browser): alle Mails jederzeit manuell sendbar, Zeitsperren aus
  const [test] = useState(() => { try { return localStorage.getItem('nf_test_mode') === '1' } catch { return false } })
  const togTest = () => {
    if (!confirm(test ? 'Testmodus ausschalten?' : 'Testmodus einschalten? Dann sind alle Mails jederzeit manuell sendbar und die Zeitsperren aus.')) return
    try { localStorage.setItem('nf_test_mode', test ? '0' : '1') } catch {}
    window.location.reload()
  }
  useEffect(() => {
    authClient()?.auth.getUser().then(({ data }) => {
      const x = data?.user; if (!x) return
      const m = x.app_metadata || {}, um = x.user_metadata || {}
      setU({ email: x.email, name: String(um.name || m.name || '').trim(), admin: m.role === 'admin' })
    }).catch(() => {})
  }, [])
  useEffect(() => {
    if (!open) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h); document.addEventListener('touchstart', h)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('touchstart', h) }
  }, [open])
  const name = u?.name || 'Konto', ini = (name.split(' ').map(w => w[0]).join('').slice(0, 2) || '··').toUpperCase()
  const ico = (d) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
  const av = { width: 32, height: 32, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'linear-gradient(135deg,#3aa8ff,#7b5cff)', color: '#fff', fontSize: 12, fontWeight: 800, flex: 'none' }
  const mi = { display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', background: 'none', border: 0, color: '#e9eef7', padding: '10px 10px', borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }
  return (
    <div ref={ref} style={{ display: 'flex', gap: 8, alignItems: 'center', position: 'relative' }}>
      <style>{'.nf-hb{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;border:1px solid var(--border);background:none;color:var(--text);cursor:pointer;transition:border-color .15s}.nf-hb:hover,.nf-hu:hover,.nf-hu.on{border-color:#2f6bff}.nf-hu{display:flex;align-items:center;gap:9px;padding:4px 10px 4px 4px;border-radius:99px;border:1px solid var(--border);background:none;color:#e9eef7;cursor:pointer;font-family:inherit;transition:border-color .15s}.nf-hm button:hover{background:var(--bg-alt)!important}@media(min-width:900px){.nf-hb{width:41px;height:41px;border-radius:12px}.nf-hb svg{width:19px;height:19px}.nf-hu{padding:4px 12px 4px 4px;gap:10px}.nf-hu>span:first-child{width:35px!important;height:35px!important;font-size:12.5px!important}.nf-hu .t b{font-size:14px!important}.nf-hu .t small{font-size:11.5px!important}}@media(max-width:600px){.nf-hrole{display:block!important}.nf-hu .t,.nf-hu .c{display:none!important}.nf-hu{padding:4px!important}}'}</style>
      <button type="button" className="nf-hb" title="Aktualisieren" aria-label="Aktualisieren" onClick={() => window.location.reload()}>{ico(<><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>)}</button>
      <button type="button" className="nf-hb" title="Freigaben in der Zentrale" aria-label="Freigaben" onClick={() => setTab('zentrale')}>{ico(<><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>)}</button>
      <button type="button" className={'nf-hu' + (open ? ' on' : '')} onClick={() => setOpen(o => !o)}>
        <span style={av}>{ini}</span>
        <span className="t" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.15 }}><b style={{ fontSize: 13 }}>{name.split(' ')[0]}</b><small style={{ fontSize: 11, color: u?.admin ? '#f87171' : '#7fc4ff', fontWeight: 600 }}>{u ? (u.admin ? 'Administrator' : 'Mitarbeiter') : ''}</small></span>
        <span className="c" style={{ color: '#8b97ad', display: 'grid' }}>{ico(<path d="M6 9l6 6 6-6" />)}</span>
      </button>
      {open && (
        <div className="nf-hm" style={{ position: 'absolute', right: 0, top: 52, width: 260, background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 14, padding: 8, boxShadow: '0 18px 40px rgba(0,0,0,.45)', zIndex: 50 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px 12px', borderBottom: '1px solid var(--border)', marginBottom: 6 }}>
            <span style={av}>{ini}</span>
            <span style={{ minWidth: 0 }}><b style={{ display: 'block', fontSize: 14, color: '#e9eef7' }}>{name}</b><small style={{ display: 'block', fontSize: 12, color: '#8b97ad', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u?.email || ''}</small><small className="nf-hrole" style={{ display: 'none', fontSize: 12, fontWeight: 600, marginTop: 2, color: u?.admin ? '#f87171' : '#7fc4ff' }}>{u ? (u.admin ? 'Administrator' : 'Mitarbeiter') : ''}</small></span>
          </div>
          {u?.admin && <button type="button" style={{ ...mi, justifyContent: 'space-between' }} onClick={() => { setOpen(false); togTest() }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{ico(<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3" />)}Testmodus</span>
            <span style={{ width: 40, height: 22, borderRadius: 99, background: test ? '#f59e0b' : '#3a3d46', position: 'relative', flex: 'none', transition: 'background .2s' }}><span style={{ position: 'absolute', top: 3, left: test ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} /></span>
          </button>}
          <button type="button" style={mi} onClick={() => { setOpen(false); setTab('settings') }}>{ico(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>)}Einstellungen</button>
          <div style={{ height: 1, background: 'var(--border)', margin: '6px 0' }} />
          <button type="button" style={{ ...mi, color: '#f87171' }} onClick={() => { setOpen(false); onLogout() }}>{ico(<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></>)}Abmelden</button>
        </div>
      )}
    </div>
  )
}
function HomePage({ offers, setTab, setManageStatus, theme, toggleTheme, onLogout }) {
  // Name des eingeloggten Benutzers für die Begrüßung
  const [name, setName] = useState('')
  useEffect(() => {
    authClient()?.auth.getUser().then(({ data }) => {
      const u = data?.user; if (!u) return
      setName(String(u.user_metadata?.name || u.app_metadata?.name || '').trim().split(' ')[0])
    }).catch(() => {})
  }, [])
  // Letzte Zahlen aus dem Browser: sofort anzeigen, im Hintergrund aktualisieren
  const [memo] = useState(() => { try { return JSON.parse(localStorage.getItem('nf_home') || '{}') } catch { return {} } })
  const live = offers.length > 0
  const due = live ? offers.filter(mIsRed).length : (memo.due || 0)
  // Gleiche Zahl wie die Glocke in der Zentrale (Freigaben, Anfragen, Mails, Berichte, Warnungen)
  const [extra, setExtra] = useState(memo.extra || 0)
  const [fresh, setFresh] = useState(false)
  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data } = (await authClient()?.auth.getSession()) || {}
      const hd = { Authorization: 'Bearer ' + (data?.session?.access_token || '') }
      const get = (u) => fetch(u, { headers: hd }).then(r => r.ok ? r.json() : null).catch(() => null)
      const [tasks, ek, sh, jo, fu, st, al] = await Promise.all(['/api/agent-tasks', '/api/einkauf', '/api/sarah', '/api/jonas', '/api/followup', '/api/strategie', '/api/make-alert'].map(get))
      const len = (x) => Array.isArray(x) ? x.length : 0
      const t = Array.isArray(tasks) ? tasks.filter(x => x.type === 'offer' || x.type === 'update').length : 0
      const rep = st?.periods ? ['week', 'month', 'year'].filter(k => st.periods[k]?.report?.seen === false).length : 0
      if (alive) { setExtra(t + len(ek?.open) + len(sh?.open) + len(jo?.open) + len(fu?.wa) + rep + len(al)); setFresh(true) }
    })()
    return () => { alive = false }
  }, [])
  const open = due + extra
  const ord = live ? offers.filter(o => o.status === 'confirmed').length : (memo.ord || 0)
  const prod = live ? offers.filter(o => o.status === 'in_production').length : (memo.prod || 0)
  const ship = live ? offers.filter(o => o.status === 'shipped').length : (memo.ship || 0)
  const total = live ? offers.length : (memo.total || 0)
  useEffect(() => {
    if (!live) return
    try { localStorage.setItem('nf_home', JSON.stringify({ due, ord, prod, ship, total, extra: fresh ? extra : (memo.extra || 0) })) } catch {}
  }, [live, due, ord, prod, ship, total, extra, fresh])
  const h = new Date().getHours()
  const hi = h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend'
  const today = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
  const goManage = (st) => { setManageStatus(st || ''); setTab('manage') }

  const stat = (icon, label, n, c, st, short) => (
    <button className="nf-h nf-st" onClick={() => goManage(st)} title={`Alle Angebote mit Status „${label}“`} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text)', textAlign: 'left', width: '100%', minWidth: 0 }}>
      <span style={{ width: 44, height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 21, background: c + '22', border: `1px solid ${c}55`, flexShrink: 0 }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}><span className="nf-stl" style={{ display: 'block', color: 'var(--text-muted)', fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '.05em', lineHeight: 1.25 }}>{short ? <><span className="nf-lg">{label}</span><span className="nf-sm" style={{ display: 'none' }}>{short}</span></> : label}</span><b className="nf-stn" style={{ fontSize: 28 }}>{n}</b></span>
      <span style={{ color: c, fontSize: 22 }}>→</span>
    </button>
  )
  const row = (icon, title, sub, c, onClick) => (
    <button className="nf-h nf-row" onClick={onClick} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 18, padding: 26, display: 'flex', alignItems: 'center', gap: 18, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text)', textAlign: 'left', width: '100%' }}>
      <span style={{ width: 60, height: 60, borderRadius: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, background: c + '22', border: `1px solid ${c}55`, flexShrink: 0 }}>{icon}</span>
      <span style={{ flex: 1 }}><b className="nf-rowt" style={{ display: 'block', fontSize: 22 }}>{title}</b><span style={{ color: 'var(--text-muted)', fontSize: 14.5 }}>{sub}</span></span>
      <span style={{ color: c, fontSize: 24 }}>→</span>
    </button>
  )
  const btn = { display: 'block', width: '100%', border: 'none', borderRadius: 12, padding: 18, fontWeight: 800, fontSize: 17, cursor: 'pointer', fontFamily: 'inherit', color: '#fff' }

  const zentrale = (
    <div className="nf-zc" style={{ borderRadius: 24, padding: 38, background: 'linear-gradient(150deg,#050a17,#0f2a5c 60%,#1b1550)', border: '1px solid #1c3058', color: '#e8f1ff', display: 'flex', flexDirection: 'column', gap: 14, boxSizing: 'border-box', height: '100%' }}>
      <div className="nf-ze" style={{ fontSize: 56 }}>🏢</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <b className="nf-zt" style={{ fontSize: 38 }}>KI-Zentrale</b>
        {open > 0 && <span onClick={() => setTab('zentrale')} title="Offene Benachrichtigungen in der Zentrale" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7, background: '#f5c2421f', border: '1px solid #f5c24266', color: '#ffd666', fontWeight: 800, fontSize: 15, padding: '7px 14px', borderRadius: 99 }}><i style={{ width: 8, height: 8, borderRadius: '50%', background: '#f5c242', display: 'inline-block', animation: 'nfGold 1.4s infinite' }} />{open} offen</span>}
      </div>
      <div className="nf-zd" style={{ color: '#86a0c9', fontSize: 16.5 }}>Dein 3D-Büro mit allen Abteilungen und KI-Agenten.</div>
      <div className="nf-h2" style={{ margin: '12px 0' }}>
        {stat('🛒', 'Bestellt', ord, '#3aa8ff', 'confirmed')}
        {stat('🏭', 'In Produktion', prod, '#f59e0b', 'in_production', 'Produktion')}
        {stat('🚚', 'Unterwegs', ship, '#22c55e', 'shipped')}
      </div>
      <button className="nf-h" onClick={() => setTab('zentrale')} style={{ ...btn, marginTop: 'auto', background: 'linear-gradient(90deg,#3a7bff,#6d4dff)' }}>Zentrale öffnen →</button>
    </div>
  )
  const actions = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="nf-na" style={{ borderRadius: 20, padding: 30, background: 'radial-gradient(ellipse at 15% 0%,#0e4a5e 0%,#0a0a0a 70%)', border: `1px solid ${NEON}66`, color: '#fff' }}>
        <b className="nf-nat" style={{ fontSize: 26 }}>✏️ Neues Angebot</b>
        <div style={{ color: '#9ca3af', fontSize: 15, margin: '6px 0 18px' }}>TNC-Link einfügen, Preis prüfen, fertig.</div>
        <button className="nf-h" onClick={() => setTab('create')} style={{ ...btn, background: 'linear-gradient(90deg,#1fb6e0,#1f6bff)' }}>＋ Angebot erstellen</button>
      </div>
      {row('📋', 'Meine Angebote', `${total} Angebote`, '#3aa0ff', () => goManage(''))}
      {row('⚙️', 'Einstellungen', 'Preise, Black Week, Nutzer, TNC', '#9ca3af', () => setTab('settings'))}
    </div>
  )

  return (
    <>
      <style>{`
        .nf-h{transition:transform .15s,filter .15s,border-color .15s}
        .nf-h:hover{transform:translateY(-2px);filter:brightness(1.06)}
        .nf-h:active{transform:scale(.97)}
        @keyframes nfGold{0%{box-shadow:0 0 0 0 #f5c24299}100%{box-shadow:0 0 0 8px #f5c24200}}
        .nf-home,.nf-home *{box-sizing:border-box}
        .nf-hgrid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:22px;align-items:stretch}
        .nf-h2{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
        @media(max-width:820px){
          .nf-home{padding:20px 14px 28px!important}
          .nf-hh{font-size:27px!important}.nf-hd{font-size:15px!important;margin:3px 0 18px!important}
          .nf-hgrid{grid-template-columns:minmax(0,1fr);gap:14px}
          .nf-zc{padding:20px!important;gap:12px!important;border-radius:20px!important}.nf-ze{font-size:36px!important;line-height:1}.nf-zd{font-size:14.5px!important}.nf-zt{font-size:25px!important}
          .nf-zc>button{padding:15px!important;font-size:16px!important}
          .nf-na{padding:18px!important;border-radius:18px!important}.nf-nat{font-size:20px!important}.nf-na>div{font-size:14px!important;margin:5px 0 14px!important}.nf-na>button{padding:15px!important;font-size:16px!important}
          .nf-row{padding:15px 16px!important;gap:14px!important;border-radius:16px!important}.nf-row>span:first-child{width:46px!important;height:46px!important;font-size:22px!important;border-radius:12px!important}.nf-rowt{font-size:17.5px!important}
          .nf-h2{gap:8px;margin:2px 0!important}.nf-st{padding:10px 8px!important;gap:7px!important;border-radius:12px!important}.nf-st>span:first-child{width:30px!important;height:30px!important;font-size:15px!important;border-radius:9px!important}.nf-st>span:last-child{display:none}.nf-stl{font-size:9.5px!important;letter-spacing:0!important}.nf-lg{display:none!important}.nf-sm{display:inline!important}.nf-stn{font-size:20px!important}
        }
      `}</style>
      <div style={{ position: 'relative', background: 'var(--bg)', height: 68, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', borderBottom: '1px solid var(--border)' }}>
        <style>{'.nf-logo{height:48px;width:auto;display:block}@media(max-width:899px){.nf-logo{height:42px}}'}</style>
        <img className="nf-logo" src="/neonframe-logo.png" alt="NeonFrame" />
        <HeadUser setTab={setTab} onLogout={onLogout} />
      </div>
      <div className="nf-home" style={{ maxWidth: 1380, margin: '0 auto', padding: '48px 24px 70px' }}>
        <h1 className="nf-hh" style={{ fontSize: 42, fontWeight: 800, margin: 0 }}>{hi}{name ? `, ${name}` : ''} 👋</h1>
        <div className="nf-hd" style={{ color: 'var(--text-muted)', fontSize: 17, margin: '6px 0 30px' }}>{today}</div>
        <div className="nf-hgrid">{zentrale}{actions}</div>
      </div>
    </>
  )
}
// =================== ENDE STARTSEITE ===================

// ===================== VERWALTEN (Liste + Detail) =====================
const mLink = (o) => `${typeof window !== 'undefined' ? window.location.origin : ''}/angebot/${o.custom_id || o.id}`
const mId = (o) => String(o.custom_id || String(o.id).slice(0, 8))
const mDays = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000)
const mHours = (d) => (Date.now() - new Date(d).getTime()) / 3600000
// Wann verschickt die Automatik (8:10 bis 20:00 Uhr, alle 10 Min.) die nächste fällige Mail?
const mAutoWhen = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]))
  const m = (+p.hour % 24) * 60 + +p.minute
  if (m >= 490 && m < 1200) return 'in den nächsten Minuten'
  return m < 490 ? 'heute um 8:10 Uhr' : 'morgen um 8:10 Uhr'
}
const mBought = (o) => ['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status)
// Bei TNC gekauft: TNC hat die Zahlung gemeldet (oder die Bestellung ist schon weiter)
const mTncPaid = (o) => !!o.tnc_paid_at || ['in_production', 'shipped', 'delivered'].includes(o.status)
const mTncUrl = (o) => { const n = String(o.offer_num || '').trim(); return /^\d{8,}$/.test(n) ? `https://panel.theneoncompany.shop/de/product/${n}` : '' }
const MTncTag = ({ o }) => {
  const c = mTncPaid(o) ? '#10b981' : '#f59e0b'
  return <span style={{ fontSize: 10.5, fontWeight: 800, color: c, border: `1px solid ${c}88`, background: `${c}1a`, borderRadius: 6, padding: '2px 7px', whiteSpace: 'nowrap' }}>{mTncPaid(o) ? '✓ TNC GEKAUFT' : '🛒 BEI TNC KAUFEN'}</span>
}
// Lieferadresse aus Shopify, jedes Feld einzeln zum Kopieren (für das TNC-Bestellformular)
function MTncAddr({ o }) {
  const j = useMOrderDetails(o)
  const [hit, setHit] = useState('')
  const a = j?.order?.shipping
  if (!a) return <div style={{ flexBasis: '100%', fontSize: 12, color: 'var(--text-faint)' }}>{j ? 'Keine Lieferadresse in Shopify gefunden' : 'Lädt Lieferadresse …'}</div>
  const street = String(a.address1 || '').trim()
  const m = street.match(/^(.*?)[\s,]*(\d+\s*[a-zA-Z]?(?:\s*[-/]\s*\d+\s*[a-zA-Z]?)?)$/)
  const f = [['Name', a.name], ['Firma', a.company], ['Straße', m ? m[1] : street], ['Hausnummer', m ? m[2].replace(/\s+/g, '') : ''], ['Adresszusatz', a.address2], ['PLZ', a.zip], ['Ort', a.city]].filter(x => String(x[1] || '').trim())
  const cp = (k, v) => { navigator.clipboard?.writeText(String(v).trim()); setHit(k); setTimeout(() => setHit(''), 1200) }
  return (
    <div style={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
      <div style={{ gridColumn: '1 / -1', fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '.06em' }}>LIEFERADRESSE FÜR TNC · ANTIPPEN ZUM KOPIEREN</div>
      {f.map(([k, v]) => (
        <button key={k} type="button" onClick={() => cp(k, v)} style={{ textAlign: 'left', minWidth: 0, border: `1px solid ${hit === k ? '#10b981' : 'var(--border)'}`, background: 'var(--bg-alt)', color: 'var(--text)', borderRadius: 10, padding: '8px 10px', cursor: 'pointer', fontFamily: 'inherit' }}>
          <span style={{ display: 'block', fontSize: 10.5, fontWeight: 700, color: hit === k ? '#10b981' : 'var(--text-muted)' }}>{hit === k ? '✓ Kopiert' : k}</span>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(v).trim()}</span>
        </button>
      ))}
    </div>
  )
}
function MTncBox({ o }) {
  if (!mBought(o)) return null
  const paid = mTncPaid(o), url = mTncUrl(o), c = paid ? '#10b981' : '#f59e0b'
  const d = (x, t) => new Date(x).toLocaleString('de-DE', t ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' })
  const sub = paid ? (o.tnc_paid_at ? `am ${d(o.tnc_paid_at, true)} Uhr` : 'TNC bearbeitet die Bestellung') : (mOrderedAt(o) ? `${o.project || 'Kunde'} hat am ${d(mOrderedAt(o))} bestellt` : 'Kunde hat bestellt')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: `${c}14`, border: `1px solid ${c}77`, borderRadius: 12, padding: '12px 14px' }}>
      <span style={{ fontSize: 20 }}>{paid ? '✅' : '🛒'}</span>
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        <b style={{ color: c, fontSize: 14 }}>{paid ? 'Bei TNC gekauft' : 'Noch nicht bei TNC gekauft'}</b>
        <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 3 }}>{sub}{!url && ' · keine TNC-Nummer hinterlegt'}</div>
      </div>
      {url && <a href={url} target="_blank" rel="noopener noreferrer" style={{ flex: '1 0 190px', maxWidth: 300, textAlign: 'center', textDecoration: 'none', borderRadius: 10, padding: '11px 16px', fontSize: 13, fontWeight: 800, ...(paid ? { background: 'var(--bg-alt)', color: 'var(--text)', border: '1px solid var(--border)' } : { background: 'linear-gradient(90deg,#f59e0b,#f97316)', color: '#1a0f00' }) }}>{paid ? 'TNC-Bestellung ansehen' : 'Bei TNC bestellen →'}</a>}
      {!paid && <MTncAddr o={o} />}
    </div>
  )
}
// Zeitpunkt der Bestellung (Produktions-Mail geht 15 Min. danach raus)
const mOrderedAt = (o) => o.order_email_sent_at ? new Date(new Date(o.order_email_sent_at).getTime() - 15 * 60000).toISOString() : null
// Bewertung: erst 3 Tage nach echter Zustellung (nur wenn wirklich zugestellt)
const mReviewOk = (o) => o.status === 'delivered' && !!o.delivered_at && mHours(o.delivered_at) >= 72
const mReviewDue = (o) => !o.review_email_sent_at && mReviewOk(o)
// Rabatt-Erinnerung: 3 Tage nach der Rabatt-Mail (1 Tag bevor der Extra-Rabatt abläuft), solange nicht bestellt
const mDiscReminderOk = (o) => !!o.extra_discount_at && o.status !== 'unsubscribed' && !mBought(o) && mHours(o.extra_discount_at) >= 72
// Rote Anzeige nur solange der Status noch auf "Rabatt angeboten" steht – manuell weiterstellen blendet sie aus
const mDiscReminderDue = (o) => mDiscReminderOk(o) && o.status === 'discount_offered' && !o.discount_reminder_sent_at && (!o.discount_valid_until || new Date(o.discount_valid_until).getTime() > Date.now())
// Erinnerung ab 12 Std. nach dem Angebot – Rabatt ab 12 Std. nach der Erinnerung
const mRecontacted = (o) => !!o.recontacted_at || ['recontacted', 'discount_offered', 'discount_reminded'].includes(o.status)
// Zeitpunkt der Erinnerung (Status manuell umgestellt, ohne Mail: 12 Std. nach dem Angebot)
const mRecAt = (o) => o.recontacted_at || new Date(new Date(o.created_at).getTime() + 12 * 3600000).toISOString()
const mDiscOk = (o) => mRecontacted(o) && mHours(mRecAt(o)) >= 12
const mExBW = (o) => !['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status) && !!(o.bw_mail1_sent_at || o.bw_mail2_sent_at || o.bw_mail_switch_sent_at ||
  (new Date(o.created_at).getTime() >= new Date('2026-11-12T00:00:00+01:00').getTime() && new Date(o.created_at).getTime() < new Date('2026-12-01T00:00:00+01:00').getTime()))
const mIsRed = (o) => !o.mail_pause && !mExBW(o) && !(o.black_week && !['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status)) && ((mHours(o.created_at) >= 12 && o.status === 'offer_sent') || (o.status === 'recontacted' && !o.extra_discount_applied && mDiscOk(o)) || mReviewDue(o) || mDiscReminderDue(o))
const mDate = (d) => d ? new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–'
const mEur = (n) => `€ ${(parseFloat(n) || 0).toFixed(2)}`
const mStatus = (v) => STATUS_OPTIONS.find(s => s.value === v) || STATUS_OPTIONS[0]
const mImgs = (o) => [o.preview_image, o.preview_image_2, o.preview_image_3].filter(Boolean)
const mTint = (c) => ({ background: c + '1a', border: `1px solid ${c}55`, color: c })
const M_NEON = '#60c8f0'
const M_KINDS = {
  outline: { background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)' },
  neon: { background: M_NEON, border: `1px solid ${M_NEON}`, color: '#0a0a0a' },
  edit: mTint('#3b82f6'), del: mTint('#ef4444'), review: mTint('#eab308'), red: mTint('#ef4444'),
  muted: { background: 'var(--bg-alt)', border: '1px solid var(--border)', color: 'var(--text-muted)' },
}

function MCSS() {
  return <style>{`
    .nf-mb{transition:border-color .15s,background .15s,color .15s,filter .15s}
    .nf-mb:hover{border-color:#2f6bff!important;color:var(--text)!important}
    .nf-mb.neon:hover{border-color:${M_NEON}!important;color:#0a0a0a!important;filter:brightness(1.1)}
    .nf-mb.del:hover,.nf-mb.red:hover{border-color:#f87171!important;background:rgba(239,68,68,.22)!important;color:#fca5a5!important}
    .nf-mb:active{transform:scale(.96);transition:transform .05s}
    .nf-i{position:relative;display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:50%;border:1.5px solid currentColor;font-size:10px;font-weight:800;cursor:help;margin-left:6px}
    .nf-tip{display:none;position:absolute;top:calc(100% + 8px);left:50%;transform:translateX(-50%);width:max-content;max-width:280px;background:#111;color:#fff;font-size:12px;font-weight:500;line-height:1.5;padding:8px 10px;border-radius:8px;z-index:60;text-align:left;box-shadow:0 8px 20px rgba(0,0,0,.35)}
    .nf-i:hover .nf-tip{display:block}
  `}</style>
}
function MB({ children, kind = 'outline', onClick, small, title, style }) {
  return <button type="button" className={'nf-mb ' + kind} title={title} onClick={onClick} style={{ borderRadius: 10, padding: small ? '5px 10px' : '11px 14px', fontSize: small ? 11 : 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', ...M_KINDS[kind], ...style }}>{children}</button>
}
const MLbl = ({ children, style }) => <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--text-faint)', marginBottom: 8, ...style }}>{children}</div>
const MCard = ({ title, children }) => <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 16, padding: 20 }}>{title && <MLbl>{title}</MLbl>}{children}</div>
const MKv = ({ k, v, color }) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderBottom: '1px dashed var(--border)', fontSize: 13 }}><span style={{ color: 'var(--text-muted)' }}>{k}</span><span style={{ fontWeight: 600, color: color || 'var(--text)', textAlign: 'right' }}>{v}</span></div>
const MAktiv = ({ o }) => o.status === 'unsubscribed'
  ? <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20, ...mTint('#ef4444') }}>
      Abgemeldet
      <span className="nf-i">i<span className="nf-tip">
        <b>Grund:</b> {o.unsubscribe_reason || '–'}
        {o.unsubscribe_comment && <><br /><b>Kommentar:</b> {o.unsubscribe_comment}</>}
        {o.unsubscribed_at && <><br /><span style={{ opacity: .7 }}>am {mDate(o.unsubscribed_at)}</span></>}
      </span></span>
    </span>
  : <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20, ...(o.published ? mTint('#22c55e') : mTint('#6b7280')) }}>{o.published ? 'Aktiv' : 'Inaktiv'}</span>
const MDateTxt = ({ o, short }) => <span style={{ fontSize: 12, whiteSpace: 'nowrap', color: mIsRed(o) ? '#ef4444' : 'var(--text-faint)', fontWeight: mIsRed(o) ? 700 : 400 }}>📅 {mDate(o.created_at)}, {new Date(o.created_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}{short ? '' : ' Uhr'}{mIsRed(o) && ` · ${mDays(o.created_at)} Tage`}</span>

// Varianten im Angebot: so wie die Kundin sie sieht + alle Versionen + Checkout-Bild pro Variante
function MVariants({ o, onReload }) {
  const [all, setAll] = useState(false)
  const [co, setCo] = useState(0) // 1 oder 2 = Checkout-Bild dieser Variante bearbeiten
  const [busy, setBusy] = useState(false)
  const nv = o.neon_variants
  if (!nv?.versions?.length || nv.v2 == null) return null
  const vd = d => d ? new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Berlin' }) : ''
  const vt = d => d ? new Date(d).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }) + ' Uhr' : ''
  const v1 = nv.versions[nv.v1 ?? 0], v2 = nv.versions[nv.v2]
  const ordered = ['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status)
  const sel = o.variant_sel === 1 ? 1 : 2
  const thumb = v => v?.images?.[1] || v?.images?.[0]
  const coOf = n => n === 2 ? (o.checkout_image || v2.checkout) : v1.checkout
  async function call(body) {
    setBusy(true)
    try {
      const j = await (await fetch('/api/offer-variant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: o.id, ...body }) })).json()
      if (j.error) throw new Error(j.error)
      onReload && onReload()
    } catch (e) { alert('Fehler: ' + e.message) }
    setBusy(false)
  }
  async function saveCo(src) {
    const slot = co
    const url = src ? await uploadCheckoutImage(src, o.id) : null
    if (src && !url) return alert('Checkout-Bild konnte nicht hochgeladen werden')
    await call({ action: 'checkout', slot, image: url })
    setCo(0)
  }
  const overlay = { position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }
  const box = { background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 16, padding: 18, width: '100%', maxWidth: 560, maxHeight: '86vh', overflowY: 'auto', boxSizing: 'border-box' }
  const row = (v, n) => (
    <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 12, border: `1.5px solid ${n === 2 ? M_NEON : 'var(--border)'}`, borderRadius: 12, padding: '7px 10px 7px 7px', background: 'var(--bg-alt)' }}>
      <img src={thumb(v)} alt="" style={{ width: 52, height: 52, borderRadius: 9, objectFit: 'cover', flexShrink: 0, background: '#000' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 800, fontSize: 14, flexWrap: 'wrap' }}>
          Variante {n}
          {n === 2 && <span style={{ background: '#1a9bff', color: '#fff', fontSize: 10, fontWeight: 800, padding: '1px 7px', borderRadius: 99 }}>NEU</span>}
          {ordered && sel === n && <span style={{ fontSize: 11, fontWeight: 800, padding: '1px 8px', borderRadius: 99, ...mTint('#22c55e') }}>✓ gekauft</span>}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{n === 1 ? 'Erste' : 'Neueste'} Version vom {vd(v.at)}</div>
      </div>
      <div onClick={() => setCo(n)} title="Checkout-Bild ändern" style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11.5, fontWeight: 700, color: M_NEON, flexShrink: 0 }}>
        {coOf(n) ? <img src={coOf(n)} alt="" style={{ width: 34, height: 34, borderRadius: 7, objectFit: 'cover', border: '1px solid var(--border)' }} /> : <span style={{ width: 34, height: 34, borderRadius: 7, border: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🛒</span>}
        <span>Checkout</span>
      </div>
    </div>
  )
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <MLbl style={{ marginBottom: 0 }}>Varianten</MLbl>
        <MB small onClick={() => setAll(true)}>🕘 Alle Versionen ({nv.versions.length})</MB>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{row(v1, 1)}{row(v2, 2)}</div>

      {all && (
        <div onClick={() => setAll(false)} style={overlay}>
          <div onClick={e => e.stopPropagation()} style={box}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <b style={{ fontSize: 16 }}>Alle Versionen ({nv.versions.length})</b>
              <span onClick={() => setAll(false)} style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: 18 }}>✕</span>
            </div>
            {nv.versions.map((v, i) => ({ v, i })).reverse().map(({ v, i }) => {
              const isV1 = i === (nv.v1 ?? 0), isV2 = i === nv.v2
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderTop: '1px solid var(--border)' }}>
                  <img src={thumb(v)} alt="" style={{ width: 54, height: 54, borderRadius: 9, objectFit: 'cover', flexShrink: 0, background: '#000' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>Version vom {vt(v.at)}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{isV1 ? 'jetzt Variante 1' : isV2 ? 'jetzt Variante 2' : 'frühere Version'}{v.colors ? ' · ' + v.colors : ''}</div>
                  </div>
                  {isV1 || isV2
                    ? <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 99, background: isV2 ? '#1a9bff' : 'var(--bg-alt)', color: isV2 ? '#fff' : 'var(--text-muted)', border: '1px solid var(--border)' }}>{isV2 ? 'V2' : 'V1'}</span>
                    : <MB small kind="neon" onClick={() => { if (busy || ordered) return; if (confirm(`Version vom ${vt(v.at)} wieder als Variante 2 setzen? Die Kundin sieht sie dann als „Neueste Version“.`)) call({ action: 'setV2', idx: i }).then(() => setAll(false)) }} title={ordered ? 'Angebot ist schon bestellt' : ''}>↺ Als Variante 2</MB>}
                </div>
              )
            })}
            {ordered && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>Angebot ist schon bestellt, Varianten können nicht mehr getauscht werden.</div>}
          </div>
        </div>
      )}

      {co > 0 && (() => {
        const v = co === 1 ? v1 : v2
        return (
          <div onClick={() => !busy && setCo(0)} style={overlay}>
            <div onClick={e => e.stopPropagation()} style={box}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <b style={{ fontSize: 16 }}>Checkout-Bild · Variante {co}</b>
                <span onClick={() => !busy && setCo(0)} style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: 18 }}>✕</span>
              </div>
              <CheckoutImageField src={coOf(co)} onChange={saveCo} inputId={`var-co-${co}`} noUpload title={`Checkout-Bild (1:1) · Variante ${co}`} cropSrcs={[v.images?.[0] || null, v.images?.[1] || null]} />
              {busy && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>Wird gespeichert …</div>}
            </div>
          </div>
        )
      })()}
    </div>
  )
}

function MGallery({ o }) {
  const list = mImgs(o)
  const [i, setI] = useState(0)
  useEffect(() => { setI(0) }, [o.id])
  if (!list.length) return <div style={{ height: 260, borderRadius: 14, border: '1px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-faint)', fontSize: 13 }}>Kein Vorschaubild</div>
  return (
    <div>
      <div style={{ height: 260, borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border)', background: '#0b0d12' }}>
        <img src={list[i] || list[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
      </div>
      {list.length > 1 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          {list.map((s, j) => <img key={j} src={s} alt="" onClick={() => setI(j)} style={{ width: 70, height: 52, objectFit: 'cover', borderRadius: 8, cursor: 'pointer', border: `2px solid ${j === i ? M_NEON : 'transparent'}` }} />)}
        </div>
      )}
    </div>
  )
}

function MTimeline({ o }) {
  const [all, setAll] = useState(false)
  useEffect(() => { setAll(false) }, [o.id])
  const bought = ['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status)
  const shipped = o.status === 'shipped' || o.status === 'delivered'
  const prodAt = o.order_email_sent_at ? new Date(o.order_email_sent_at) : null
  const prodDone = !!prodAt && prodAt.getTime() <= Date.now()
  const time = (d) => d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr'
  const at = (v) => v ? time(new Date(v)) : '—'
  const recontacted = !!o.recontacted_at || ['recontacted', 'discount_offered', 'discount_reminded'].includes(o.status)
  const NORMAL = [
    { t: '✉️ Erinnerungs-Mail gesendet', d: o.recontacted_at ? at(o.recontacted_at) : (recontacted ? 'erledigt' : '—'), c: '#22d3ee', done: recontacted, k: 'erinnerung' },
    { t: '✉️ Rabatt-Mail gesendet', d: o.extra_discount_applied ? at(o.extra_discount_at) + (o.discount_valid_until && !o.extra_discount_expired_at ? ' · gültig bis ' + at(o.discount_valid_until) : '') : '—', c: '#22d3ee', done: !!o.extra_discount_applied, k: 'rabatt' },
    { t: '✉️ Rabatt-Erinnerung gesendet', d: at(o.discount_reminder_sent_at), c: '#22d3ee', done: !!o.discount_reminder_sent_at, k: 'rabatt_erinnerung' },
    ...(o.extra_discount_expired_at ? [{ t: '⏱️ Extra-Rabatt abgelaufen – automatisch entfernt', d: at(o.extra_discount_expired_at), c: '#f97316', done: true }] : []),
  ]
  // Black Week: statt Erinnerung/Rabatt kommen die Black-Week-Mails (bei umgestellten Angeboten bleibt das schon Gesendete stehen)
  const BWC = '#22d3ee'
  const bwEv = [
    ...(o.bw_prev ? [{ t: '🖤 Black-Week-Umstellung gesendet', d: at(o.bw_mail_switch_sent_at), c: BWC, done: !!o.bw_mail_switch_sent_at, k: 'bw_switch' }]
      : [{ t: '🖤 Black Week Mail gesendet', d: o.bw_mail1_sent_at ? at(o.bw_mail1_sent_at) : 'kommt 24 Std. nach dem Angebot', c: BWC, done: !!o.bw_mail1_sent_at, k: 'bw_mail1' }]),
    { t: '🖤 Black Week Letzte Chance gesendet', d: o.bw_mail2_sent_at ? at(o.bw_mail2_sent_at) : 'kommt am 28.11.', c: BWC, done: !!o.bw_mail2_sent_at, k: 'bw_mail2' },
  ]
  const ev = [
    { t: '✉️ Angebots-Mail gesendet', d: at(o.created_at), c: '#22d3ee', done: true, k: 'angebot' },
    ...(o.black_week ? [] : NORMAL),
    ...(o.black_week ? [...(o.bw_prev ? NORMAL.filter(e => e.done) : []), ...bwEv] : []),
    { t: 'Bestellt', d: mOrderedAt(o) ? at(mOrderedAt(o)) : (bought ? 'erledigt' : '—'), c: '#10b981', done: bought },
    { t: '✉️ Produktions-Mail gesendet', d: prodDone ? time(prodAt) : (prodAt ? 'geplant für ' + time(prodAt) : '—'), c: '#10b981', done: prodDone, k: 'produktion' },
    { t: '✉️ Versand-Mail gesendet' + (o.tracking_number ? ` (${o.tracking_number})` : ''), d: at(o.shipped_at), c: '#10b981', done: shipped, k: 'versand' },
    { t: '✉️ „Heute kommt“-Mail gesendet', d: at(o.today_email_sent_at), c: '#10b981', done: !!o.today_email_sent_at, k: 'heute' },
    { t: 'Zugestellt', d: at(o.delivered_at), c: '#10b981', done: o.status === 'delivered' },
    { t: '✉️ Bewertungs-Mail gesendet', d: at(o.review_email_sent_at), c: '#facc15', done: !!o.review_email_sent_at, k: 'bewertung' },
  ]
  // Nur 4 Schritte zeigen: die letzten erledigten + den nächsten offenen
  const lastDone = ev.reduce((m, e, i) => e.done ? i : m, 0)
  const end = Math.min(ev.length, lastDone + 2), start = Math.max(0, end - 4)
  const list = all ? ev : ev.slice(start, end)
  return (
    <div>
      {ev.length > 4 && <button type="button" onClick={() => setAll(!all)} style={{ background: 'transparent', border: 0, padding: 0, marginBottom: 14, color: '#0a9bff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{all ? 'Weniger anzeigen ▴' : `Alle Schritte anzeigen (${ev.length}) ▾`}</button>}
      {list.map((e, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, position: 'relative', paddingBottom: i < list.length - 1 ? 16 : 0 }}>
          {i < list.length - 1 && <span style={{ position: 'absolute', left: 6, top: 16, bottom: 0, width: 2, background: 'var(--border)' }} />}
          <span style={{ width: 14, height: 14, borderRadius: '50%', flexShrink: 0, marginTop: 2, background: e.done ? e.c : 'transparent', border: `2px solid ${e.done ? e.c : 'var(--border)'}`, boxShadow: e.done ? `0 0 10px ${e.c}88` : 'none' }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: e.done ? 'var(--text)' : 'var(--text-faint)' }}>{e.t}</div>
              {e.done && e.k && (
                <button type="button" onClick={async () => { const w = window.open('', '_blank'); const h = await (await fetch(`/api/email-log?offerId=${o.id}&type=${e.k}`)).text(); if (w) { w.document.open(); w.document.write(h); w.document.close() } }} className="nf-mb" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Anschauen</button>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{e.d}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

function MLinkRow({ label, url, on, offText }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <MLbl style={{ marginBottom: 5 }}>{label}</MLbl>
      {on && url ? (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 11, fontFamily: 'monospace', color: 'var(--text-muted)', background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url}</span>
          <MB small onClick={() => navigator.clipboard.writeText(url)}>Kopieren</MB>
          <MB small onClick={() => window.open(url, '_blank')}>Öffnen</MB>
        </div>
      ) : <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{offText}</span>}
    </div>
  )
}

// Testmodus: wird auf der Startseite ein-/ausgeschaltet und nur in diesem Browser gespeichert
const NF_TEST_MODE = typeof window !== 'undefined' && (() => { try { return localStorage.getItem('nf_test_mode') === '1' } catch { return false } })()

function MContactMenu({ o, onContact, onReview, onDiscount, onDiscReminder, onMail }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
    const unsub = o.status === 'unsubscribed'
  const items = [
    ...(NF_TEST_MODE ? [{ label: '🧪 Angebots-Mail', hint: 'Testmodus – erneut senden', on: !!o.customer_email, act: () => onMail('angebot') }] : []),
    { label: '↩ Erneut kontaktieren', hint: NF_TEST_MODE ? 'Testmodus' : (unsub ? 'Kunde hat sich abgemeldet' : (!o.customer_email ? 'Keine E-Mail hinterlegt' : (mHours(o.created_at) >= 12 ? 'Erinnerung ohne Rabatt' : 'Ab 12 Std. nach dem Angebot'))), on: !!o.customer_email && (NF_TEST_MODE || (!unsub && mHours(o.created_at) >= 12)), act: onContact },
        { label: '🏷️ Rabatt anbieten', hint: o.extra_discount_applied ? 'Schon gesendet – erneut senden' : (NF_TEST_MODE ? 'Testmodus' : (mDiscOk(o) ? `+${parseFloat(o.extra_disc_pct) > 0 ? o.extra_disc_pct : 10} % Extra-Rabatt automatisch` : (mRecontacted(o) ? 'Ab 12 Std. nach der Erinnerung' : 'Erst nach der Erinnerungs-Mail'))), on: !!o.customer_email && !unsub && !['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status) && (NF_TEST_MODE || mDiscOk(o)), act: onDiscount },
    { label: '⏰ Rabatt Erinnerung', hint: NF_TEST_MODE ? 'Testmodus' : (!o.extra_discount_at ? 'Erst nach der Rabatt-Mail' : (o.discount_reminder_sent_at ? 'Schon gesendet – erneut senden' : (mDiscReminderOk(o) ? 'Extra-Rabatt läuft morgen ab' : 'Ab 3 Tagen nach der Rabatt-Mail'))), on: !!o.customer_email && !unsub && !mBought(o) && !!o.extra_discount_at && (NF_TEST_MODE || mDiscReminderOk(o)), act: onDiscReminder },
    { label: '⭐ Bewertung anfragen', hint: NF_TEST_MODE ? 'Testmodus' : (o.review_email_sent_at ? 'Schon gesendet – erneut senden' : (mReviewOk(o) ? 'Schild ist seit 3 Tagen beim Kunden' : 'Ab 3 Tagen nach der Zustellung')), on: !!o.customer_email && (NF_TEST_MODE || mReviewOk(o)), act: onReview },
    ...(NF_TEST_MODE ? [
      { label: '🧪 Produktions-Mail', hint: 'Testmodus – sofort senden', on: !!o.customer_email, act: () => onMail('produktion') },
      { label: '🧪 Versand-Mail', hint: 'Testmodus – ohne Status-Änderung', on: !!o.customer_email, act: () => onMail('versand') },
      { label: '🧪 „Heute kommt“-Mail', hint: 'Testmodus – ohne Status-Änderung', on: !!o.customer_email, act: () => onMail('heute') },
    ] : []),
  ]
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <MB kind={mIsRed(o) ? 'red' : 'muted'} onClick={() => setOpen(v => !v)}>✉️ Kontaktieren ▾</MB>
      {open && (
        <div style={{ position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 50, minWidth: 270, background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 12, padding: 6, boxShadow: '0 12px 32px rgba(0,0,0,.25)' }}>
          {items.map(it => (
            <button key={it.label} type="button" disabled={!it.on}
              onClick={() => { setOpen(false); if (it.act) it.act() }}
              onMouseEnter={e => { if (it.on) e.currentTarget.style.background = 'var(--bg-alt)' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 0, borderRadius: 8, padding: '10px 12px', cursor: it.on ? 'pointer' : 'not-allowed', opacity: it.on ? 1 : 0.4, fontFamily: 'inherit', color: 'var(--text)' }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{it.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>{it.hint}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Interne Notiz – nur im Admin sichtbar, wird beim Verlassen des Feldes gespeichert
function MPaid({ o }) {
  const [on, setOn] = useState(o.payment_received !== false)
  const [st, setSt] = useState('')
  useEffect(() => { setOn(o.payment_received !== false); setSt('') }, [o.id])
  async function toggle() {
    const v = !on
    setOn(v); setSt('Speichert …')
    try {
      const r = await fetch(`/api/offers?id=${o.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payment_received: v }) })
      const d = await r.json()
      if (d.error) throw new Error(d.error)
      o.payment_received = v
      setSt('✓ Gespeichert')
    } catch (e) { setOn(!v); setSt('Fehler: ' + e.message) }
  }
  return (
    <div onClick={toggle} role="switch" aria-checked={on} style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text)', cursor: 'pointer', fontSize: 13, userSelect: 'none' }}>
      <span>Zahlung erhalten{st && <span style={{ fontSize: 11, marginLeft: 8, color: st.startsWith('Fehler') ? '#ef4444' : '#22c55e' }}>{st}</span>}</span>
      <span style={{ width: 34, height: 20, borderRadius: 10, background: on ? '#10b981' : '#4b5563', position: 'relative', flex: 'none', transition: 'background .15s' }}>
        <span style={{ position: 'absolute', top: 2, left: on ? 16 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
      </span>
    </div>
  )
}

function MInternalNote({ o }) {
  const [v, setV] = useState(o.internal_note || '')
  const [st, setSt] = useState('')
  useEffect(() => { setV(o.internal_note || ''); setSt('') }, [o.id])
  async function save() {
    if (v === (o.internal_note || '')) return
    setSt('Speichert …')
    try {
      const r = await fetch(`/api/offers?id=${o.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ internal_note: v }) })
      const d = await r.json()
      if (d.error) throw new Error(d.error)
      o.internal_note = v
      setSt('✓ Gespeichert')
    } catch (e) { setSt('Fehler: ' + e.message) }
  }
  return (
    <div style={{ marginTop: 14 }}>
      <MLbl style={{ display: 'flex', justifyContent: 'space-between' }}>Interne Notiz <span style={{ textTransform: 'none', letterSpacing: 0, color: st.startsWith('Fehler') ? '#ef4444' : '#22c55e' }}>{st}</span></MLbl>
      <textarea value={v} onChange={e => { setV(e.target.value); setSt('') }} onBlur={save} placeholder="Nur für dich sichtbar – z. B. Absprachen, Rückfragen, Besonderheiten …" rows={4}
        style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, lineHeight: 1.5, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text)', fontFamily: 'inherit', resize: 'vertical', outline: 'none' }} />
    </div>
  )
}

// ---------- Bestellung & Versand (live aus Shopify) ----------
const M_PAY = { paypal: 'PayPal', klarna: 'Klarna', klarna_pay_later: 'Klarna', shopify_payments: 'Kreditkarte', manual: 'Manuell' }
const M_FIN = { PAID: 'bezahlt', PENDING: 'offen', AUTHORIZED: 'autorisiert', PARTIALLY_PAID: 'teilweise bezahlt', REFUNDED: 'erstattet', PARTIALLY_REFUNDED: 'teilweise erstattet', VOIDED: 'storniert' }
const mAddrLines = (a) => a ? [a.name, a.company, a.address1, a.address2, [a.zip, a.city].filter(Boolean).join(' '), a.country].filter(Boolean) : []
const mTrackUrl = (o) => {
  const n = encodeURIComponent(o.tracking_number || ''), c = String(o.tracking_company || 'DHL').toLowerCase()
  if (c.includes('dpd')) return `https://tracking.dpd.de/status/de_DE/parcel/${n}`
  if (c.includes('gls')) return `https://gls-group.com/DE/de/paketverfolgung?match=${n}`
  if (c.includes('ups')) return `https://www.ups.com/track?loc=de_DE&tracknum=${n}`
  return `https://www.dhl.com/de-de/home/tracking.html?tracking-id=${n}`
}
// Kundendaten (Telefon aus der Anfrage + Bestellung aus Shopify), pro Angebot nur einmal laden
const M_OD = {}
function useMOrderDetails(o) {
  const [d, setD] = useState(null)
  useEffect(() => {
    let on = true; setD(null)
    const key = o.id + ':' + (o.shopify_order_id || '')
    if (!M_OD[key]) M_OD[key] = fetch(`/api/order-details?id=${o.id}`).then(r => r.json()).catch(e => ({ error: e.message }))
    M_OD[key].then(j => { if (on) setD(j) })
    return () => { on = false }
  }, [o.id, o.shopify_order_id])
  return d
}
function MCustomer({ o }) {
  const j = useMOrderDetails(o)
  const tel = j?.order?.phone || j?.phone || ''
  const row = { fontSize: 14, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 4 }
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...row, marginTop: 0, fontWeight: 800, fontSize: 16 }}>👤 {o.project || '–'}</div>
      <div style={row}>✉️ {o.customer_email || 'keine E-Mail'}</div>
      {tel && <div style={row}>📞 <a href={`tel:${tel.replace(/\s/g, '')}`} style={{ color: 'inherit', textDecoration: 'none' }}>{tel}</a></div>}
    </div>
  )
}
function MOrderInfo({ o }) {
  const j = useMOrderDetails(o)
  const [copied, setCopied] = useState(false)
    const sub = { fontSize: 14, color: 'var(--text)', fontWeight: 800, marginBottom: 8, textDecoration: 'underline', textUnderlineOffset: 4 }
  const txt = { fontSize: 14, lineHeight: 1.55, color: 'var(--text)', wordBreak: 'break-word' }
  const lnk = { display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 10, padding: '7px 11px', fontSize: 12, fontWeight: 700, textDecoration: 'none', border: '1px solid var(--border)', color: 'var(--text)', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }
  const err = !o.shopify_order_id ? 'Keine Shopify-Bestellung verknüpft.' : (j?.error || (j && !j.order ? 'Keine Bestelldaten gefunden.' : ''))
  if (err) return <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{err}</div>
  if (!j) return <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>Lädt Bestelldaten aus Shopify …</div>
  const d = j.order
  const ship = mAddrLines(d.shipping), bill = mAddrLines(d.billing)
  const same = !bill.length || ship.join('|').toLowerCase() === bill.join('|').toLowerCase()
  const pay = [...new Set((d.gateways || []).map(g => M_PAY[g] || g))].join(', ')
  const copy = () => { navigator.clipboard?.writeText(ship.join('\n')); setCopied(true); setTimeout(() => setCopied(false), 1500) }
  const Lines = ({ l }) => <div style={txt}>{l.map((x, i) => <div key={i}>{x}</div>)}</div>
  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {d.url && <a href={d.url} target="_blank" rel="noreferrer" style={lnk}>🛒 Shopify {d.name} ↗</a>}
        {(pay || d.status) && <span style={{ ...lnk, cursor: 'default', ...mTint(d.status === 'PAID' ? '#10b981' : '#f59e0b') }}>{[pay, M_FIN[d.status] || d.status].filter(Boolean).join(' · ')}</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '18px 16px', justifyItems: 'start', textAlign: 'left' }}>
        <div>
          <div style={sub}>📦 Lieferadresse</div>
          {ship.length ? <Lines l={ship} /> : <div style={{ ...txt, color: 'var(--text-faint)' }}>Keine Lieferadresse</div>}
          {ship.length > 0 && <button type="button" onClick={copy} style={{ ...lnk, marginTop: 10 }}>{copied ? '✓ Kopiert' : '⧉ Kopieren'}</button>}
        </div>
        <div>
          <div style={sub}>🧾 Rechnungsadresse</div>
          {same ? <div style={txt}>Identisch mit Lieferadresse</div> : <Lines l={bill} />}
        </div>
        <div>
          <div style={sub}>🚚 Sendung</div>
          {o.tracking_number ? <>
            <div style={{ ...txt, fontSize: 13 }}>{o.tracking_company || 'DHL'}<br />{o.tracking_number}</div>
            <a href={mTrackUrl(o)} target="_blank" rel="noreferrer" style={{ ...lnk, marginTop: 10, ...mTint('#0a9bff') }}>Sendung verfolgen ↗</a>
          </> : <div style={{ ...txt, color: 'var(--text-muted)' }}>Noch keine Sendungsnummer</div>}
        </div>
      </div>
    </div>
  )
}

// Bestellstatus von Hand setzen (auch zurück). Datum wird mitgespeichert, spätere Schritte werden geleert.
const M_STEPS = [['confirmed', 'Bestellt', 'ordered_at'], ['in_production', 'In Produktion', 'production_at'], ['packing', 'Prüfung & Verpackung', 'label_at'], ['shipped', 'Versendet', 'shipped_at'], ['delivered', 'Zugestellt', 'delivered_at']]
function MOrderStatus({ o, onReload }) {
  const cur = M_STEPS.findIndex(s => s[0] === (o.status === 'in_production' && o.label_at ? 'packing' : o.status))
  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
  const ymd = (v) => v ? new Date(v).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) : ''
  const de = (v) => v ? new Date(v).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''
  const [sel, setSel] = useState(cur)
  const [date, setDate] = useState('')
  const [trk, setTrk] = useState(o.tracking_number || '')
  const [st, setSt] = useState('')
  const [noDate, setNoDate] = useState(false)
  useEffect(() => { setSel(cur); setDate(cur >= 0 ? (ymd(o[M_STEPS[cur][2]]) || today()) : today()); setTrk(o.tracking_number || ''); setSt(''); setNoDate(false) }, [o.id, o.status, o.label_at])
  function pick(k) { setSel(k); setDate(ymd(o[M_STEPS[k][2]]) || today()); setSt(''); setNoDate(false) }
  async function save() {
    if (sel < 0) return
    const body = { status: M_STEPS[sel][0] === 'packing' ? 'in_production' : M_STEPS[sel][0] }
    // "Ohne Datum" (nur In Produktion): Datum bleibt leer, die TNC-Automatik trägt es später nach
    body[M_STEPS[sel][2]] = (noDate && sel === 1) ? null : (date === today() ? new Date().toISOString() : new Date(date + 'T12:00:00').toISOString())
    for (let j = sel + 1; j < M_STEPS.length; j++) body[M_STEPS[j][2]] = null
    if (sel >= 2) {
      body.tracking_number = trk.trim() || null
      // Nummer von Hand geändert: alte TNC-Nummer merken, damit die Automatik sie nicht zurückschreibt
      if (body.tracking_number && o.tracking_number && body.tracking_number !== o.tracking_number) body.tracking_tnc_ignore = o.tracking_tnc_ignore || o.tracking_number
    }
    setSt('Speichert …')
    try {
      const r = await fetch(`/api/offers?id=${o.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await r.json()
      if (d.error) throw new Error(d.error)
      Object.assign(o, body)
      setSt('✓ Gespeichert')
      onReload && onReload()
    } catch (e) { setSt('Fehler: ' + e.message) }
  }
  const changed = sel !== cur || (noDate && sel === 1) || (sel >= 0 && date !== ymd(o[M_STEPS[sel][2]])) || (sel >= 2 && trk.trim() !== (o.tracking_number || ''))
  const inp = { width: '100%', minWidth: 0, maxWidth: '100%', display: 'block', boxSizing: 'border-box', fontSize: 13, padding: '10px 12px', minHeight: 42, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text)', fontFamily: 'inherit', outline: 'none', textAlign: 'left', WebkitAppearance: 'none', appearance: 'none' }
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
        {M_STEPS.map((s, k) => {
          const done = k <= sel, on = k === sel
          return (
            <div key={s[0]} onClick={() => pick(k)} style={{ cursor: 'pointer', textAlign: 'center', padding: '12px 10px', borderRadius: 12, border: `1px solid ${on ? '#0a9bff' : 'var(--border)'}`, background: 'var(--input-bg)', boxShadow: on ? '0 0 0 3px rgba(10,155,255,.18)' : 'none' }}>
              <span style={{ display: 'grid', placeItems: 'center', width: 28, height: 28, margin: '0 auto 6px', borderRadius: '50%', border: `1.5px solid ${done ? '#0a9bff' : 'var(--border)'}`, background: done ? '#0a9bff' : 'transparent', color: done ? '#fff' : 'var(--text-faint)', fontSize: 12, fontWeight: 800 }}>{done ? '✓' : k + 1}</span>
              <div style={{ fontSize: 13, fontWeight: 700, color: done ? 'var(--text)' : 'var(--text-muted)' }}>{s[1]}</div>
              <div style={{ fontSize: 11, marginTop: 2, color: 'var(--text-faint)' }}>{k <= cur && o[s[2]] ? de(o[s[2]]) : (k === sel ? 'wird gesetzt' : '–')}</div>
            </div>
          )
        })}
      </div>
      {sel >= 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10, marginTop: 12 }}>
          <div style={{ minWidth: 0 }}><MLbl>Datum {M_STEPS[sel][1]}</MLbl><input type="date" value={date} onChange={e => setDate(e.target.value)} disabled={noDate && sel === 1} style={{ ...inp, opacity: noDate && sel === 1 ? .4 : 1 }} />
            {sel === 1 && <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginTop: 8, fontSize: 12.5, color: 'var(--text-muted)', cursor: 'pointer' }}><input type="checkbox" checked={noDate} onChange={e => setNoDate(e.target.checked)} />Ohne Datum (TNC trägt es später nach)</label>}</div>
          {sel >= 2 && <div style={{ minWidth: 0 }}><MLbl>DHL-Sendungsnummer</MLbl><input value={trk} onChange={e => setTrk(e.target.value)} placeholder="z. B. JVGL0627…" style={inp} /></div>}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
        <MB kind="edit" onClick={save} style={{ opacity: changed ? 1 : .5, pointerEvents: changed ? 'auto' : 'none' }}>Status speichern</MB>
        {st && <span style={{ fontSize: 12, color: st.startsWith('Fehler') ? '#ef4444' : '#22c55e' }}>{st}</span>}
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 8 }}>Klick auf einen Schritt setzt den Status, auch zurück. Spätere Schritte werden dabei geleert. Die Automatik stellt nur weiter, nie zurück. Hier gehen keine Mails raus.</div>
    </div>
  )
}

// ---------- Black Week (Etikett + Schalter am Angebot) ----------
const BW_ANTON = 'Anton, Impact, "Arial Narrow", sans-serif'
const BWTag = ({ small }) => (
  <span style={{ display: 'inline-flex', transform: 'rotate(-2deg)', whiteSpace: 'nowrap', verticalAlign: 'middle', flexShrink: 0, boxShadow: small ? 'none' : '2px 2px 0 #000' }}>
    <span style={{ fontFamily: BW_ANTON, fontWeight: 900, fontSize: small ? 9.5 : 12, background: '#fff', color: '#000', padding: small ? '1px 4px' : '2px 6px', letterSpacing: '.03em' }}>BLACK WEEK</span>
    <span style={{ fontFamily: BW_ANTON, fontWeight: 900, fontSize: small ? 9.5 : 12, background: '#22d3ee', color: '#03121a', padding: small ? '1px 3px' : '2px 5px' }}>-30%</span>
  </span>
)
// „In Bearbeitung“: solange an, gehen keine automatischen Mails an den Kunden.
// Beim Ausschalten gehen fällige Mails frühestens 2 Std. später raus.
function MPause({ o, onReload }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const on = !!o.mail_pause
  async function toggle() {
    setBusy(true)
    const resume = new Date(Date.now() + 2 * 3600000)
    try {
      const r = await fetch(`/api/offers?id=${o.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(on ? { mail_pause: false, mail_resume_at: resume.toISOString() } : { mail_pause: true }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.error) throw new Error(j.error || 'Speichern fehlgeschlagen')
      if (on) { setMsg(`✓ Mails wieder an. Nächste Mail frühestens ${resume.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.`); setTimeout(() => setMsg(''), 5000) }
      onReload && onReload()
    } catch (e) { alert(e.message) }
    setBusy(false)
  }
  return (
    <>
      <button type="button" className={on ? undefined : 'nf-mb'} onClick={toggle} disabled={busy} title={on ? 'Bearbeitung fertig: Mails wieder an' : 'Keine Mails an den Kunden, solange du das Angebot bearbeitest'}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 9, borderRadius: 10, padding: '8px 13px', fontSize: 13, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit',
          border: `1px solid ${on ? '#f59e0b' : 'var(--border)'}`, background: on ? '#f59e0b1a' : 'var(--panel)', color: on ? '#fbbf24' : 'var(--text)' }}>
        <span style={{ width: 34, height: 19, borderRadius: 12, background: on ? '#f59e0b' : '#64748b', position: 'relative', flexShrink: 0, transition: '.15s' }}>
          <span style={{ position: 'absolute', top: 2, left: on ? 17 : 2, width: 15, height: 15, borderRadius: '50%', background: '#fff', transition: '.15s' }} />
        </span>
        ✋ In Bearbeitung
      </button>
      {msg && <div style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 9999, background: 'var(--panel)', border: '1px solid #22c55e66', color: 'var(--text)', borderRadius: 12, padding: '12px 16px', fontSize: 13, boxShadow: '0 10px 30px rgba(0,0,0,.4)' }}>{msg}</div>}
    </>
  )
}

function MBlackWeek({ o, onReload }) {
  const [ask, setAsk] = useState(false)
  const [mail, setMail] = useState(true)
  const [busy, setBusy] = useState(false)
  const [bwActive, setBwActive] = useState(false)
  useEffect(() => { fetch('/api/settings').then(r => r.json()).then(s => setBwActive(!!s?.black_week?.active)).catch(() => {}) }, [])
  const on = !!o.black_week
  if (!bwActive) return null
  if (['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status) && !on) return null
  // Laufender 10%-Extra-Rabatt -> erst umstellen, wenn er abgelaufen ist
  const extraRun = +o.extra_disc_pct > 0 && !o.extra_discount_expired_at && (!o.discount_valid_until || new Date(o.discount_valid_until).getTime() > Date.now())
  if (!on && extraRun) return null
  const vat = 1 + (+o.vat_pct || 19) / 100
  const list = (+o.base_price || 0) * vat // echter Listenpreis (brutto), bleibt gleich
  const normDisc = on ? (+o.bw_prev?.disc_val || 20) : (+o.disc_val || 20)
  const cur = calcPrices(o.base_price, o.disc_type, o.disc_val, o.vat_pct, o.extra_disc_pct).total
  const next = Math.round(list * (1 - (on ? normDisc : 30) / 100) * 100) / 100
  const mk = 1 + ((o.markup != null && o.markup !== '' ? +o.markup : 10) / 100)
  const ek = list * (1 - normDisc / 100) / mk / 1.35 // Einkauf netto ca. (empf. VK = Einkauf x 1,35)
  const gain = Math.round((next / vat - ek) * 100) / 100
  const canMail = !on && o.customer_email && !o.unsubscribed && o.status !== 'unsubscribed'
  async function go() {
    setBusy(true)
    try {
      const r = await fetch('/api/black-week', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: o.id, on: !on, mail: canMail && mail }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.error) throw new Error(j.error || 'Fehler')
      if (j.mailError) alert('Umgestellt, aber die Mail ging nicht raus: ' + j.mailError)
      setAsk(false); await onReload?.()
    } catch (e) { alert('Fehler: ' + e.message) }
    setBusy(false)
  }
  const sw = (v) => <span style={{ width: 36, height: 20, borderRadius: 12, background: v ? '#22d3ee' : 'var(--border)', position: 'relative', flexShrink: 0, boxShadow: v ? '0 0 10px rgba(34,211,238,.45)' : 'none' }}><span style={{ position: 'absolute', top: 3, left: v ? 19 : 3, width: 14, height: 14, borderRadius: '50%', background: '#fff' }} /></span>
  return (
    <>
      <MB onClick={() => setAsk(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, ...(on ? { borderColor: '#22d3ee', background: 'rgba(34,211,238,.08)', boxShadow: '0 0 14px rgba(34,211,238,.2)' } : {}) }}>{sw(on)}Black Week</MB>
      {ask && (
        <div onClick={() => !busy && setAsk(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', display: 'grid', placeItems: 'center', padding: 16, zIndex: 100 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(440px,100%)', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 18, padding: 24, boxShadow: '0 30px 80px rgba(0,0,0,.6)' }}>
            <BWTag />
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 14 }}>{on ? `Angebot #${mId(o)} zurück auf normal?` : `Angebot #${mId(o)} auf Black Week umstellen?`}</div>
            <div style={{ marginTop: 14, background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', fontSize: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}><span>Bisher{on ? ' (Black Week 30%)' : ` (${o.disc_val || 20}%${+o.extra_disc_pct > 0 ? ' + Extra' : ''})`}</span><s>{mEur(cur)}</s></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontWeight: 800 }}><span style={{ color: on ? 'var(--text)' : '#22d3ee' }}>{on ? `Normal (${normDisc}%)` : 'Black Week (30%)'}</span><span>{mEur(next)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--border)', fontSize: 13, color: gain > 0 ? '#22c55e' : '#ef4444', fontWeight: 700 }}><span>Dein Gewinn ca. <span style={{ fontWeight: 400, color: 'var(--text-faint)' }}>(÷ 1,19 − Einkauf ca. {mEur(ek)})</span></span><span>{mEur(gain)}</span></div>
            </div>
            {canMail && <div onClick={() => setMail(!mail)} style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>{sw(mail)}<span>Mail "Dein Angebot jetzt mit 30%" an Kunden senden</span></div>}
            <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 10, lineHeight: '18px' }}>{on ? 'Der Checkout-Link wird automatisch angepasst. Ein Extra-Rabatt kommt nicht zurück.' : 'Der Checkout-Link wird automatisch angepasst. Ein laufender Extra-Rabatt fällt weg. Am Ende der Black Week wird das Angebot deaktiviert.'}</div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <MB onClick={() => setAsk(false)} style={{ flex: 1 }}>Abbrechen</MB>
              <MB kind="neon" onClick={() => !busy && go()} style={{ flex: 1 }}>{busy ? 'Wird umgestellt …' : on ? 'Zurückstellen' : 'Umstellen'}</MB>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function MDetail({ o, onEdit, onContact, onReview, onDiscount, onDiscReminder, onMail, onToggle, onDelete, onStatus, onReload }) {
  const p = calcPrices(o.base_price, o.disc_type, o.disc_val, o.vat_pct, o.extra_disc_pct)
  const colors = (o.colors || '').split(',').map(c => c.trim()).filter(Boolean)
  return (
    <div className="nf-mpad" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1400 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="nf-mtitle" style={{ fontSize: 30, fontWeight: 900 }}>#{mId(o)}</span>
            <span className="nf-msub" style={{ fontSize: 26, fontWeight: 600, color: 'var(--text-muted)' }}>{o.project}</span>
            <MAktiv o={o} />
            {o.black_week && <BWTag />}
            {o.mail_pause && <span style={{ fontSize: 12, fontWeight: 800, color: '#f59e0b', border: '1px solid #f59e0b88', background: '#f59e0b1a', borderRadius: 6, padding: '4px 9px', whiteSpace: 'nowrap' }}>✋ IN BEARBEITUNG</span>}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
            {o.offer_num && <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-muted)', background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 6, padding: '3px 8px' }}>Nr. {o.offer_num}</span>}
            <MDateTxt o={o} />
          </div>
        </div>
        <div className="nf-acts" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <MPause o={o} onReload={onReload} />
          <MBlackWeek o={o} onReload={onReload} />
          <div style={{ display: 'flex', gap: 8 }}>
          <MB onClick={onEdit}>✏️ Bearbeiten</MB>
          {NF_TEST_MODE && <MContactMenu o={o} onContact={onContact} onReview={onReview} onDiscount={onDiscount} onDiscReminder={onDiscReminder} onMail={onMail} />}
          <MB onClick={onToggle}>{o.published ? 'Deaktivieren' : 'Aktivieren'}</MB>
          <MB kind="del" onClick={onDelete} title="Löschen">🗑</MB>
          </div>
        </div>
      </div>

            <MTncBox o={o} />
      {o.mail_pause && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#f59e0b14', border: '1px solid #f59e0b77', color: '#fcd34d', borderRadius: 12, padding: '12px 14px', fontSize: 13 }}>
          <span style={{ fontSize: 20 }}>✋</span>
          <div><b>Angebot in Bearbeitung: es gehen keine Mails an {o.project || 'den Kunden'} raus.</b>
            <div style={{ color: '#d6b25e', marginTop: 3 }}>Wenn du fertig bist, Schalter wieder aus. Fällige Mails gehen dann frühestens 2 Std. später raus.</div></div>
        </div>
      )}
      {mIsRed(o) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#0a9bff1a', border: '1px solid #0a9bff55', color: '#3bb4ff', borderRadius: 12, padding: '10px 14px', fontSize: 13, fontWeight: 700 }}>
          🤖 {mDiscReminderDue(o) ? 'Rabatt-Erinnerung' : mReviewDue(o) ? 'Bewertungs-Mail' : o.status === 'recontacted' ? 'Rabatt-Mail' : 'Erinnerungs-Mail'} geht automatisch {mAutoWhen()} raus. Du musst nichts tun.
        </div>
      )}

      <div className="nf-g3" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 16 }}>
        <MCard title="Vorschau"><MGallery o={o} /><MVariants o={o} onReload={onReload} /></MCard>
        <MCard title="Konfiguration">
          <div style={{ marginBottom: 12 }}>
            <MKv k="Maße" v={o.width && o.height ? `${o.width} × ${o.height} cm${o.size_warning_enabled ? ' ⚠️' : ''}` : '–'} />
            <MKv k="Rückwandform" v={o.backplate || '–'} />
            <MKv k="Rückwandfarbe" v={o.backplate_color || '–'} />
            <MKv k="Verwendung" v={o.usage || '–'} />
          </div>
          <MLbl style={{ marginBottom: 6 }}>Farben</MLbl>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {colors.length === 0 && <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>–</span>}
            {colors.map(c => (
              <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 20, padding: '5px 12px', fontSize: 12, fontWeight: 600 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: colorDot(c), border: '1px solid rgba(0,0,0,.15)' }} />{c}
              </span>
            ))}
          </div>
        </MCard>
        <MCard title="Preis">
          <MKv k="Listenpreis (netto)" v={mEur(o.base_price)} />
          {p.discAmt > 0 && <MKv k={`Rabatt (${o.disc_type === 'pct' ? o.disc_val + '%' : mEur(o.disc_val)})`} v={'− ' + mEur(p.discAmt)} color="#22c55e" />}
          {p.extraAmt > 0 && <MKv k={`Extra-Rabatt (${o.extra_disc_pct}%)`} v={'− ' + mEur(p.extraAmt)} color="#22c55e" />}
          <MKv k="Netto nach Rabatt" v={mEur(p.net)} />
          <MKv k={`MwSt. (${o.vat_pct || 19}%)`} v={'+ ' + mEur(p.vatAmt)} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 12 }}>
            <span style={{ fontWeight: 800 }}>Gesamt</span>
            <span style={{ fontSize: 26, fontWeight: 900 }}>{o.final_price > 0 ? mEur(o.final_price) : '–'}</span>
          </div>
          <div style={{ marginTop: 14 }}>
            <MLbl>Status</MLbl>
            <select value={o.status || 'offer_sent'} onChange={e => onStatus(e.target.value)} style={{ fontSize: 13, padding: '10px 12px', borderRadius: 10, border: `1px solid ${mStatus(o.status).color}88`, background: 'var(--input-bg)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
              {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            {['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status) && <MPaid o={o} />}
          </div>
          <MInternalNote o={o} />
        </MCard>
      </div>

      <div className="nf-g3" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 16 }}>
        <MCard title="Links">
          <MLinkRow label="Angebotslink" url={mLink(o)} on={o.published} offText="Angebot deaktiviert – Link nicht erreichbar" />
          <MLinkRow label="Checkout-Link (Shopify)" url={o.checkout_url} on={true} offText="Nicht vorhanden" />
        </MCard>
        <MCard title="Verlauf"><MTimeline o={o} /></MCard>
        <MCard title="Kunde & Notiz">
          <MCustomer o={o} />
          <div style={{ marginTop: 14, fontSize: 13, lineHeight: 1.6, color: o.customer_note ? 'var(--text)' : 'var(--text-faint)', whiteSpace: 'pre-wrap' }}>{o.customer_note || 'Keine Notiz hinterlegt.'}</div>
        </MCard>
      </div>

      {['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status) && <MCard title="Bestellung & Versand"><MOrderInfo o={o} /></MCard>}
      {['confirmed', 'in_production', 'shipped', 'delivered'].includes(o.status) && <MCard title="Bestellstatus"><MOrderStatus o={o} onReload={onReload} /></MCard>}
    </div>
  )
}

function ManagePage({ offers, loadingOffers, loadOffers, setTab, theme, toggleTheme, onLogout, updateStatus, toggleOffer, deleteOffer, initialSel, initialStatus }) {
  const [q, setQ] = useState('')
  const [st, setSt] = useState(initialStatus || '')
  const [sel, setSel] = useState(initialSel || null)
  const [editing, setEditing] = useState(null)
  const [open, setOpen] = useState(!!initialSel)
  useEffect(() => { try { if (sel) sessionStorage.setItem('nf_sel', String(sel)); sessionStorage.setItem('nf_st', st || '') } catch {} }, [sel, st])

  const ql = q.toLowerCase()
  const list = offers.filter(o =>
    (!ql || (o.project || '').toLowerCase().includes(ql) || (o.customer_email || '').toLowerCase().includes(ql) || String(o.custom_id || '').includes(ql) || String(o.offer_num || '').toLowerCase().includes(ql)) &&
    (!st || o.status === st)
  )
  const o = list.find(x => String(x.id) === String(sel)) || list[0]
  const due = offers.filter(mIsRed).length
  const inp = { background: 'var(--input-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', fontSize: 13, fontFamily: 'inherit', outline: 'none', color: 'var(--text)', width: '100%' }

  async function contact(o) {
    if (!o.customer_email) { alert('Keine E-Mail hinterlegt. Bitte im Bearbeiten-Menü ergänzen.'); return }
    if (!confirm(`Erinnerungs-E-Mail an ${o.customer_email} senden?`)) return
    try {
      const res = await fetch('/api/recontact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: o.id, customerEmail: o.customer_email, customerName: o.project, offerLink: mLink(o), price: o.final_price, width: o.width, height: o.height, colors: o.colors }) })
      const data = await res.json()
      if (data.success) {
        await fetch(`/api/offers?id=${o.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recontacted_at: new Date().toISOString() }) }).catch(() => {})
        alert('✅ E-Mail gesendet & Status aktualisiert!'); loadOffers()
      } else { alert('Fehler: ' + data.error) }
    } catch (err) { alert('Fehler: ' + err.message) }
  }
    async function discount(o) {
    if (!o.customer_email) { alert('Keine E-Mail hinterlegt.'); return }
    const ex = parseFloat(o.extra_disc_pct) > 0 ? parseFloat(o.extra_disc_pct) : 10
    const np = calcPrices(o.base_price, o.disc_type, o.disc_val, o.vat_pct, ex)
    if (!confirm(`Rabatt-Mail an ${o.customer_email} senden?\n\nEs werden automatisch +${ex} % Extra-Rabatt eingetragen – im Angebot und im Shopify-Checkout.\nNeuer Preis: € ${np.total.toFixed(2)}\n\nDer Extra-Rabatt gilt 4 Tage und wird danach automatisch wieder entfernt.`)) return
    try {
      const res = await fetch('/api/discount', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: o.id, customerEmail: o.customer_email, customerName: o.project, offerLink: mLink(o) }) })
      const data = await res.json()
      if (data.success) { alert(`✅ Rabatt-Mail gesendet (${data.newPct === 'extra' ? '+ Extra-Rabatt' : data.newPct + ' % Rabatt'}).`); loadOffers() } else { alert('Fehler: ' + data.error) }
    } catch (err) { alert('Fehler: ' + err.message) }
  }

  async function discReminder(o) {
    if (!o.customer_email) { alert('Keine E-Mail hinterlegt.'); return }
    if (!confirm(`Rabatt-Erinnerung an ${o.customer_email} senden?\n\n„Dein Extra-Rabatt läuft morgen ab …“`)) return
    try {
      const res = await fetch('/api/discount-reminder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: o.id, offerLink: mLink(o), test: NF_TEST_MODE }) })
      const data = await res.json()
      if (data.success) { alert('✅ Rabatt-Erinnerung gesendet.'); loadOffers() } else { alert('Fehler: ' + data.error) }
    } catch (err) { alert('Fehler: ' + err.message) }
  }

  async function review(o) {
    if (!o.customer_email) { alert('Keine E-Mail hinterlegt.'); return }
    if (!confirm(`Bewertungsanfrage an ${o.customer_email} senden?`)) return
    try {
      const res = await fetch('/api/review-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerEmail: o.customer_email, customerName: o.project, offerId: o.id }) })
      const data = await res.json()
      if (data.success) {
        await fetch(`/api/offers?id=${o.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ review_email_sent_at: new Date().toISOString() }) }).catch(() => {})
        alert('✅ Bewertungsanfrage gesendet!'); loadOffers()
      } else { alert('Fehler: ' + data.error) }
    } catch (err) { alert('Fehler: ' + err.message) }
  }

  // Testmodus: jede Mail manuell an die Kunden-E-Mail des Angebots schicken
  async function testMail(o, type) {
    const names = { angebot: 'Angebots-Mail', produktion: 'Produktions-Mail', versand: 'Versand-Mail', heute: '„Heute kommt“-Mail' }
    if (!confirm(`TEST: ${names[type]} an ${o.customer_email} senden?`)) return
    try {
      let res
      if (type === 'angebot') {
        res = await fetch('/api/draft-order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          customerEmail: o.customer_email, customerName: o.project, offerNum: o.offer_num, finalPrice: o.final_price,
          width: o.width, height: o.height, colors: o.colors, delivery: o.delivery, offerLink: mLink(o), checkoutUrl: o.checkout_url,
          imageUrl: o.preview_image || null, discount: o.disc_type === 'pct' && parseFloat(o.disc_val) > 0 ? o.disc_val : null, variant: o.usage,
        }) })
      } else if (type === 'produktion') {
        res = await fetch('/api/order-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: o.id, delayMinutes: 0, force: true }) })
      } else {
        res = await fetch('/api/shipping-mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: o.id, type }) })
      }
      const data = await res.json()
      if (data.success) alert(`✅ ${names[type]} gesendet!`); else alert('Fehler: ' + data.error)
    } catch (err) { alert('Fehler: ' + err.message) }
  }

  return (
    <div className="nf-admin" data-theme={theme} style={{ position: 'fixed', inset: 0, background: 'var(--bg)', color: 'var(--text)', display: 'flex', flexDirection: 'column', fontFamily: '-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif' }}>
      <ThemeVars />
      <MCSS />
      {editing && <EditModal offer={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); loadOffers() }} />}

      <div className="nf-top" style={{ position: 'relative', background: 'var(--bg)', height: 68, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <style>{'.nf-logo{height:48px;width:auto;display:block}@media(max-width:899px){.nf-logo{height:42px}}'}</style><img className="nf-logo" src="/neonframe-logo.png" alt="NeonFrame" title="Zur Startseite" onClick={() => setTab('home')} style={{ cursor: 'pointer' }} />
          <div style={{ display: 'flex', gap: 4, padding: 4, border: '1px solid var(--border)', borderRadius: 12 }}>
          <button className="nf-segb" onClick={() => setTab('create')} style={{ padding: '7px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600, border: 'none', background: 'transparent', color: '#9ca3af', cursor: 'pointer', fontFamily: 'inherit' }}>Erstellen</button>
          <button style={{ position: 'relative', padding: '7px 16px', borderRadius: 8, fontSize: 13, fontWeight: 700, border: 'none', background: '#2a2d35', color: 'var(--text)', cursor: 'default', fontFamily: 'inherit' }}>
            Verwalten
            {due > 0 && <span style={{ position: 'absolute', top: -7, right: -9, background: '#dc2626', color: '#fff', borderRadius: 10, minWidth: 18, height: 18, fontSize: 10, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' }}>{due}</span>}
          </button>
          </div>
        </div>
        <HeadUser setTab={setTab} onLogout={onLogout} />
      </div>

      <div className="nf-mwrap" data-open={open ? '1' : '0'} style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        <div className="nf-mlist" style={{ width: 400, borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', background: 'var(--bg)', flexShrink: 0 }}>
          <div style={{ padding: 16, borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 800, fontSize: 18 }}>Alle Angebote <span style={{ fontSize: 13, color: 'var(--text-faint)', fontWeight: 500 }}>({offers.length})</span></span>
              <MB small onClick={loadOffers} title="Aktualisieren" style={{ width: 34, height: 34, padding: 0, display: 'grid', placeItems: 'center' }}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg></MB>
            </div>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Name, ID oder Angebotsnummer..." style={inp} />
            <select value={st} onChange={e => setSt(e.target.value)} style={{ ...inp, cursor: 'pointer', appearance: 'none', WebkitAppearance: 'none', paddingRight: 40, background: "var(--input-bg) url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%239ca3af' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\") no-repeat right 16px center" }}>
              <option value="">Alle Status</option>
              {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {loadingOffers && offers.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-faint)', fontSize: 13 }}>Wird geladen...</div>}
            {!loadingOffers && list.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-faint)', fontSize: 13 }}>Keine Angebote gefunden.</div>}
            {list.map(x => {
              const act = o && x.id === o.id
              const img = mImgs(x)[0]
              return (
                <div key={x.id} onClick={() => { setSel(x.id); setOpen(true) }} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid var(--border)', cursor: 'pointer', background: act ? '#23262d' : 'transparent', boxShadow: act ? 'inset 3px 0 0 #3aa8ff' : 'none' }}>
                  {img ? <img src={img} alt="" style={{ width: 48, height: 40, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }} /> : <div style={{ width: 48, height: 40, borderRadius: 8, background: 'var(--bg-alt)', flexShrink: 0 }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: mStatus(x.status).color, flexShrink: 0 }} />
                      <span style={{ fontWeight: 800 }}>#{mId(x)}</span>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.project}</span>
                      {x.black_week && <BWTag small />}
                      <span style={{ marginLeft: 'auto', fontWeight: 800, whiteSpace: 'nowrap' }}>{x.final_price > 0 ? mEur(x.final_price) : '–'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 4 }}>
                      <MDateTxt o={x} short />
                      {mBought(x) ? <MTncTag o={x} /> : x.mail_pause ? <span style={{ fontSize: 10.5, fontWeight: 800, color: '#f59e0b', border: '1px solid #f59e0b88', background: '#f59e0b1a', borderRadius: 6, padding: '2px 7px', whiteSpace: 'nowrap' }}>✋ IN BEARBEITUNG</span> : <span style={{ fontSize: 11, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{mStatus(x.status).label}</span>}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="nf-mdet" style={{ flex: 1, overflowY: 'auto' }}>
          <div className="nf-back" onClick={() => setOpen(false)} style={{ alignItems: 'center', gap: 8, padding: '12px 14px', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: 14, cursor: 'pointer', position: 'sticky', top: 0, background: 'var(--bg)', zIndex: 5 }}>← Alle Angebote</div>
          {o ? (
            <MDetail
              o={o}
              onEdit={() => setEditing(o)}
              onContact={() => contact(o)}
              onReview={() => review(o)}
              onDiscount={() => discount(o)}
              onDiscReminder={() => discReminder(o)}
              onMail={(t) => testMail(o, t)}
              onToggle={() => toggleOffer(o.id, o.published)}
              onDelete={() => deleteOffer(o.id)}
              onStatus={(v) => updateStatus(o.id, v)}
              onReload={loadOffers}
            />
          ) : <div style={{ padding: 40, color: 'var(--text-faint)' }}>Kein Angebot ausgewählt.</div>}
        </div>
      </div>
    </div>
  )
}
// =================== ENDE VERWALTEN ===================

// ===================== ERSTELLEN (Design) =====================
const C_NEON = '#60c8f0'
const cLbl = { fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.07em', display: 'block', marginBottom: 6 }
const cIn = { background: 'var(--input-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: '11px 13px', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit', outline: 'none', width: '100%', boxSizing: 'border-box' }
const cDrop = { border: '1px dashed var(--border)', borderRadius: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, background: 'var(--input-bg)', color: 'var(--text-muted)', fontSize: 13, transition: '.15s' }

function CCSS() {
  return <style>{`
    .nf-cb{transition:transform .15s,box-shadow .15s,filter .15s}
    .nf-cb:hover{transform:translateY(-1px);box-shadow:0 0 10px ${C_NEON}30;filter:brightness(1.05)}
        .nf-cb:active{transform:scale(.95);box-shadow:none;filter:none;transition:transform .05s}
    .nf-cin{transition:border-color .15s,box-shadow .15s}
    .nf-cin:focus{border-color:${C_NEON}!important;box-shadow:0 0 0 3px ${C_NEON}22}
    .nf-cdrop:hover{border-color:${C_NEON}!important}
  `}</style>
}

function CCard({ t, sub, children }) {
  return (
    <div style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 18, padding: 22 }}>
      {t && <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}><span style={{ fontSize: 15, fontWeight: 800 }}>{t}</span>{sub && <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{sub}</span>}</div>}
      {children}
    </div>
  )
}

function CSeg({ label, value, opts, onChange }) {
  return (
    <div>
      <label style={cLbl}>{label}</label>
      <div className="nf-seg" style={{ display: 'flex', gap: 4, background: 'var(--input-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 4 }}>
        {opts.map(o => {
          const v = typeof o === 'string' ? o : o.value
          const l = typeof o === 'string' ? o : o.label
          const act = value === v
          return <button key={v} type="button" onClick={() => onChange(v)} style={{ flex: 1, padding: '8px 6px', borderRadius: 7, border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: act ? C_NEON : 'transparent', color: act ? '#0a0a0a' : 'var(--text-muted)', boxShadow: act ? `0 0 12px ${C_NEON}66` : 'none' }}>{l}</button>
        })}
      </div>
    </div>
  )
}
// =================== ENDE ERSTELLEN (Design) ===================

// ===================== ERSTELLEN (neu: Studio-Layout) =====================
function NPCSS() {
  return <style>{`
    .np-grid{display:grid;grid-template-columns:420px minmax(0,1fr);gap:22px;max-width:1300px;margin:0 auto;padding:26px 24px 30px}
    .np-left{position:sticky;top:84px;align-self:start;display:flex;flex-direction:column;gap:12px}
    .np-card{background:var(--panel);border:1px solid var(--border);border-radius:18px;padding:18px}
    .np-ttl{font-weight:800;font-size:15px;margin-bottom:12px;display:flex;align-items:center;gap:8px}
    .np-num{width:22px;height:22px;border-radius:50%;background:${C_NEON}26;color:${C_NEON};font-size:12px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
    .np-r3{display:grid;grid-template-columns:1fr 1fr 1.2fr;gap:12px}
    .np-r2{display:grid;grid-template-columns:1fr 1.4fr;gap:12px}
    .np-seg3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-top:14px}
    .np-slot{position:relative;aspect-ratio:16/9;border-radius:14px;overflow:hidden;background:var(--input-bg)}
    .np-slot img{width:100%;height:100%;object-fit:cover;display:block}
    .np-slot .np-ov{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:6px;background:rgba(0,0,0,.45);opacity:0;transition:.15s}
    .np-slot:hover .np-ov{opacity:1}
    .np-ov button{background:rgba(255,255,255,.9);border:none;border-radius:6px;padding:4px 9px;cursor:pointer;font-size:13px}
    .np-empty{border:1px dashed var(--border);display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--text-faint);font-size:12px;font-weight:600;cursor:pointer}
    .np-empty:hover{border-color:${C_NEON};color:${C_NEON}}
    .np-badge{position:absolute;left:8px;top:8px;background:rgba(0,0,0,.6);color:#fff;font-size:11px;font-weight:800;padding:2px 8px;border-radius:7px}
    .np-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:20px;border:1px solid var(--border);font-size:12px;font-weight:600;color:var(--text);background:var(--input-bg);cursor:pointer;font-family:inherit}
    .np-sbtn{cursor:pointer;font-size:12px;font-weight:700;color:${C_NEON};border:1px solid ${C_NEON}88;border-radius:8px;padding:5px 9px;background:transparent;font-family:inherit;white-space:nowrap}
    .np-sbtn:disabled{opacity:.35;cursor:not-allowed}
    .np-bar{position:sticky;bottom:0;z-index:40;background:color-mix(in srgb,var(--panel) 94%,transparent);backdrop-filter:blur(8px);border-top:1px solid var(--border);padding:12px 24px}
    .np-bar-in{max-width:1300px;margin:0 auto;display:flex;align-items:center;gap:18px}
    .np-price{font-size:28px;font-weight:900;white-space:nowrap}
    .np-more{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border:1px dashed var(--border);border-radius:14px;color:var(--text-muted);font-weight:600;cursor:pointer;background:transparent;width:100%;font-family:inherit;font-size:14px;text-align:left}
    .np-spin{width:54px;height:54px;border-radius:50%;border:4px solid ${C_NEON}33;border-top-color:${C_NEON};animation:npspin 1s linear infinite;margin:6px auto 0}
    @keyframes npspin{to{transform:rotate(360deg)}}
    .np-only-m{display:none}
    @media (max-width: 900px){
      .np-grid{grid-template-columns:minmax(0,1fr);padding:14px 12px 20px;gap:14px}
      .np-left{position:static}
      .np-r3{grid-template-columns:1fr 1fr}
      .np-r3 > :last-child{grid-column:1 / 3}
      .np-r2,.np-seg3{grid-template-columns:minmax(0,1fr)}
      .np-bar{padding:10px 12px}
      .np-only-d{display:none !important}
      .np-only-m{display:block}
      .np-price{font-size:22px}
    }
  `}</style>
}

const npNum = (v) => { const t = String(v ?? '').trim(); return (t.includes(',') ? parseFloat(t.replace(/\./g, '').replace(',', '.')) : parseFloat(t)) || 0 }
const npEur = (n) => (Math.round(n * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'

// Bilder: 3 Stück im 16:9-Format + kleines Checkout-Bild (1:1)
function NPImages({ imgSrcs, setImgSrcs, checkoutImg, setCheckoutImg }) {
  const [crop, setCrop] = useState(null)
  const fill = (files) => {
    Promise.all(Array.from(files).map(f => compressImage(f))).then(list => setImgSrcs(prev => {
      const n = [prev[0] || null, prev[1] || null, prev[2] || null]
      for (const d of list) { const i = n.findIndex(x => !x); if (i < 0) break; n[i] = d }
      while (n.length && !n[n.length - 1]) n.pop()
      return n
    })).catch(err => alert('Bild konnte nicht verarbeitet werden: ' + err.message))
  }
  const swap = (a, b) => setImgSrcs(prev => { const n = [prev[0] || null, prev[1] || null, prev[2] || null]; [n[a], n[b]] = [n[b], n[a]]; while (n.length && !n[n.length - 1]) n.pop(); return n })
  const del = (i) => setImgSrcs(prev => { const n = [prev[0] || null, prev[1] || null, prev[2] || null]; n[i] = null; while (n.length && !n[n.length - 1]) n.pop(); return n })
  const slot = (i) => {
    const src = imgSrcs[i]
    if (!src) return (
      <label key={i} className="np-slot np-empty" htmlFor="np-img-upload">
        <span style={{ fontSize: 22, lineHeight: 1 }}>+</span>Bild {i + 1}
      </label>
    )
    return (
      <div key={i} className="np-slot">
        <img src={src} alt="" />
        <span className="np-badge">{i + 1}</span>
        <div className="np-ov">
          {i > 0 && <button type="button" onClick={() => swap(i, i - 1)}>←</button>}
          <button type="button" onClick={() => del(i)} style={{ background: 'rgba(220,38,38,.92)', color: '#fff' }}>✕</button>
          {i < 2 && <button type="button" onClick={() => swap(i, i + 1)}>→</button>}
        </div>
      </div>
    )
  }
  return (
    <>
      <input id="np-img-upload" type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={e => { fill(e.target.files); e.target.value = '' }} />
      {slot(0)}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>{slot(1)}{slot(2)}</div>
      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: -4 }}>3 Bilder · 16:9 · Bild 1 ist das Hauptbild</div>
      <div className="np-card" style={{ padding: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
        <label htmlFor="np-checkout-upload" style={{ width: 84, height: 84, borderRadius: 12, overflow: 'hidden', flexShrink: 0, cursor: 'pointer', background: '#0a0a0a', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)', position: 'relative' }}>
          {checkoutImg ? <img src={checkoutImg} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : imgSrcs[1] ? <><img src={imgSrcs[1]} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', opacity: .55 }} /><span style={{ position: 'absolute', bottom: 4, fontSize: 9.5, fontWeight: 800, color: '#fff', background: 'rgba(0,0,0,.6)', padding: '1px 6px', borderRadius: 6 }}>AUTO</span></>
            : <span style={{ fontSize: 26 }}>🛒</span>}
        </label>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 13.5 }}>Checkout-Bild <span style={{ color: 'var(--text-faint)', fontWeight: 600 }}>1:1</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            <label htmlFor="np-checkout-upload" className="np-sbtn">⬆ Hochladen</label>
            <button type="button" className="np-sbtn" disabled={!imgSrcs[0]} onClick={() => setCrop(imgSrcs[0])}>✂ Aus Bild 1</button>
            <button type="button" className="np-sbtn" disabled={!imgSrcs[1]} onClick={() => setCrop(imgSrcs[1])}>✂ Aus Bild 2</button>
            {checkoutImg && <button type="button" className="np-sbtn" onClick={() => setCheckoutImg(null)} style={{ color: '#ef4444', borderColor: '#ef444466' }}>✕</button>}
          </div>
          {!checkoutImg && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>Ohne eigenes Bild wird Bild 2 genommen.</div>}
        </div>
        <input id="np-checkout-upload" type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (f) compressImage(f).then(setCheckoutImg).catch(err => alert('Bild konnte nicht verarbeitet werden: ' + err.message))
        }} />
      </div>
      {crop && <CropModal src={crop} onClose={() => setCrop(null)} onDone={d => { setCheckoutImg(d); setCrop(null) }} />}
    </>
  )
}

// Popup: Bestätigen -> Wird veröffentlicht -> Fertig
function NPPublishModal({ info, onClose, onPublish, onNew, onOpen }) {
  const [stage, setStage] = useState('confirm')
  const [step, setStep] = useState(0)
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const steps = ['Bilder hochladen', 'Angebotsseite erstellen', 'Shopify-Checkout erstellen', info.email ? `Mail an ${info.name || 'Kunden'}` : 'Abschluss']
  async function go() {
    setStage('run'); setStep(0); setErr('')
    try { const r = await onPublish(i => setStep(i)); setRes(r); setStage('done') }
    catch (e) { setErr(e.message || 'Fehler'); setStage('confirm') }
  }
  const row = (l, v, st) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: '1px dashed var(--border)', fontSize: 14, ...st }}><span style={{ color: 'var(--text-muted)' }}>{l}</span><span style={{ fontWeight: 700, textAlign: 'right', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{v}</span></div>
  const btn = { flex: 1, borderRadius: 12, padding: '12px 14px', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
  const busy = stage === 'run'
  return (
    <div onClick={() => !busy && stage !== 'done' && onClose()} style={{ position: 'fixed', inset: 0, background: 'rgba(3,6,12,.72)', display: 'grid', placeItems: 'center', padding: 16, zIndex: 10000 }}>
      <div onClick={e => e.stopPropagation()} style={{ width: 'min(440px,100%)', background: 'var(--panel)', border: `1px solid ${C_NEON}55`, borderRadius: 22, padding: 24, boxShadow: `0 30px 80px rgba(0,0,0,.6),0 0 40px ${C_NEON}1f`, color: 'var(--text)' }}>
        {stage === 'confirm' && <>
          <div style={{ fontSize: 20, fontWeight: 800 }}>Angebot veröffentlichen?</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>Bitte kurz prüfen.</div>
          <div style={{ marginTop: 14 }}>
            {row('Kunde', info.name || '–')}
            {row('Schild', info.size || '–')}
            {row('Preis', <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{info.bw && <BWTag small />}{info.list > info.total + 0.01 && <s style={{ color: 'var(--text-faint)', fontWeight: 400, fontSize: 12 }}>{npEur(info.list)}</s>}{npEur(info.total)}</span>)}
            {info.gain != null && row('Dein Gewinn ca.', npEur(info.gain), { color: info.gain > 0 ? '#22c55e' : '#ef4444', borderBottom: 0 })}
          </div>
          <div style={{ marginTop: 12, background: `${C_NEON}14`, border: `1px solid ${C_NEON}4d`, borderRadius: 12, padding: 12, fontSize: 12.5, lineHeight: 1.7 }}>
            {info.email ? <div>✉️ {info.name || 'Der Kunde'} bekommt <b>sofort</b> die Angebots-Mail an <b>{info.email}</b></div> : <div style={{ color: '#f59e0b' }}>⚠️ Keine E-Mail eingetragen: es wird <b>keine</b> Mail verschickt.</div>}
            <div>🛒 Der Shopify-Checkout wird automatisch erstellt</div>
            {info.bw && info.email && <div>⏰ Black-Week-Erinnerung kommt automatisch nach 24 Std.</div>}
          </div>
          {info.missing.length > 0 && <div style={{ marginTop: 12, background: '#ef44441a', border: '1px solid #ef444455', color: '#ef4444', borderRadius: 12, padding: '10px 12px', fontSize: 12.5 }}>Es fehlt noch: <b>{info.missing.join(', ')}</b></div>}
          {err && <div style={{ marginTop: 12, background: '#ef44441a', border: '1px solid #ef444455', color: '#ef4444', borderRadius: 12, padding: '10px 12px', fontSize: 12.5 }}>Fehler: {err}</div>}
          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button onClick={onClose} style={{ ...btn, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)' }}>Abbrechen</button>
            <button disabled={info.missing.length > 0} onClick={go} style={{ ...btn, border: 'none', background: C_NEON, color: '#04101f', opacity: info.missing.length ? .4 : 1, cursor: info.missing.length ? 'not-allowed' : 'pointer' }}>🚀 Veröffentlichen</button>
          </div>
        </>}
        {stage === 'run' && <div style={{ textAlign: 'center' }}>
          <div className="np-spin" />
          <div style={{ fontSize: 19, fontWeight: 800, marginTop: 16 }}>Wird veröffentlicht …</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>Bitte Fenster offen lassen.</div>
          <div style={{ textAlign: 'left', margin: '18px auto 6px', width: 'fit-content', fontSize: 13.5, lineHeight: 2.1 }}>
            {steps.map((s, i) => <div key={i} style={{ color: i < step ? '#22c55e' : i === step ? C_NEON : 'var(--text-faint)', fontWeight: i === step ? 700 : 500 }}>{i < step ? '✓' : i === step ? '◌' : '○'}&nbsp; {s}{i === step ? ' …' : ''}</div>)}
          </div>
          <div style={{ height: 6, borderRadius: 6, background: 'var(--input-bg)', overflow: 'hidden', marginTop: 10 }}><div style={{ height: '100%', width: `${Math.round(step / steps.length * 100)}%`, background: C_NEON, transition: 'width .4s' }} /></div>
        </div>}
        {stage === 'done' && res && <div style={{ textAlign: 'center' }}>
          <div style={{ width: 58, height: 58, borderRadius: '50%', background: '#22c55e22', color: '#22c55e', fontSize: 30, display: 'grid', placeItems: 'center', margin: '4px auto 0' }}>✓</div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 12 }}>Angebot ist raus!</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{res.mailTo ? `Mail an ${res.mailTo} gesendet.` : 'Es wurde keine Mail verschickt.'}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14, background: 'var(--input-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 8, alignItems: 'center' }}>
            <input readOnly value={res.link} style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', color: '#22c55e', fontSize: 12, fontFamily: 'monospace' }} />
            <button onClick={() => { navigator.clipboard.writeText(res.link).catch(() => {}); setCopied(true) }} className="np-sbtn">{copied ? '✓ Kopiert' : 'Kopieren'}</button>
          </div>
          {res.warnings?.length > 0 && <div style={{ marginTop: 10, textAlign: 'left', background: '#f59e0b1a', border: '1px solid #f59e0b55', color: '#f59e0b', borderRadius: 10, padding: '8px 12px', fontSize: 12.5 }}>{res.warnings.map((w, i) => <div key={i}>⚠️ {w}</div>)}</div>}
          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button onClick={onNew} style={{ ...btn, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)' }}>Neues Angebot</button>
            <button onClick={() => onOpen(res.dbId)} style={{ ...btn, border: 'none', background: C_NEON, color: '#04101f' }}>Zum Angebot</button>
          </div>
        </div>}
      </div>
    </div>
  )
}

// Abgleich Kundenanfrage ↔ TNC (nur bei „Angebot erstellen“)
const kNorm = (s) => String(s || '').trim().toLowerCase().replace(/^cold white$/, 'white')
const kCols = (s) => [...new Set(String(s || '').split(',').map(x => x.trim()).filter(Boolean))]
const kPlate = (v) => !String(v || '').trim() ? '' : /ohne/i.test(v) ? 'Ohne' : /quadrat|recht/i.test(v) ? 'Quadratisch' : 'Ausgeschnitten'
const kPlateCol = (v) => !String(v || '').trim() ? '' : /schwarz|black/i.test(v) ? 'Schwarz' : /wei(ß|ss)|white/i.test(v) ? 'Weiß' : /transp|klar|clear/i.test(v) ? 'Transparent' : String(v).trim()
const kUse = (v) => !String(v || '').trim() ? '' : /au(ß|ss)en|draussen|ip65/i.test(v) ? 'Außen IP65' : 'Innen'
function KAbgleich({ req, f, selects }) {
  const [open, setOpen] = useState(false)
  const [big, setBig] = useState(false)
  const rows = []
  // Breite: Kunde gibt nur die Breite an, ±2 cm zählt als gleich
  const kw = parseFloat(String(req.width).replace(',', '.')), tw = parseFloat(String(f.w).replace(',', '.'))
  if (req.width) rows.push({ k: 'Breite', a: kw ? `${kw} cm` : req.width, b: tw ? `${tw}${f.h ? ' × ' + f.h : ''} cm` : '–', ok: !kw || (tw && Math.abs(kw - tw) <= 2), short: kw ? `Kunde ${kw} cm, TNC ${tw || '–'} cm` : '' })
  // Farben: bei Text der Kundenwunsch, bei Logos die Farben, die an TNC gesendet wurden (Anna)
  const logo = req.kind === 'logo'
  const kc = kCols(logo ? (req.sentColors || (req.suggest || []).join(', ')) : req.customerColors), tc = kCols(f.color)
  if (kc.length) {
    const kn = kc.map(kNorm), tn = tc.map(kNorm)
    const add = tc.filter(c => !kn.includes(kNorm(c))), miss = kc.filter(c => !tn.includes(kNorm(c)))
    rows.push({ k: logo ? 'Farben (Anna)' : 'Farben', a: kc.join(', '), b: tc.length ? tc.map(c => add.includes(c) ? <b key={c} style={{ color: '#f59e0b' }}>{c} (neu)</b> : c).reduce((x, y) => [x, ', ', y]) : '–', ok: !add.length && !miss.length, short: [add.length ? '+ ' + add.join(', ') : '', miss.length ? 'fehlt: ' + miss.join(', ') : ''].filter(Boolean).join(' · ') })
  }
  const one = (k, a, b) => { if (a) rows.push({ k, a, b: b || '–', ok: a === b, short: `Kunde ${a}, TNC ${b || '–'}` }) }
  one('Rückwand', kPlate(req.backplate), selects.backplate)
  one('Rückwandfarbe', kPlateCol(req.backplateColor), selects.backplate_color)
  one('Ausführung', kUse(req.usage), selects.usage)
  if (!rows.length) return null
  const bad = rows.filter(r => !r.ok)
  const good = !bad.length
  const c = good ? '#22c55e' : '#f59e0b'
  const file = req.logo || req.preview // Datei, die an TNC ging
  const td = { padding: '7px 6px', verticalAlign: 'middle' }
  return (
    <div style={{ border: `1px solid ${c}66`, background: good ? '#22c55e14' : '#f59e0b17', borderRadius: 14, padding: '12px 14px' }}>
      <div onClick={() => setOpen(o => !o)} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
        <span style={{ fontSize: 17, color: c }}>{good ? '✓' : '⚠'}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 14, color: good ? c : 'var(--text)' }}>{good ? 'Passt zur Kundenanfrage' : `${bad.length} ${bad.length === 1 ? 'Abweichung' : 'Abweichungen'} zur Kundenanfrage`}</b>
          {!good && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>{bad.map(r => `${r.k}: ${r.short}`).join(' · ')}</div>}
        </div>
        <span style={{ fontSize: 12.5, color: C_NEON, textDecoration: 'underline', whiteSpace: 'nowrap' }}>{open ? 'Zuklappen' : 'Details'}</span>
      </div>
      {open && <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: 13 }}>
        <thead><tr>{['', 'Kunde', 'TNC', ''].map((h, i) => <th key={i} style={{ textAlign: 'left', fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', padding: '4px 6px' }}>{h}</th>)}</tr></thead>
        <tbody>
          {file && <tr style={{ borderTop: '1px solid var(--border)' }}>
            <td style={{ ...td, color: 'var(--text-muted)' }}>Datei</td>
            <td style={td} colSpan={3}><img src={file} alt="Kundendatei" title="Groß anzeigen" onClick={() => setBig(true)} style={{ width: 56, height: 56, objectFit: 'contain', background: '#0b0c10', border: '1px solid var(--border)', borderRadius: 8, cursor: 'zoom-in', display: 'block' }} /></td>
          </tr>}
          {rows.map(r => <tr key={r.k} style={{ borderTop: '1px solid var(--border)' }}>
            <td style={{ ...td, color: 'var(--text-muted)' }}>{r.k}</td><td style={td}>{r.a}</td>
            <td style={{ ...td, ...(r.ok || r.k.startsWith('Farben') ? {} : { color: '#f59e0b', fontWeight: 700 }) }}>{r.b}</td>
            <td style={{ ...td, color: r.ok ? '#22c55e' : '#f59e0b', fontWeight: 800 }}>{r.ok ? '✓' : '⚠'}</td></tr>)}
        </tbody>
      </table>}
      {big && file && <KZoom src={file} onClose={() => setBig(false)} />}
    </div>
  )
}

// Vollbild mit Zoom (Original-Größe, + / − / Mausrad)
function KZoom({ src, onClose }) {
  const [z, setZ] = useState(1)
  const zoom = (d) => setZ(v => Math.min(8, Math.max(0.1, Math.round((v * d) * 100) / 100)))
  const b = { background: '#ffffff1a', border: '1px solid #ffffff33', color: '#fff', borderRadius: 10, minWidth: 42, height: 40, fontSize: 18, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', padding: '0 10px' }
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10001, background: 'rgba(0,0,0,.92)', overflow: 'auto' }} onWheel={e => { e.preventDefault?.(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15) }}>
      <div style={{ minWidth: '100%', minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 70, boxSizing: 'border-box' }}>
        <img src={src} alt="" onClick={e => e.stopPropagation()} style={{ maxWidth: '88vw', maxHeight: '78vh', transform: `scale(${z})`, transformOrigin: 'center', transition: 'transform .12s', background: '#fff1', borderRadius: 6 }} />
      </div>
      <div onClick={e => e.stopPropagation()} style={{ position: 'fixed', top: 20, right: 44, display: 'flex', gap: 8, alignItems: 'center' }}>
        <button style={b} onClick={() => zoom(1 / 1.25)}>−</button>
        <button style={{ ...b, fontSize: 13 }} onClick={() => setZ(1)}>{Math.round(z * 100)}%</button>
        <button style={b} onClick={() => zoom(1.25)}>+</button>
        <a href={src} target="_blank" rel="noreferrer" style={{ ...b, fontSize: 13, display: 'flex', alignItems: 'center', textDecoration: 'none' }}>↗ Öffnen</a>
        <button style={b} onClick={onClose}>✕</button>
      </div>
    </div>
  )
}

// „Alle TNC-Bilder“: aus allen Bildern von TNC Bild 1 oder Bild 2 wählen
function TncPicker({ f, setImgSrcs }) {
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState(null)
  const [busy, setBusy] = useState(false)
  const list = (f.tncImages || []).map((x, i, a) => ({ ...x, label: x.kind === 'real' ? '3D-Vorschau' : (x.name || `Design ${a.slice(0, i + 1).filter(y => y.kind !== 'real').length}`) }))
  if (!list.length) return null
  const cur = f.tncCur || []
  const px = (u) => '/api/tnc-image?url=' + encodeURIComponent(u)
  async function take(slot) {
    if (!sel) return
    setBusy(true)
    try {
      const img = await compressImage(await (await fetch(px(sel))).blob())
      setImgSrcs(prev => { const n = [...(prev || [])]; while (n.length < 3) n.push(null); n[slot] = img; return n })
      const c = [...cur]; c[slot] = sel; f.tncCur = c
      setOpen(false); setSel(null)
    } catch (e) { alert('Bild konnte nicht geladen werden: ' + e.message) }
    setBusy(false)
  }
  const small = typeof window !== 'undefined' && window.innerWidth < 700
  const pb = { flex: 1, background: C_NEON, color: '#04101f', border: 'none', borderRadius: 10, padding: 12, fontWeight: 800, fontSize: 14, cursor: sel && !busy ? 'pointer' : 'not-allowed', opacity: sel && !busy ? 1 : .5, fontFamily: 'inherit' }
  return (
    <>
      <div style={{ textAlign: 'right', marginTop: -4 }}><span onClick={() => setOpen(true)} style={{ color: C_NEON, fontSize: 13, textDecoration: 'underline', cursor: 'pointer' }}>🖼 Alle TNC-Bilder ({list.length})</span></div>
      {open && <div onClick={() => !busy && setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: small ? 'flex-end' : 'center', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()} style={{ background: '#15171d', color: '#f1f2f5', border: '1px solid #2a2d36', width: small ? '100%' : 660, maxHeight: '86vh', overflowY: 'auto', borderRadius: small ? '18px 18px 0 0' : 16, padding: small ? '12px 14px 16px' : 18, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <b style={{ fontSize: 15 }}>Alle Bilder von TNC</b>
            <span onClick={() => setOpen(false)} style={{ color: '#8a8f9c', fontSize: 18, cursor: 'pointer', padding: '0 4px' }}>✕</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: small ? '1fr 1fr' : 'repeat(3, 1fr)', gap: 10 }}>
            {list.map(x => {
              const on = sel === x.url, now = cur.indexOf(x.url)
              return (
                <div key={x.url} onClick={() => setSel(x.url)} style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', cursor: 'pointer', background: '#000', border: `2px solid ${on ? '#22c55e' : '#2a2d36'}`, boxShadow: on ? '0 0 0 3px rgba(34,197,94,.25)' : 'none' }}>
                  <img src={px(x.url)} alt="" style={{ width: '100%', height: small ? 92 : 110, objectFit: 'cover', display: 'block' }} />
                  {on && <span style={{ position: 'absolute', right: 6, top: 6, width: 20, height: 20, borderRadius: '50%', background: '#22c55e', color: '#fff', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✓</span>}
                  <div style={{ padding: '5px 8px', fontSize: 11.5, color: '#c9ccd4', background: '#0b0c10' }}>{x.label}{now >= 0 && <b style={{ color: '#e8b130' }}> · jetzt Bild {now + 1}</b>}</div>
                </div>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button disabled={!sel || busy} onClick={() => take(0)} style={pb}>{busy ? '⏳' : 'Als Bild 1 nehmen'}</button>
            <button disabled={!sel || busy} onClick={() => take(1)} style={pb}>{busy ? '⏳' : 'Als Bild 2 nehmen'}</button>
          </div>
        </div>
      </div>}
    </>
  )
}

function KAbgleichAlt({ req, f, selects }) {
  const [open, setOpen] = useState(false)
  const rows = []
  // Breite: Kunde gibt nur die Breite an, ±2 cm zählt als gleich
  const kw = parseFloat(String(req.width).replace(',', '.')), tw = parseFloat(String(f.w).replace(',', '.'))
  if (req.width) rows.push({ k: 'Breite', a: kw ? `${kw} cm` : req.width, b: tw ? `${tw}${f.h ? ' × ' + f.h : ''} cm` : '–', ok: !kw || (tw && Math.abs(kw - tw) <= 2), short: kw ? `Kunde ${kw} cm, TNC ${tw || '–'} cm` : '' })
  // Farben: Kundenwunsch, bei Logos die Farben, die an TNC gesendet wurden (Anna)
  const kc = kCols(req.customerColors || req.sentColors || (req.suggest || []).join(', ')), tc = kCols(f.color)
  if (kc.length) {
    const kn = kc.map(kNorm), tn = tc.map(kNorm)
    const add = tc.filter(c => !kn.includes(kNorm(c))), miss = kc.filter(c => !tn.includes(kNorm(c)))
    rows.push({ k: req.customerColors ? 'Farben' : 'Farben (Anna)', a: kc.join(', '), b: tc.length ? tc.map(c => add.includes(c) ? <b key={c} style={{ color: '#f59e0b' }}>{c} (neu)</b> : c).reduce((x, y) => [x, ', ', y]) : '–', ok: !add.length && !miss.length, short: [add.length ? '+ ' + add.join(', ') : '', miss.length ? 'fehlt: ' + miss.join(', ') : ''].filter(Boolean).join(' · ') })
  }
  const one = (k, a, b) => { if (a) rows.push({ k, a, b: b || '–', ok: a === b, short: `Kunde ${a}, TNC ${b || '–'}` }) }
  one('Rückwand', kPlate(req.backplate), selects.backplate)
  one('Rückwandfarbe', kPlateCol(req.backplateColor), selects.backplate_color)
  one('Ausführung', kUse(req.usage), selects.usage)
  if (!rows.length) return null
  const bad = rows.filter(r => !r.ok)
  const good = !bad.length
  const c = good ? '#22c55e' : '#f59e0b'
  return (
    <div style={{ border: `1px solid ${c}66`, background: good ? '#22c55e14' : '#f59e0b17', borderRadius: 14, padding: '12px 14px' }}>
      <div onClick={() => setOpen(o => !o)} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
        <span style={{ fontSize: 17, color: c }}>{good ? '✓' : '⚠'}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 14, color: good ? c : 'var(--text)' }}>{good ? 'Passt zur Kundenanfrage' : `${bad.length} ${bad.length === 1 ? 'Abweichung' : 'Abweichungen'} zur Kundenanfrage`}</b>
          {!good && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>{bad.map(r => `${r.k}: ${r.short}`).join(' · ')}</div>}
        </div>
        <span style={{ fontSize: 12.5, color: C_NEON, textDecoration: 'underline', whiteSpace: 'nowrap' }}>{open ? 'Zuklappen' : 'Details'}</span>
      </div>
      {open && <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: 13 }}>
        <thead><tr>{['', 'Kunde', 'TNC', ''].map((h, i) => <th key={i} style={{ textAlign: 'left', fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', padding: '4px 6px' }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.k} style={{ borderTop: '1px solid var(--border)' }}>
          <td style={{ padding: '7px 6px', color: 'var(--text-muted)' }}>{r.k}</td><td style={{ padding: '7px 6px' }}>{r.a}</td><td style={{ padding: '7px 6px' }}>{r.b}</td>
          <td style={{ padding: '7px 6px', color: r.ok ? '#22c55e' : '#f59e0b', fontWeight: 800 }}>{r.ok ? '✓' : '⚠'}</td></tr>)}</tbody>
      </table>}
    </div>
  )
}

function CreatePage(p) {
  const { fRef, formKey, updText, updSelect, selects, toggleColor, imgSrcs, setImgSrcs, checkoutImg, setCheckoutImg,
    tncLink, setTncLink, handleTNC, parseStatus, handlePDF, resetForm, origVk, setOrigVk, endPrice, setEndPrice, mk, markup, bwNew,
    sizeRows, setSizeRows, priceInputs, updPrice, prices, openPreview, previewLoading, showPreviewModal, setShowPreviewModal,
    publish, offers, setTab, theme, toggleTheme, onLogout, onOpenOffer } = p
  const [showSizes, setShowSizes] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const [allColors, setAllColors] = useState(false)
  const [ask, setAsk] = useState(false)
  const f = fRef.current
  // Kundenanfrage (Einkauf) zur geladenen TNC-Nummer für den Abgleich
  const [kReq, setKReq] = useState(null)
  useEffect(() => {
    const n = String(fRef.current.num || '').trim()
    setKReq(null); if (!/^\d{6,}$/.test(n)) return
    fetch('/api/einkauf?tnc=' + n).then(r => r.json()).then(d => setKReq(d?.req || null)).catch(() => {})
  }, [formKey])
  const vk = npNum(origVk)
  const vat = 1 + (parseFloat(priceInputs.vat) || 19) / 100
  const gain = vk > 0 && prices.total > 0 ? prices.total / vat - vk / 1.35 : null
  const loading = parseStatus?.type === 'loading'

  const selColors = f.color.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  const shownColors = allColors ? COLOR_OPTIONS : COLOR_OPTIONS.filter((c, i) => i < 8 || selColors.includes(c.toLowerCase()))
  const extraColors = COLOR_OPTIONS.length - shownColors.length

  const sz = cleanSizeRows(sizeRows) || []
  const allW = [npNum(f.w), ...sz.map(r => r.w)].filter(Boolean)
  const pays = sz.map(r => r.vk * mk)
  const sizeSum = sz.length ? `${sz.length + 1} Größen · ${Math.min(...allW)} bis ${Math.max(...allW)} cm · bis ${npEur(Math.max(...pays))}` : 'Nur eine feste Größe'

  const missing = []
  if (!String(f.project || '').trim()) missing.push('Kundenname')
  if (!(prices.total > 0)) missing.push('Preis')
  if (!imgSrcs[0]) missing.push('Bild 1')
  const info = { name: f.project, email: f.customerEmail, size: f.w && f.h ? `${f.w} × ${f.h} cm` : '', total: prices.total, list: prices.rrp, bw: bwNew, gain, missing }

  const red = offers.filter(mIsRed).length
  const seg = (v) => ({ value: v, label: v })
  return (
    <div className="nf-admin" data-theme={theme} style={{ position: 'fixed', inset: 0, overflowY: 'auto', background: 'var(--bg)', color: 'var(--text)', fontFamily: '-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif' }}>
      <ThemeVars /><CCSS /><NPCSS />
      {showPreviewModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 9999, display: 'flex', flexDirection: 'column' }}>
          <div style={{ background: 'var(--panel)', borderBottom: '1px solid var(--border)', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
            <span style={{ fontWeight: 700, fontSize: 15 }}>👁 Vorschau</span>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setShowPreviewModal(null)} style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>✕ Schließen</button>
              <button onClick={() => { setShowPreviewModal(null); setAsk(true) }} style={{ background: C_NEON, color: '#0a0a0a', border: 'none', borderRadius: 8, padding: '8px 20px', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>🚀 Veröffentlichen</button>
            </div>
          </div>
          <iframe src={showPreviewModal} style={{ flex: 1, border: 'none', width: '100%', background: '#fff' }} title="Vorschau" />
        </div>
      )}
      {ask && <NPPublishModal info={info} onClose={() => setAsk(false)} onPublish={publish} onNew={() => { setAsk(false); resetForm(); setTncLink('') }} onOpen={(id) => { setAsk(false); resetForm(); setTncLink(''); onOpenOffer(id) }} />}

      <div className="nf-top" style={{ position: 'relative', background: 'var(--bg)', height: 68, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <style>{'.nf-logo{height:48px;width:auto;display:block}@media(max-width:899px){.nf-logo{height:42px}}'}</style><img className="nf-logo" src="/neonframe-logo.png" alt="NeonFrame" title="Zur Startseite" onClick={() => setTab('home')} style={{ cursor: 'pointer' }} />
          <div style={{ display: 'flex', gap: 4, padding: 4, border: '1px solid var(--border)', borderRadius: 12 }}>
          <button style={{ padding: '7px 16px', borderRadius: 8, fontSize: 13, fontWeight: 700, border: 'none', background: '#2a2d35', color: 'var(--text)', cursor: 'default', fontFamily: 'inherit' }}>Erstellen</button>
          <button className="nf-segb" onClick={() => setTab('manage')} style={{ position: 'relative', padding: '7px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600, border: 'none', background: 'transparent', color: '#9ca3af', cursor: 'pointer', fontFamily: 'inherit' }}>
            Verwalten
            {red > 0 && <span style={{ position: 'absolute', top: -6, right: -8, background: '#dc2626', color: '#fff', borderRadius: 10, minWidth: 18, height: 18, fontSize: 10, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', lineHeight: 1 }}>{red}</span>}
          </button>
          </div>
        </div>
        <HeadUser setTab={setTab} onLogout={onLogout} />
      </div>

      <div className="np-grid">
        <div className="np-left">
          <NPImages imgSrcs={imgSrcs} setImgSrcs={setImgSrcs} checkoutImg={checkoutImg} setCheckoutImg={setCheckoutImg} />
          <TncPicker key={formKey} f={f} setImgSrcs={setImgSrcs} />
          <div className="np-card np-only-d">
            <div style={cLbl}>So sieht es der Kunde</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px dashed var(--border)', fontSize: 14 }}><span style={{ color: 'var(--text-muted)' }}>Listenpreis</span><s style={{ color: 'var(--text-faint)' }}>{prices.rrp > 0 ? npEur(prices.rrp) : '–'}</s></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px dashed var(--border)', fontSize: 14 }}>{bwNew ? <BWTag /> : <span style={{ color: 'var(--text-muted)' }}>Rabatt {selects.discType === 'pct' ? `${priceInputs.discVal}%` : ''}</span>}<span style={{ color: C_NEON, fontWeight: 800 }}>{prices.rrp > prices.total ? `− ${npEur(prices.rrp - prices.total)}` : '–'}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0', fontSize: 14 }}><b>Gesamt</b><b style={{ fontSize: 18 }}>{prices.total > 0 ? npEur(prices.total) : '–'}</b></div>
          </div>
        </div>

        <div key={formKey} style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <div className="np-card">
            <div className="np-ttl"><span className="np-num">1</span>TNC-Angebot</div>
            <div style={{ display: 'flex', gap: 10 }}>
              <input className="nf-cin" style={{ ...cIn, flex: 1, minWidth: 0 }} value={tncLink} onChange={e => setTncLink(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleTNC() }} placeholder="TNC-Nummer oder Link aus Kenzos Mail" />
              <button className="nf-cb" onClick={() => handleTNC()} disabled={loading} style={{ background: C_NEON, border: 'none', color: '#04101f', borderRadius: 12, padding: '0 18px', fontSize: 14, fontWeight: 800, cursor: loading ? 'wait' : 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', opacity: loading ? .7 : 1 }}>{loading ? '⏳ Lädt …' : '⚡ Laden'}</button>
            </div>
            {parseStatus && <div style={{ fontSize: 12.5, marginTop: 10, color: parseStatus.type === 'ok' ? '#22c55e' : parseStatus.type === 'err' ? '#ef4444' : '#f59e0b' }}>{parseStatus.type === 'ok' ? '✓ ' : ''}{parseStatus.msg}</div>}
          </div>

          {kReq && <KAbgleich req={kReq} f={f} selects={selects} />}

          <div className="np-card">
            <div className="np-ttl"><span className="np-num">2</span>Kunde</div>
            <div className="np-r2">
              <div><label style={cLbl}>Name</label><input className="nf-cin" style={cIn} defaultValue={f.project} onChange={e => updText('project', e.target.value)} placeholder="z.B. Max Mustermann" /></div>
              <div><label style={cLbl}>E-Mail</label><input className="nf-cin" type="email" style={cIn} defaultValue={f.customerEmail} onChange={e => updText('customerEmail', e.target.value)} placeholder="kunde@email.de" /></div>
            </div>
          </div>

          <div className="np-card">
            <div className="np-ttl"><span className="np-num">3</span>Schild</div>
            <div className="np-r3">
              <div><label style={cLbl}>Breite (cm)</label><input className="nf-cin" type="number" style={cIn} defaultValue={f.w} onChange={e => updText('w', e.target.value)} /></div>
              <div><label style={cLbl}>Höhe (cm)</label><input className="nf-cin" type="number" style={cIn} defaultValue={f.h} onChange={e => updText('h', e.target.value)} /></div>
              <div><label style={cLbl}>Empf. VK (TNC)</label><input className="nf-cin" type="text" inputMode="decimal" style={cIn} value={origVk} placeholder="z.B. 673,65" onChange={e => {
                const v = e.target.value; setOrigVk(v)
                const n = npNum(v); if (n > 0) setEndPrice((Math.round(n * mk * 100) / 100).toFixed(2))
              }} /></div>
            </div>
            <label style={{ ...cLbl, marginTop: 14 }}>Farben</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {shownColors.map(c => {
                const act = selColors.includes(c.toLowerCase())
                return <button key={c} type="button" className="np-chip" onClick={() => toggleColor(c)} style={act ? { borderColor: colorDot(c), background: colorDot(c) + '22', boxShadow: `0 0 10px ${colorDot(c)}55` } : null}><span style={{ width: 9, height: 9, borderRadius: '50%', background: colorDot(c) }} />{c}</button>
              })}
              {extraColors > 0 && <button type="button" className="np-chip" onClick={() => setAllColors(true)}>+{extraColors}</button>}
            </div>
            <div className="np-seg3">
              <CSeg label="Rückwand" value={selects.backplate} opts={BACKPLATE_OPTIONS.map(seg)} onChange={v => updSelect('backplate', v)} />
              <CSeg label="Rückwandfarbe" value={selects.backplate_color} opts={BACKPLATE_COLOR_OPTIONS.map(seg)} onChange={v => updSelect('backplate_color', v)} />
              <CSeg label="Verwendung" value={selects.usage} opts={USAGE_OPTIONS.map(v => ({ value: v, label: v.replace(' IP65', '') }))} onChange={v => updSelect('usage', v)} />
            </div>
          </div>

          <div className="np-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div className="np-ttl" style={{ margin: 0 }}><span className="np-num">4</span>Größen für den Kunden</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-faint)', marginTop: 6, marginLeft: 30 }}>{sizeSum}</div>
              </div>
              <button type="button" className="np-sbtn" onClick={() => setShowSizes(s => !s)} style={{ padding: '8px 14px' }}>{showSizes ? 'Zuklappen ▴' : 'Anzeigen ▾'}</button>
            </div>
            {showSizes && <div style={{ marginTop: 14 }}><SizeTable rows={sizeRows} onChange={setSizeRows} lblStyle={cLbl} inStyle={cIn} factor={mk} /></div>}
          </div>

          <button type="button" className="np-more" onClick={() => setShowMore(s => !s)}>
            <span>⚙️ Erweitert <span style={{ fontWeight: 400, color: 'var(--text-faint)' }}>· Rabatt, MwSt., Lieferdatum, Notiz, PDF</span></span><span>{showMore ? '▾' : '▸'}</span>
          </button>
          {showMore && <div className="np-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="np-r2">
              <div><label style={cLbl}>Angebotsnummer (TNC)</label><input className="nf-cin" style={cIn} defaultValue={f.num} onChange={e => updText('num', e.target.value)} /></div>
              <div><label style={cLbl}>Endpreis brutto (selbst festlegen)</label><input className="nf-cin" type="number" step="0.01" style={cIn} value={endPrice} onChange={e => setEndPrice(e.target.value)} placeholder="0.00" /></div>
            </div>
            <div className="np-r3">
              <CSeg label="Rabatt-Typ" value={selects.discType} opts={[{ value: 'pct', label: '%' }, { value: 'eur', label: '€' }]} onChange={v => updSelect('discType', v)} />
              <div><label style={cLbl}>{`Rabatt (${selects.discType === 'pct' ? '%' : '€'})`}</label><input className="nf-cin" type="number" step="0.01" style={cIn} value={priceInputs.discVal} onChange={e => updPrice('discVal', e.target.value)} /></div>
              <div><label style={cLbl}>MwSt. (%)</label><input className="nf-cin" type="number" step="0.1" style={cIn} value={priceInputs.vat} onChange={e => updPrice('vat', e.target.value)} /></div>
            </div>
            <div><label style={cLbl}>Lieferdatum</label><input className="nf-cin" style={cIn} defaultValue={f.delivery} onChange={e => updText('delivery', e.target.value)} placeholder="27. Mai – 3. Juni" /></div>
            <div><label style={cLbl}>Notiz für den Kunden</label>
              <select className="nf-cin" style={{ ...cIn, marginBottom: 8, cursor: 'pointer' }} value="" onChange={e => { const t = e.target.value; if (!t) return; const ta = document.getElementById('nf-customer-note'); const v = ta.value ? ta.value + '\n' + t : t; ta.value = v; updText('customerNote', v); ta.focus() }}>
                <option value="">Fertigen Text einfügen …</option>
                <option value={'"TEXT" wird hochwertig per UV-Druck umgesetzt.'}>UV-Druck</option>
                <option value="Das Neonschild muss mit einer Rückwand geliefert werden. Dies ist bei diesem Entwurf die einzig mögliche Ausführung und sorgt gleichzeitig für das schönste Ergebnis.">Rückwand notwendig</option>
              </select>
              <textarea id="nf-customer-note" className="nf-cin" style={{ ...cIn, minHeight: 80, resize: 'vertical', lineHeight: 1.5 }} defaultValue={f.customerNote} onChange={e => updText('customerNote', e.target.value)} placeholder="z.B. Bitte überprüfen Sie die Maße nochmals..." />
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <label className="nf-cdrop" htmlFor="pdf-upload" style={{ ...cDrop, flex: 1, padding: '11px 14px' }}>
                <input id="pdf-upload" type="file" accept=".pdf" style={{ display: 'none' }} onChange={handlePDF} />📄 PDF hochladen <span style={{ color: 'var(--text-faint)' }}>(automatisch ausfüllen)</span>
              </label>
              <button className="nf-cb" onClick={() => { if (confirm('Alles zurücksetzen?')) { resetForm(); setTncLink('') } }} style={{ background: '#ef44441a', border: '1px solid #ef444455', color: '#ef4444', borderRadius: 12, padding: '0 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>↺ Reset</button>
            </div>
          </div>}
        </div>
      </div>

      <div className="np-bar">
        <div className="np-bar-in">
          <div style={{ minWidth: 0 }}>
            <div className="np-only-d" style={{ ...cLbl, margin: 0 }}>Kunde zahlt</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              {prices.rrp > prices.total + 0.01 && <s className="np-only-d" style={{ color: 'var(--text-faint)', fontSize: 14 }}>{npEur(prices.rrp)}</s>}
              <span className="np-price">{prices.total > 0 ? npEur(prices.total) : '–'}</span>
              {bwNew && <BWTag small />}
            </div>
            {gain != null && <div className="np-only-m" style={{ whiteSpace: 'nowrap', fontSize: 11.5, color: gain > 0 ? '#22c55e' : '#ef4444', fontWeight: 700 }}>Gewinn ca. {npEur(gain)}</div>}
          </div>
          {gain != null && <div className="np-only-d" style={{ marginLeft: 8 }}><div style={{ ...cLbl, margin: 0 }}>Dein Gewinn ca.</div><div style={{ fontWeight: 800, color: gain > 0 ? '#22c55e' : '#ef4444', fontSize: 18 }}>{npEur(gain)}</div></div>}
          <span style={{ flex: 1 }} />
          <button className="nf-cb" onClick={openPreview} disabled={previewLoading} style={{ background: 'transparent', border: `1px solid ${C_NEON}`, color: C_NEON, borderRadius: 12, padding: '12px 16px', fontSize: 14, fontWeight: 800, fontFamily: 'inherit', cursor: previewLoading ? 'wait' : 'pointer', whiteSpace: 'nowrap', opacity: previewLoading ? .7 : 1 }}>{previewLoading ? '⏳' : '👁'}<span className="np-only-d" style={{ display: 'inline' }}> {previewLoading ? 'Lädt …' : 'Vorschau'}</span></button>
          <button className="nf-cb" onClick={() => setAsk(true)} style={{ background: C_NEON, border: 'none', color: '#04101f', borderRadius: 12, padding: '12px 18px', fontSize: 14, fontWeight: 900, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>🚀 Veröffentlichen</button>
        </div>
      </div>
    </div>
  )
}
// =================== ENDE ERSTELLEN (neu) ===================

// Änderung von TNC: Vorher/Nachher anzeigen und mit einem Klick übernehmen
function TncUpdatePage({ id, onBack }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const [notify, setNotify] = useState(true)
  useEffect(() => {
    fetch('/api/tnc-update?id=' + encodeURIComponent(id)).then(r => r.json()).then(j => j.error ? setErr(j.error) : setD(j)).catch(e => setErr(e.message))
  }, [id])
  const eur = (n) => (parseFloat(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
  async function apply() {
    setBusy(true); setErr('')
    try {
      const j = await (await fetch('/api/tnc-update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, notify }) })).json()
      if (j.error) throw new Error(j.error)
      setDone(j)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const box = { background: 'var(--card, #14161c)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }
  const row = (l, a, b) => {
    const ch = String(a ?? '') !== String(b ?? '')
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 1fr', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 14 }}>
        <span style={{ color: 'var(--text-faint)' }}>{l}</span>
        <span style={{ color: ch ? 'var(--text-faint)' : 'var(--text)', textDecoration: ch ? 'line-through' : 'none' }}>{a || '–'}</span>
        <span style={{ fontWeight: ch ? 700 : 400, color: ch ? '#22c55e' : 'var(--text)' }}>{b || '–'}</span>
      </div>
    )
  }
  const btn = { padding: '12px 20px', borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', border: 'none' }
  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '32px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div onClick={onBack} style={{ cursor: 'pointer', color: 'var(--text-faint)', fontSize: 13 }}>← Zur Startseite</div>
      <h1 style={{ margin: 0, fontSize: 28 }}>🔄 Angebot geändert</h1>
      {err && <div style={{ padding: '10px 14px', borderRadius: 10, background: '#ef44441a', border: '1px solid #ef444455', color: '#ef4444', fontSize: 13 }}>{err}</div>}
      {!d && !err && <div style={{ color: 'var(--text-faint)' }}>Neue Daten werden von TNC geladen... (ca. 10 Sek.)</div>}
      {d && (
        <>
          <div style={{ fontSize: 14, color: 'var(--text-faint)' }}>TNC-Angebot <b style={{ color: 'var(--text)' }}>{id}</b> · {d.before.project || 'ohne Projekt'} · {d.before.customer_email || 'keine E-Mail'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            <div style={box}>
              <b>Vorher</b>
              {d.before.images[0] && <img src={d.before.images[0]} alt="" style={{ width: '100%', borderRadius: 10 }} />}
            </div>
            <div style={{ ...box, borderColor: '#22c55e66' }}>
              <b style={{ color: '#22c55e' }}>Nachher</b>
              {(d.after.realistic_image || d.after.design_image) && <img src={d.after.realistic_image || d.after.design_image} alt="" style={{ width: '100%', borderRadius: 10 }} />}
            </div>
          </div>
          <div style={box}>
            <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 1fr', gap: 10, fontSize: 12, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.06em' }}><span></span><span>Vorher</span><span>Nachher</span></div>
            {row('Größe', d.before.width && `${d.before.width} × ${d.before.height} cm`, `${d.after.width} × ${d.after.height} cm`)}
            {row('Endpreis', eur(d.before.final), eur(d.after.final))}
            {row('Farbe', d.before.colors, d.after.colors)}
            {row('Rückwand', d.before.backplate, d.after.backplate)}
            {row('Verwendung', d.before.usage, d.after.usage)}
            <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Größentabelle: {d.after.size_options.length} weitere Größen. Bild 3 (Lieferumfang) bleibt. Das Checkout-Bild wird durch das neue Design ersetzt.</div>
          </div>
          {done ? (
            <div style={{ padding: '14px 16px', borderRadius: 12, background: '#22c55e1a', border: '1px solid #22c55e55', color: '#22c55e', fontSize: 14, lineHeight: 1.6 }}>
              ✓ Angebot aktualisiert{done.mailSent ? ' und Kunde per Mail informiert' : ''}.<br />
              {done.shopifyError && <span style={{ color: '#f59e0b' }}>Shopify: {done.shopifyError}<br /></span>}
              <a href={`/angebot/${done.offerId}`} target="_blank" rel="noreferrer" style={{ color: '#22c55e' }}>Angebotsseite ansehen</a>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <button onClick={apply} disabled={busy} style={{ ...btn, background: '#60c8f0', color: '#04101f', opacity: busy ? .6 : 1 }}>{busy ? 'Wird übernommen...' : 'Übernehmen'}</button>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}>
                <input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} disabled={!d.before.customer_email} />
                Kunde per Mail informieren
              </label>
              <button onClick={onBack} style={{ ...btn, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)' }}>Abbrechen</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
export default function AdminPage() {
  const [authed, setAuthed] = useState(false)
  const wasAuthed = useRef(false)
  useEffect(() => { if (authed) wasAuthed.current = true; else if (wasAuthed.current) authSignOut() }, [authed])
  const [pw, setPw] = useState('')
  const [pwErr, setPwErr] = useState(false)
  const [tab, setTab] = useState('home')
  // Woher kam man in die Einstellungen? (Startseite oder Zentrale) -> Zurück führt dorthin
  const prevTab = useRef('home')
  useEffect(() => { if (tab === 'home' || tab === 'zentrale') prevTab.current = tab }, [tab])
  // Bei F5 wieder dort landen, wo man war (nur in diesem Tab gespeichert)
  const savedTab = useRef(null)
  if (savedTab.current === null) { try { savedTab.current = (typeof window !== 'undefined' && sessionStorage.getItem('nf_tab')) || '' } catch { savedTab.current = '' } }
  useEffect(() => { if (!authed) return; try { sessionStorage.setItem('nf_tab', tab) } catch {} }, [tab, authed])
  const [updateId, setUpdateId] = useState('')
  const [manageSel, setManageSel] = useState(null)
  const [previewTab, setPreviewTab] = useState('angebot')
  const [offers, setOffers] = useState([])
  const [loadingOffers, setLoadingOffers] = useState(false)
  const [editingOffer, setEditingOffer] = useState(null)
  const [manageSearch, setManageSearch] = useState('')
  const [manageStatus, setManageStatus] = useState('')

  const fRef = useRef({
    num: '', project: '', customerEmail: '', customerNote: '', w: '', h: '',
    backplate: 'Ausgeschnitten', backplate_color: 'Transparent', usage: 'Innen',
    color: '', basePrice: '', discType: 'pct', discVal: '20', vat: '19',
    delivery: '', url: '', validUntil: '', status: 'offer_sent', sizeMinW: '', tncMin: '', tncMax: '',
    sizeWarningText: 'Für dieses Design benötigen wir leider eine Mindestgröße von 120 x 25 CM, da sonst Details und Lesbarkeit darunter leiden würden. Kleiner gewünscht? Kontaktiere uns - wir können dein Design eventuell vereinfachen.',
  })

  const [selects, setSelects] = useState({ backplate: 'Ausgeschnitten', backplate_color: 'Transparent', usage: 'Innen', discType: 'pct', status: 'offer_sent', sizeWarningEnabled: false })
  const [priceInputs, setPriceInputs] = useState({ basePrice: '', discVal: '20', vat: '19' })
  const [endPrice, setEndPrice] = useState('')
  const [sizeRows, setSizeRows] = useState([{ w: '', h: '', vk: '' }])
  const [origVk, setOrigVk] = useState('')
  // Aufschlag für neue Angebote (Einstellungen, Standard 15 %)
  const [markup, setMarkup] = useState(15)
  // Black Week aktiv + "neue Angebote automatisch" -> normaler Listenpreis (VK + Aufschlag, 20 %), darauf 30 % Rabatt
  const [bwNew, setBwNew] = useState(false)
  useEffect(() => { fetch('/api/settings').then(r => r.json()).then(s => { const m = parseFloat(s?.pricing?.markup); if (m >= 0) setMarkup(m); const b = s?.black_week; if (b && b.active && b.auto_new !== false) { setBwNew(true); setPriceInputs(p => ({ ...p, discVal: '30' })) } }).catch(() => {}) }, [])
  const mk = (1 + markup / 100) * (bwNew ? 0.7 / 0.8 : 1) // Black Week: gleicher Listenpreis wie normal, nur 30 % statt 20 % Rabatt
  // Einstellungen kommen manchmal erst nach dem TNC-Laden an -> Endpreis dann neu aus dem empf. VK rechnen
  useEffect(() => { const n = parseFloat(String(origVk).replace(/\./g, '').replace(',', '.')); if (n > 0) setEndPrice((Math.round(n * mk * 100) / 100).toFixed(2)) }, [mk, origVk])
  const [imgSrcs, setImgSrcs] = useState([])
  const [checkoutImg, setCheckoutImg] = useState(null)
  const [parseStatus, setParseStatus] = useState(null)
  const [publishing, setPublishing] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [publishedLink, setPublishedLink] = useState(null)
  const [previewOfferId, setPreviewOfferId] = useState(null)
  const [previewOfferDbId, setPreviewOfferDbId] = useState(null)
  const [showPreviewModal, setShowPreviewModal] = useState(null)
  const [formKey, setFormKey] = useState(0)
  const [colorDropdownOpen, setColorDropdownOpen] = useState(false)
  const [theme, setTheme] = useState('dark')
  const iframeRef = useRef(null)
  const emailIframeRef = useRef(null)

  const prices = calcPrices(priceInputs.basePrice, selects.discType, priceInputs.discVal, priceInputs.vat)

  const updText = (k, v) => { fRef.current[k] = v; schedulePreview() }
  const updSelect = (k, v) => { fRef.current[k] = v; setSelects(p => ({ ...p, [k]: v })) }
  const updPrice = (k, v) => { fRef.current[k] = v; setPriceInputs(p => ({ ...p, [k]: v })) }
  const updPriceField = (k, v) => { fRef.current[k] = v }
  // Endpreis eingeben -> Listenpreis wird automatisch berechnet (auch wenn Rabatt/MwSt. geändert wird)
  useEffect(() => {
    if (!endPrice) return
    const base = baseFromEnd(endPrice, selects.discType, priceInputs.discVal, priceInputs.vat)
    fRef.current.basePrice = base
    setPriceInputs(p => p.basePrice === base ? p : { ...p, basePrice: base })
  }, [endPrice, selects.discType, priceInputs.discVal, priceInputs.vat])
  const toggleColor = (c) => {
    const current = fRef.current.color.split(',').map(s => s.trim()).filter(Boolean)
    const idx = current.findIndex(x => x.toLowerCase() === c.toLowerCase())
    if (idx >= 0) current.splice(idx, 1)
    else current.push(c)
    fRef.current.color = current.join(', ')
    setFormKey(k => k + 1)
    schedulePreview()
  }

  function resetForm() {
    fRef.current = {
      num: '', project: '', customerEmail: '', customerNote: '', w: '', h: '',
      backplate: 'Ausgeschnitten', backplate_color: 'Transparent', usage: 'Innen',
      color: '', basePrice: '', discType: 'pct', discVal: '20', vat: '19',
      delivery: '', url: '', validUntil: '', status: 'offer_sent', sizeMinW: '', tncMin: '', tncMax: '',
      sizeWarningText: 'Für dieses Design benötigen wir leider eine Mindestgröße von 120 x 25 CM, da sonst Details und Lesbarkeit darunter leiden würden. Kleiner gewünscht? Kontaktiere uns - wir können dein Design eventuell vereinfachen.',
    }
    setSelects({ backplate: 'Ausgeschnitten', backplate_color: 'Transparent', usage: 'Innen', discType: 'pct', status: 'offer_sent', sizeWarningEnabled: false })
    setPriceInputs({ basePrice: '', discVal: bwNew ? '30' : '20', vat: '19' })
    setEndPrice('')
    setSizeRows([{ w: '', h: '', vk: '' }])
    setOrigVk('')
    setImgSrcs([])
    setCheckoutImg(null)
    setPublishedLink(null)
    setParseStatus(null)
    setPreviewOfferId(null)
    setPreviewOfferDbId(null)
    setShowPreviewModal(null)
    setColorDropdownOpen(false)
    const pdfInput = document.getElementById('pdf-upload')
    if (pdfInput) pdfInput.value = ''
    const imgInput = document.getElementById('multi-img-upload')
    if (imgInput) imgInput.value = ''
    setFormKey(k => k + 1)
  }

  const debounceRef = useRef(null)
  const schedulePreview = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      renderPreviewFromRef()
      renderEmailPreview()
    }, 400)
  }, [])

  useEffect(() => { if (authed) schedulePreview() }, [selects, priceInputs, imgSrcs, authed, previewTab])
  useEffect(() => { if (showPreviewModal) renderPreviewFromRef() }, [showPreviewModal])
  useEffect(() => {
    try {
      setTheme('dark')
    } catch {}
  }, [])
  const toggleTheme = () => {
    setTheme(t => {
      const next = t === 'light' ? 'dark' : 'light'
      try { localStorage.setItem('nf_admin_theme', next) } catch {}
      return next
    })
  }

  function renderPreviewFromRef() {
    if (!iframeRef.current) return
    const f = { ...fRef.current, ...selects, ...priceInputs }
    const p = calcPrices(f.basePrice, f.discType, f.discVal, f.vat)
    const colors = f.color.split(',').map(c => c.trim()).filter(Boolean)
    const colorPills = colors.map(c => `<div style="display:inline-flex;align-items:center;gap:6px;background:#f5f5f5;border:1px solid #eee;border-radius:20px;padding:6px 12px;font-size:12px;color:#333;margin-right:5px;margin-bottom:5px"><span style="width:9px;height:9px;border-radius:50%;background:${colorDot(c)};display:inline-block;border:1px solid rgba(0,0,0,.08)"></span>${c}</div>`).join('')

    const stepperSteps = ['Anfrage gesendet', 'Angebot erhalten', 'Bestätigt', 'In Produktion', 'Lieferung']
    const statusIndex = { offer_sent: 1, confirmed: 2, in_production: 3, shipped: 4 }
    const activeIdx = statusIndex[f.status] || 1
    const stepperHtml = stepperSteps.map((s, i) => {
      const done = i <= activeIdx
      const dot = done
        ? `<div style="width:22px;height:22px;border-radius:50%;background:#16a34a;border:2px solid #16a34a;display:flex;align-items:center;justify-content:center;flex-shrink:0"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3"><path d="M20 6 9 17l-5-5"/></svg></div>`
        : `<div style="width:22px;height:22px;border-radius:50%;background:#e5e7eb;border:2px solid #d1d5db;display:flex;align-items:center;justify-content:center;flex-shrink:0"><span style="width:7px;height:7px;border-radius:50%;background:#9ca3af;display:block"></span></div>`
      const label = `<span style="font-size:11px;font-weight:${done ? '600' : '400'};color:${done ? '#15803d' : '#9ca3af'};white-space:nowrap">${s}</span>`
      const line = i < stepperSteps.length - 1
        ? `<div style="flex:1;height:2px;background:${i < activeIdx ? '#16a34a' : '#e5e7eb'};margin:0 8px"></div>`
        : ''
      return `<div style="display:flex;align-items:center;flex:${i < stepperSteps.length-1 ? '1' : '0'}">${dot}<div style="margin-left:6px;margin-right:4px">${label}</div>${line}</div>`
    }).join('')

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111;background:#fff;font-size:14px}
.hdr{background:#0a0a0a;padding:0 28px;height:72px;display:flex;align-items:center;justify-content:space-between}
.badge{background:rgba(96,200,240,.12);border:1px solid rgba(96,200,240,.3);color:#60c8f0;font-size:12px;font-weight:600;padding:6px 14px;border-radius:20px}
.stepper{background:#f9fafb;border-bottom:1px solid #eee;padding:12px 28px;display:flex;align-items:center}
.wrap{display:grid;grid-template-columns:1.2fr 1fr;gap:36px;padding:28px;max-width:1100px}
.img-box{border-radius:14px;overflow:hidden;background:#f5f5f5;border:1px solid #eee;aspect-ratio:4/3;display:flex;align-items:center;justify-content:center}
.img-box img{width:100%;height:100%;object-fit:contain;display:block}
.contact-card{margin-top:14px;background:#fff;border:1px solid #eee;border-radius:12px;padding:16px}
.contact-hdr{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.contact-hdr img{width:52px;height:52px;border-radius:12px;object-fit:cover;flex-shrink:0}
.contact-hdr h3{font-size:13px;font-weight:700;margin-bottom:2px}
.contact-hdr p{font-size:11px;color:#999;line-height:1.4}
h1{font-size:22px;font-weight:800;line-height:1.2;letter-spacing:-.02em;margin-bottom:8px}
.stars-row{display:flex;align-items:center;gap:6px;margin-bottom:10px}
.badge-made{display:inline-flex;align-items:center;gap:8px;background:#f5f5f5;border:1px solid #e8e8e8;border-radius:10px;padding:6px 11px;margin-bottom:14px}
.sz-row{display:flex;gap:22px;flex-wrap:wrap;margin-bottom:10px;align-items:flex-start}
.cfg-row{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px;align-items:flex-end}
.cfg-lbl{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#111;display:block;margin-bottom:3px}
.pill{display:inline-flex;align-items:center;gap:5px;background:#f5f5f5;border:1px solid #eee;border-radius:20px;padding:5px 11px;font-size:12px;font-weight:500;color:#333}
.checks{margin-bottom:14px;display:flex;flex-direction:column;gap:7px}
.ck{display:flex;align-items:flex-start;gap:7px;font-size:12px;color:#555;line-height:1.5}
.ck-icon{color:#22c55e}
.price-box{background:#fff;border:1px solid #e8e8e8;border-radius:12px;padding:14px;margin-bottom:10px}
.pr{display:flex;justify-content:space-between;font-size:12px;color:#999;padding:3px 0}
.pr-d{display:flex;justify-content:space-between;font-size:12px;color:#16a34a;padding:3px 0;font-weight:600}
.pr-n{display:flex;justify-content:space-between;font-size:12px;color:#111;padding:3px 0}
.divider{border-top:1px solid #f0f0f0;margin:8px 0}
.total{display:flex;justify-content:space-between;align-items:baseline}
.tlbl{font-size:13px;font-weight:700;color:#111}
.tval{font-size:20px;font-weight:800;color:#111}
.tval-note{font-size:10px;color:#888;margin-left:5px;font-weight:400}
.ship{background:#f0fbff;border:1px solid #b8e8f8;border-radius:10px;padding:10px 13px;display:flex;align-items:center;gap:9px;margin-bottom:5px}
.cta{width:100%;background:#16a34a;color:#fff;border:none;border-radius:11px;padding:14px;font-size:14px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:8px;margin:10px 0;cursor:pointer}
.warn{display:flex;align-items:center;gap:8px;padding:9px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;margin-bottom:10px;font-size:11px;color:#92400e}
</style></head><body>
<div class="hdr">
  <img src="https://cdn.shopify.com/s/files/1/0922/0911/9605/files/neonframe-logo-black-background_800x800.png?v=1778426735" alt="NeonFrame" style="height:52px">
  <div style="display:flex;align-items:center;gap:8px">
    ${f.validUntil ? `<div style="background:rgba(251,191,36,.12);border:1px solid rgba(251,191,36,.35);color:#d97706;font-size:11px;font-weight:600;padding:5px 12px;border-radius:20px">📅 Gültig bis ${new Date(f.validUntil).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'})}</div>` : ''}
    ${f.num ? `<div class="badge">Angebot #${f.num}</div>` : ''}
  </div>
</div>
<div class="stepper">${stepperHtml}</div>
<div class="wrap">
  <div>
    <div class="img-box">
      ${imgSrcs[0] ? `<img src="${imgSrcs[0]}">` : '<span style="color:#ccc;font-size:12px">Vorschau-Bild</span>'}
    </div>
    <div class="contact-card">
      <div class="contact-hdr">
        <img src="https://cdn.shopify.com/s/files/1/0922/0911/9605/files/ChatGPT_Image_14._Mai_2026_19_21_39_800x800.png?v=1778783280" alt="Support">
        <div><h3>Noch Fragen oder Änderungswünsche?</h3><p>Wir melden uns schnellstmöglich.</p></div>
      </div>
    </div>
  </div>
  <div>
    <h1>Individuelles LED-Neon-Schild –<br>personalisiert nach Wunsch</h1>
    <div class="stars-row"><span style="color:#f59e0b;font-size:16px">★★★★</span><span style="color:#e5e7eb;font-size:16px">★</span><span style="font-size:12px;color:#666;margin-left:4px">4,5 / 5 Sternen</span></div>
    ${f.project ? `<div class="badge-made"><span style="font-size:12px;color:#555">Individuell angefertigt für <strong style="color:#111">${f.project}</strong></span></div>` : ''}
    <div class="sz-row">
      ${f.w && f.h ? `<div><span class="cfg-lbl">Maße (Breite × Höhe)</span><div style="display:flex;align-items:center;gap:6px;margin-top:3px"><div class="pill" style="margin-top:0">${f.w} × ${f.h} cm</div>${f.sizeWarningEnabled ? `<span title="${(f.sizeWarningText||'').replace(/"/g,'&quot;')}" style="color:#dc2626;font-weight:800;font-size:15px;cursor:help">&#9888;</span>` : ''}</div></div>` : ''}
      ${colors.length > 0 ? `<div><span class="cfg-lbl">Farbe</span><div style="margin-top:3px">${colorPills}</div></div>` : ''}
    </div>
    <div class="cfg-row">
      ${f.backplate ? `<div><span class="cfg-lbl">Rückwandform</span><div class="pill" style="margin-top:3px">${f.backplate}</div></div>` : ''}
      ${f.backplate_color ? `<div><span class="cfg-lbl">Rückwandfarbe</span><div class="pill" style="margin-top:3px">${f.backplate_color}</div></div>` : ''}
      ${f.usage ? `<div><span class="cfg-lbl">Verwendungszweck</span><div class="pill" style="margin-top:3px">${f.usage}</div></div>` : ''}
    </div>
    <div class="checks">
      <div class="ck"><span class="ck-icon">✓</span><span>Einfach zu installieren mit Montagematerial</span></div>
      <div class="ck"><span class="ck-icon">✓</span><span>Inklusive Fernbedienung, 3m Kabel, Adapter und Dimmer</span></div>
      <div class="ck"><span class="ck-icon">✓</span><span>Langlebige und hochwertige Nutzung</span></div>
    </div>
    <div class="price-box">
      ${parseFloat(f.basePrice) > 0 ? `<div class="pr"><span>Listenpreis (netto)</span><span>€ ${parseFloat(f.basePrice).toFixed(2)}</span></div>` : ''}
      ${p.discAmt > 0 ? `<div class="pr-d"><span>− Rabatt (${f.discType === 'pct' ? f.discVal + '%' : '€ ' + parseFloat(f.discVal).toFixed(2)})</span><span>− € ${p.discAmt.toFixed(2)}</span></div>` : ''}
      ${p.net > 0 ? `<div class="pr-n"><span>Netto-Preis nach Rabatt</span><span>€ ${p.net.toFixed(2)}</span></div>` : ''}
      ${p.vatAmt > 0 ? `<div class="pr-n"><span>+ MwSt. (${f.vat}%)</span><span>+ € ${p.vatAmt.toFixed(2)}</span></div>` : ''}
      <div class="divider"></div>
      <div class="total"><span class="tlbl">Gesamtbetrag</span><span class="tval">${p.total > 0 ? '€ ' + p.total.toFixed(2) : '–'}${p.total > 0 ? '<span class="tval-note">(inkl. MwSt.)</span>' : ''}</span></div>
    </div>
    <div class="cta">🛒 Angebot annehmen</div>
    ${PAYMENT_ICONS_HTML}
    <div class="warn">⚠️ Da es sich um ein individuell angefertigtes Produkt handelt, besteht gemäß § 312g BGB kein Widerrufsrecht.</div>
    <div class="ship"><span>🚚</span><div><strong style="display:block;font-size:12px">Kostenloser Versand</strong><span style="font-size:11px;color:#888">${f.delivery ? 'Geliefert zwischen ' + f.delivery : 'Lieferzeit 2–3 Wochen'}</span></div></div>
  </div>
</div>
</body></html>`
    const doc = iframeRef.current.contentDocument || iframeRef.current.contentWindow.document
    if (doc) { doc.open(); doc.write(html); doc.close() }
  }

  function renderEmailPreview() {
    if (!emailIframeRef.current) return
    const f = { ...fRef.current, ...selects, ...priceInputs }
    const p = calcPrices(f.basePrice, f.discType, f.discVal, f.vat)
    const firstName = f.project.split(' ')[0] || 'dort'

    const html = `<!DOCTYPE html>
<html lang="de">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:20px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
        <tr><td style="background:#0a0a0a;border-radius:14px 14px 0 0;padding:24px;text-align:center">
          <img src="https://cdn.shopify.com/s/files/1/0922/0911/9605/files/neonframe-logo-black-background_800x800.png?v=1778426735" alt="NeonFrame" height="40" style="display:block;margin:0 auto">
        </td></tr>
        <tr><td style="background:linear-gradient(90deg,#0ea5e9,#60c8f0);height:3px;font-size:0">&nbsp;</td></tr>
        <tr><td style="background:#fff;padding:28px 28px 20px">
          <h1 style="margin:0 0 8px;font-size:20px;font-weight:800;color:#111">Hallo ${firstName}! 👋</h1>
          <p style="margin:0 0 20px;font-size:14px;color:#666;line-height:1.6">Ihr individuelles Angebot für Ihr personalisiertes LED-Neon-Schild ist fertig!</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:20px">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#94a3b8;margin-bottom:10px">Ihre Konfiguration</div>
            ${f.num ? `<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0"><span style="color:#666">Angebot</span><span style="font-weight:600">#${f.num}</span></div>` : ''}
            ${f.w && f.h ? `<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0"><span style="color:#666">Maße</span><span style="font-weight:600">${f.w} × ${f.h} cm</span></div>` : ''}
            ${f.color ? `<div style="display:flex;justify-content:space-between;font-size:12px;padding:3px 0"><span style="color:#666">Farben</span><span style="font-weight:600">${f.color}</span></div>` : ''}
            ${p.total > 0 ? `<div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0 0;margin-top:6px;border-top:1px solid #e2e8f0"><span style="font-weight:700">Gesamtbetrag</span><span style="font-weight:800;color:#111">€ ${p.total.toFixed(2)}</span></div>` : ''}
          </div>
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px">
            <tr>
              <td style="padding-right:6px"><div style="background:#f8fafc;border:1.5px solid #e2e8f0;color:#111;text-align:center;padding:12px;border-radius:9px;font-size:13px;font-weight:600">📋 Angebot ansehen</div></td>
              <td style="padding-left:6px"><div style="background:#16a34a;color:#fff;text-align:center;padding:12px;border-radius:9px;font-size:13px;font-weight:700">🛒 Jetzt bestellen</div></td>
            </tr>
          </table>
          <p style="margin:0 0 8px;font-size:12px;color:#888;line-height:1.6">Bei Fragen antworten Sie einfach auf diese E-Mail.</p>
          <p style="margin:0;font-size:11px;color:#aaa">⚠️ Kein Widerrufsrecht bei individuell angefertigten Produkten (§ 312g BGB)</p>
        </td></tr>
        <tr><td style="background:#f8fafc;border-top:1px solid #f0f0f0;border-radius:0 0 14px 14px;padding:14px;text-align:center">
          <p style="margin:0;font-size:11px;color:#aaa">NeonFrame · neonframe.de · info@neonframe.de</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`
    const doc = emailIframeRef.current.contentDocument || emailIframeRef.current.contentWindow.document
    if (doc) { doc.open(); doc.write(html); doc.close() }
  }
  // TNC-Link aus Kenzos Mail -> Angebotsdaten + Größentabelle automatisch ausfüllen
  const [tncLink, setTncLink] = useState('')
    async function handleTNC(linkArg, pre) {
    const link = String(typeof linkArg === 'string' ? linkArg : tncLink).trim(); if (!link) return
    setParseStatus({ type: 'loading', msg: 'TNC-Angebot wird geladen... (ca. 10 Sek.)' })
    try {
      const q = /^\d{8,}$/.test(link) ? 'id=' + link : 'url=' + encodeURIComponent(link)
      const d = await (await fetch('/api/tnc-import?' + q)).json()
      if (d.error) throw new Error(d.error)
      const rows = (d.size_options || []).filter(r => !r.disabled && r.vk > 0)
      const de = (n) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            if (d.num) fRef.current.num = d.num
      if (pre?.project) fRef.current.project = pre.project
      if (pre?.email) fRef.current.customerEmail = pre.email
      const cur = d.current?.w ? d.current : d.min; if (cur?.w) fRef.current.w = String(cur.w)
      if (cur?.h) fRef.current.h = String(cur.h)
      if (d.colors) fRef.current.color = d.colors
      fRef.current.tncImages = d.images || []; fRef.current.tncCur = [d.realistic_image, d.design_image]
      if (d.backplate) updSelect('backplate', d.backplate)
      if (d.usage) updSelect('usage', d.usage)
      const first = rows.find(r => r.w === cur?.w) || rows[0]
      if (first) { setOrigVk(de(first.vk)); setEndPrice((Math.round(first.vk * mk * 100) / 100).toFixed(2)) }
            const extra = rows.filter(r => r.w !== cur?.w)
      if (extra.length) setSizeRows(extra.map(r => ({ w: String(r.w), h: String(r.h), vk: de(r.vk) })))       // Bilder von TNC: 1 = realistische 3D-Vorschau, 2 = Design
      const pics = [d.realistic_image, d.design_image].filter(Boolean)
      const loaded = [null, null, null] // Platz 1 + 2 = Bilder von TNC, Platz 3 = immer Montagefoto (Lieferumfang)
      let slot = 0
      for (const u of pics) { try { const b = await (await fetch('/api/tnc-image?url=' + encodeURIComponent(u))).blob(); loaded[slot++] = await compressImage(b) } catch {} }
      try { loaded[2] = await compressImage(await (await fetch('/Lieferumfang.png')).blob()) } catch {}
      if (loaded.some(Boolean)) setImgSrcs(loaded)
      setFormKey(k => k + 1)
      let dup = null
      try { const all = await (await fetch('/api/offers')).json(); dup = (Array.isArray(all) ? all : []).find(o => String(o.offer_num) === String(d.num)) } catch {}
      if (dup) setParseStatus({ type: 'err', msg: `Achtung: Zu TNC-Angebot ${d.num} gibt es schon ein Angebot (${dup.project || 'ohne Projekt'}). Bei einer Änderung bitte das bestehende Angebot unter "Verwalten" bearbeiten, sonst hat der Kunde zwei Angebote.` })
      else
      setParseStatus({ type: 'ok', msg: `TNC-Angebot ${d.num} geladen: ${rows.length} Größen ab ${d.min?.w} x ${d.min?.h} cm. Bitte prüfen und Projekt + E-Mail eintragen.` })
      schedulePreview()
    } catch (err) {
      setParseStatus({ type: 'err', msg: 'TNC-Fehler: ' + err.message })
    }
  }
    // Link aus der Agenten-Mail: /admin?tnc=...&project=...&email=... füllt das Formular automatisch
  useEffect(() => {
    if (!authed) return
    const sp = new URLSearchParams(window.location.search)
    const of = sp.get('offer'); if (of) { setManageSel(of); setTab('manage'); window.history.replaceState(null, '', window.location.pathname); return }
    const u = sp.get('tncupdate'); if (u) { setUpdateId(u); setTab('tncupdate'); window.history.replaceState(null, '', window.location.pathname); return }
    const t = sp.get('tnc')
    if (!t) {
      try {
        const last = savedTab.current
        if (['zentrale', 'manage', 'settings', 'stats', 'bericht', 'content', 'ads', 'wissen'].includes(last)) {
          if (last === 'manage') { const ls = sessionStorage.getItem('nf_sel'); if (ls) setManageSel(ls); setManageStatus(sessionStorage.getItem('nf_st') || '') }
          setTab(last)
        }
      } catch {}
      return
    }
    setTab('create'); setTncLink(t)
    handleTNC(t, { project: sp.get('project') || '', email: sp.get('email') || '' })
    window.history.replaceState(null, '', window.location.pathname)
  }, [authed])
  async function handlePDF(e) {
    const file = e.target.files[0]; if (!file) return
    setParseStatus({ type: 'loading', msg: 'PDF wird gelesen...' })
    try {
      const txt = await extractPdfText(file)
      const p = parsePdfFields(txt)
      if (p.num) fRef.current.num = p.num
      if (p.project) fRef.current.project = p.project
      if (p.w) fRef.current.w = p.w
      if (p.h) fRef.current.h = p.h
      if (p.colors) fRef.current.color = p.colors
      if (p.backplate) updSelect('backplate', p.backplate)
      if (p.usage) updSelect('usage', p.usage)
      setFormKey(k => k + 1)
      setParseStatus({ type: 'ok', msg: `${Object.values(p).filter(Boolean).length} Felder erkannt – bitte prüfen` })
      schedulePreview()
    } catch (err) {
      setParseStatus({ type: 'err', msg: 'Fehler: ' + err.message })
    }
  }

  async function handleImage(e, idx) {
    const file = e.target.files[0]; if (!file) return
    try {
      const compressed = await compressImage(file)
      setImgSrcs(prev => { const next = [...prev]; next[idx] = compressed; return next })
    } catch (err) {
      alert('Bild konnte nicht verarbeitet werden: ' + err.message)
    }
  }

  // Vorschau: Entwurf (nicht veröffentlicht) speichern und Angebotsseite im Popup zeigen
  async function uploadOfferImages(tag) {
    const out = [null, null, null]
    for (let i = 0; i < 3; i++) {
      const src = imgSrcs[i]
      if (!src) continue
      if (!src.startsWith('data')) { out[i] = src; continue }
      const blob = await (await fetch(src)).blob()
      const fd = new FormData(); fd.append('file', blob, `offer-${tag}${Date.now()}-${i}.jpg`); fd.append('offerId', fRef.current.num || 'new')
      const up = await fetch('/api/upload', { method: 'POST', body: fd })
      const upData = await up.json()
      if (!upData.url) throw new Error(`Bild ${i + 1} konnte nicht hochgeladen werden`)
      out[i] = upData.url
    }
    return out
  }
  function offerPayload(f, imgs, published) {
    return {
      offer_num: f.num, project: f.project,
      width: f.w, height: f.h,
      backplate: f.backplate, backplate_color: f.backplate_color, usage: f.usage,
      colors: f.color,
      base_price: parseFloat(f.basePrice) || 0, disc_type: f.discType,
      disc_val: parseFloat(f.discVal) || 0, vat_pct: parseFloat(f.vat) || 19,
      net_price: prices.net, final_price: prices.total, rrp_price: prices.rrp,
      delivery: f.delivery,
      checkout_url: f.url || null,
      customer_note: f.customerNote || null,
      customer_email: f.customerEmail || null,
      valid_until: f.validUntil || null,
      status: f.status || 'offer_sent',
      size_warning_enabled: f.sizeWarningEnabled || false,
      size_warning_text: f.sizeWarningText || null,
      size_options: cleanSizeRows(sizeRows), markup, black_week: bwNew,
      ek_net: npNum(origVk) > 0 ? Math.round(npNum(origVk) / 1.35 * 100) / 100 : null,
      preview_image: imgs[0], preview_image_2: imgs[1], preview_image_3: imgs[2],
      published,
    }
  }
  async function saveOffer(payload) {
    if (previewOfferDbId) {
      const res = await fetch(`/api/offers?id=${previewOfferDbId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.error) throw new Error(data.error || 'Speichern fehlgeschlagen')
      return { offerId: previewOfferId, dbId: previewOfferDbId }
    }
    const res = await fetch('/api/offers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.error) throw new Error(data.error || 'Speichern fehlgeschlagen')
    const offerId = data.custom_id || data.id
    setPreviewOfferId(offerId); setPreviewOfferDbId(data.id)
    return { offerId, dbId: data.id }
  }
  async function openPreview() {
    setPreviewLoading(true)
    try {
      const f = { ...fRef.current, ...selects, ...priceInputs }
      const imgs = await uploadOfferImages('prev-')
      const { offerId } = await saveOffer(offerPayload(f, imgs, false))
      setShowPreviewModal(`${window.location.origin}/angebot/${offerId}`)
    } catch (err) { alert('Vorschau-Fehler: ' + err.message) }
    finally { setPreviewLoading(false) }
  }

  // Veröffentlichen: onStep(0..4) meldet den Fortschritt fürs Lade-Popup, Fehler werden geworfen
  async function publish(onStep = () => {}) {
    setPublishing(true)
    const f = { ...fRef.current, ...selects, ...priceInputs }
    const warnings = []
    try {
      onStep(0)
      const uploadedImgs = await uploadOfferImages('')
      onStep(1)
      const { offerId, dbId } = await saveOffer(offerPayload(f, uploadedImgs, true))
      const offerLink = `${window.location.origin}/angebot/${offerId}`
      onStep(2)

      // Shopify: verstecktes Produkt mit Kundenbild + Bestellentwurf automatisch anlegen
      let checkoutUrl = f.url || null
      try {
        const squareUrl = checkoutImg ? await uploadCheckoutImage(checkoutImg, dbId) : await makeSquareUpload(uploadedImgs[1] || uploadedImgs[0], dbId)
        if (checkoutImg && squareUrl) await fetch(`/api/offers?id=${dbId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ checkout_image: squareUrl }) })
        const sr = await fetch('/api/offer-shopify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: dbId, imageUrl: squareUrl, refreshImage: true }) })
        const sd = await sr.json()
        if (sd.checkoutUrl) checkoutUrl = sd.checkoutUrl
        else warnings.push(`Shopify: ${sd.error || 'Fehler'}`)
      } catch (e) { warnings.push(`Shopify: ${e.message}`) }
      onStep(3)

      const draftRes = await fetch('/api/draft-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerEmail: f.customerEmail,
          customerName: f.project,
          offerNum: f.num,
          finalPrice: prices.total,
          basePrice: f.basePrice,
          discVal: f.discVal,
          discType: f.discType,
          vatPct: f.vat,
          width: f.w,
          height: f.h,
          colors: f.color,
          backplate: f.backplate,
          backplateColor: f.backplate_color,
          usage: f.usage,
          delivery: f.delivery,
          offerLink,
          checkoutUrl,
          imageUrl: uploadedImgs[0] || null,
          discount: f.discType === 'pct' && parseFloat(f.discVal) > 0 ? f.discVal : null,
          variant: f.usage,
        }),
      })
      const draftData = await draftRes.json().catch(() => ({}))
      let mailTo = null
      if (draftData.success) {
        if (draftData.checkoutUrl) {
          await fetch(`/api/offers?id=${dbId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ checkout_url: draftData.checkoutUrl }) })
        }
        if (f.customerEmail) mailTo = f.customerEmail
      } else {
        warnings.push(`Mail/Bestellentwurf: ${draftData.error || 'Fehler'}`)
      }
      onStep(4)

      setPublishedLink(offerLink)
      await navigator.clipboard.writeText(offerLink).catch(() => {})
      return { link: offerLink, dbId, mailTo, warnings }
    } finally { setPublishing(false) }
  }

  async function loadOffers() {
    setLoadingOffers(true)
    try {
      const res = await fetch('/api/offers'); const data = await res.json()
      let list = Array.isArray(data) ? data : []
      setOffers(list)
    }
    catch { setOffers([]) }
    setLoadingOffers(false)
  }

  async function toggleOffer(id, published) {
    await fetch(`/api/offers?id=${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ published: !published }) })
    loadOffers()
  }

  async function sendOrderEmail(id) {
    try {
      const res = await fetch('/api/order-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: id, delayMinutes: NF_TEST_MODE ? 0 : 15, force: NF_TEST_MODE }) })
      const data = await res.json()
      if (data.error) alert('Produktions-Mail Fehler: ' + data.error)
      else if (data.skipped) alert('ℹ️ ' + data.skipped)
      else alert(NF_TEST_MODE ? '✅ Produktions-Mail sofort gesendet (Testmodus)' : '✅ Produktions-Mail wird in 15 Minuten gesendet')
    } catch (err) { alert('Fehler: ' + err.message) }
  }

  async function updateStatus(id, newStatus) {
    await fetch(`/api/offers?id=${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: newStatus, unsubscribed: newStatus === 'unsubscribed' }) })
    if (newStatus === 'confirmed') await sendOrderEmail(id)
    loadOffers()
  }

  async function deleteOffer(id) {
    if (!confirm('Angebot wirklich löschen?')) return
    await fetch(`/api/offers?id=${id}`, { method: 'DELETE' })
    loadOffers()
  }

useEffect(() => { if (authed) loadOffers() }, [authed, tab])

  useEffect(() => {
    const titles = {
      home: 'Admin - NeonFrame',
      zentrale: 'Zentrale - NeonFrame',
      create: 'Neues Angebot erstellen - NeonFrame',
      manage: 'Angebote verwalten - NeonFrame',
    }
        const due = offers.filter(mIsRed).length
    const base = !authed ? 'Login - NeonFrame Admin' : (titles[tab] || titles.home)
    document.title = base
  }, [tab, authed, offers])

  if (!authed) return <AdminLogin onAuthed={() => setAuthed(true)} />

  const S = {
    app: {display:'flex',flexDirection:'column',height:'100vh',background:'var(--bg)',color:'var(--text)',fontFamily:'-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'},
    topbar: {background:'var(--panel)',borderBottom:'1px solid var(--border)',padding:'0 24px',height:56,display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0},
    tabs: {display:'flex',gap:4},
    tab: (a) => ({padding:'6px 16px',borderRadius:8,fontSize:13,fontWeight:600,cursor:'pointer',border:'none',background:a?'#0a0a0a':'transparent',color:a?'#fff':'var(--text-muted)',fontFamily:'inherit',transition:'.15s'}),
    main: {display:'flex',flex:1,overflowY:'auto',justifyContent:'center'},
    left: {width:'100%',maxWidth:820,flexShrink:0,display:'flex',flexDirection:'column',background:'var(--bg)',padding:'0 20px'},
    section: {borderBottom:'1px solid var(--border)',padding:'16px 20px'},
    sTitle: {fontSize:11,fontWeight:700,color:'var(--text-faint)',textTransform:'uppercase',letterSpacing:'.08em',marginBottom:12},
    label: {fontSize:10,fontWeight:600,color:'var(--text-muted)',textTransform:'uppercase',letterSpacing:'.06em',display:'block',marginBottom:5},
    input: {background:'var(--input-bg)',border:'1px solid var(--border)',borderRadius:8,padding:'9px 12px',color:'var(--text)',fontSize:13,fontFamily:'inherit',outline:'none',width:'100%'},
    select: {background:'var(--input-bg)',border:'1px solid var(--border)',borderRadius:8,padding:'9px 12px',color:'var(--text)',fontSize:13,fontFamily:'inherit',outline:'none',width:'100%',cursor:'pointer'},
    row2: {display:'grid',gridTemplateColumns:'1fr 1fr',gap:10},
    uploadRow: {display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:8},
    uploadZone: {border:'1px dashed var(--border)',borderRadius:10,padding:'14px 10px',textAlign:'center',cursor:'pointer',display:'flex',flexDirection:'column',alignItems:'center',gap:6,position:'relative',background:'var(--input-bg)'},
    status: (t) => ({fontSize:12,padding:'8px 12px',borderRadius:8,marginTop:8,background:t==='ok'?'#f0fdf4':t==='warn'?'#fffbeb':'#fef2f2',border:`1px solid ${t==='ok'?'#bbf7d0':t==='warn'?'#fde68a':'#fecaca'}`,color:t==='ok'?'#166534':t==='warn'?'#92400e':'#991b1b'}),
    publishArea: {padding:'16px 20px',marginTop:'auto',borderTop:'1px solid var(--border)'},
    btnGreen: {background:'#16a34a',color:'#fff',border:'none',borderRadius:10,padding:'13px 20px',fontWeight:700,fontSize:14,cursor:'pointer',fontFamily:'inherit',width:'100%',marginBottom:8},
    btnDark: {background:'#0a0a0a',color:'#fff',border:'none',borderRadius:8,padding:'9px 14px',fontWeight:500,fontSize:12,cursor:'pointer',fontFamily:'inherit'},
    btnOutline: {background:'transparent',border:'1px solid var(--border)',color:'var(--text)',borderRadius:8,padding:'9px 14px',fontWeight:500,fontSize:12,cursor:'pointer',fontFamily:'inherit'},
    linkBox: {background:'var(--input-bg)',border:'1px solid var(--border)',borderRadius:8,padding:10,display:'flex',alignItems:'center',gap:8,marginTop:8},
    right: {flex:1,position:'relative',overflow:'hidden',background:'#f3f4f6',display:'flex',flexDirection:'column'},
    iframe: {width:'100%',flex:1,border:'none',display:'block',background:'#fff'},
  }

  const Field = ({ label, children }) => (
    <div style={{display:'flex',flexDirection:'column',gap:5}}><label style={S.label}>{label}</label>{children}</div>
  )

if (tab === 'tncupdate') return (
    <div className="nf-admin" data-theme={theme} style={{position:'fixed',inset:0,overflowY:'auto',background:'var(--bg)',color:'var(--text)',fontFamily:'-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'}}>
      <ThemeVars />
            <TncUpdatePage2 id={updateId} onBack={() => setTab('home')} CheckoutImageField={CheckoutImageField} uploadCheckoutImage={uploadCheckoutImage} />
    </div>
  )
if (tab === 'settings') return <SettingsPage onBack={() => setTab(prevTab.current)} />
if (tab === 'stats') return <StatsPage onBack={() => setTab('zentrale')} />
if (tab === 'bericht') return <DavidPage onBack={() => setTab('zentrale')} />
if (tab === 'content') return <ContentPage onBack={() => setTab('zentrale')} />
if (tab === 'ads') return <AdsPage onBack={() => setTab('zentrale')} />
if (tab === 'wissen') return <SettingsPage initial="wissen" onBack={() => setTab('zentrale')} />
if (tab === 'zentrale') return (
        <ZentraleFrame offers={offers} setTab={setTab} onRefresh={loadOffers} onLogout={() => setAuthed(false)} mIsRed={mIsRed} mStatus={mStatus} mId={mId} mBought={mBought}
      onOpenOffer={(t, pre) => { setTab('create'); setTncLink(t); handleTNC(t, pre) }}
      onOpenUpdate={(u) => { setUpdateId(u); setTab('tncupdate') }} />
  )
if (tab === 'home') return (
    <div className="nf-admin" data-theme={theme} style={{position:'fixed',inset:0,overflowY:'auto',background:'var(--bg)',color:'var(--text)',fontFamily:'-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'}}>
      <ThemeVars />
      <HomePage offers={offers} setTab={setTab} setManageStatus={setManageStatus} theme={theme} toggleTheme={toggleTheme} onLogout={() => setAuthed(false)} />
    </div>
  )

if (tab === 'manage') return (
    <ManagePage
      offers={offers}
      loadingOffers={loadingOffers}
      loadOffers={loadOffers}
      setTab={setTab}
      theme={theme}
      toggleTheme={toggleTheme}
      onLogout={() => setAuthed(false)}
      updateStatus={updateStatus}
      toggleOffer={toggleOffer}
      deleteOffer={deleteOffer}
      initialSel={manageSel}
      initialStatus={manageStatus}
    />
  )

  return (
    <CreatePage fRef={fRef} formKey={formKey} updText={updText} updSelect={updSelect} selects={selects} toggleColor={toggleColor}
      imgSrcs={imgSrcs} setImgSrcs={setImgSrcs} checkoutImg={checkoutImg} setCheckoutImg={setCheckoutImg}
      tncLink={tncLink} setTncLink={setTncLink} handleTNC={handleTNC} parseStatus={parseStatus} handlePDF={handlePDF} resetForm={resetForm}
      origVk={origVk} setOrigVk={setOrigVk} endPrice={endPrice} setEndPrice={setEndPrice} mk={mk} markup={markup} bwNew={bwNew}
      sizeRows={sizeRows} setSizeRows={setSizeRows} priceInputs={priceInputs} updPrice={updPrice} prices={prices}
      openPreview={openPreview} previewLoading={previewLoading} showPreviewModal={showPreviewModal} setShowPreviewModal={setShowPreviewModal}
      publish={publish} offers={offers} setTab={setTab} theme={theme} toggleTheme={toggleTheme} onLogout={() => setAuthed(false)}
      onOpenOffer={(id) => { loadOffers(); setManageSel(id); setTab('manage') }} />
  )
}
