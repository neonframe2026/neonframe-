'use client'
import { useEffect, useRef, useState } from 'react'
import { authClient } from '../../lib/admin-auth'
import { openRecCount } from './ads-page'

// Die 3D-Zentrale (public/zentrale.html) im Admin anzeigen und mit echten Daten füttern
export default function ZentraleFrame({ offers, setTab, onRefresh, onLogout, mIsRed, mStatus, mId, mBought, onOpenOffer, onOpenUpdate }) {
  const ref = useRef(null)
  const [tasks, setTasks] = useState([])
  const tasksRef = useRef([])
  // System-Warnungen (Make / Google) für die Glocke
  const [al, setAl] = useState([])
  const alRef = useRef([])
  const loadAl = async () => { try { const j = await (await fetch('/api/make-alert', { headers: await authHdr() })).json(); if (Array.isArray(j)) { alRef.current = j; setAl(j) } } catch {} }
  // Eingeloggter Benutzer (Name + Rolle für den Header)
  const [user, setUser] = useState(null)
  const userRef = useRef(null)
  useEffect(() => {
    authClient()?.auth.getUser().then(({ data }) => {
      const u = data?.user; if (!u) return
      const m = u.app_metadata || {}, um = u.user_metadata || {}
      userRef.current = { email: u.email, name: um.name || m.name || '', role: m.role === 'admin' ? 'admin' : 'staff' }
      setUser(userRef.current)
    }).catch(() => {})
  }, [])
  const [fu, setFu] = useState(null)
  const fuRef = useRef(null)
  // Anna (Einkauf): Anfragen aus dem Konfigurator
  // Push-Nachrichten aufs Handy (installierte App oder Browser mit Push)
  const [push, setPush] = useState('hidden')
  const authHdr = async () => { const { data } = await authClient().auth.getSession(); return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data?.session?.access_token || '') } }
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return
    if (!window.matchMedia('(pointer: coarse)').matches) return // nur am Handy
    try { if (localStorage.getItem('nf_push_hide') === '1') return } catch {}
    navigator.serviceWorker.register('/sw.js').then(async (reg) => {
      const sub = await reg.pushManager.getSubscription()
      if (sub) { fetch('/api/push', { method: 'POST', headers: await authHdr(), body: JSON.stringify({ sub }) }).catch(() => {}); setPush('on') }
      else if (Notification.permission !== 'denied') setPush('offer')
    }).catch(() => {})
  }, [])
  const enablePush = async () => {
    setPush('busy')
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { setPush('offer'); alert('Benachrichtigungen wurden nicht erlaubt.'); return }
      const { key } = await (await fetch('/api/push')).json()
      if (!key) throw new Error('Push ist noch nicht eingerichtet (Schlüssel fehlen in Vercel)')
      const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - key.length % 4) % 4))
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) })
      const h = await authHdr()
      const j = await (await fetch('/api/push', { method: 'POST', headers: h, body: JSON.stringify({ sub }) })).json()
      if (j.error) throw new Error(j.error)
      await fetch('/api/push', { method: 'POST', headers: h, body: JSON.stringify({ test: true }) })
      setPush('on')
    } catch (e) { alert('Fehler: ' + e.message); setPush('offer') }
  }
  const hidePush = () => { try { localStorage.setItem('nf_push_hide', '1') } catch {} ; setPush('hidden') }
  const [small, setSmall] = useState(false)
  useEffect(() => { setSmall(window.innerWidth < 700) }, [])

  const [ek, setEk] = useState(null)
  const ekRef = useRef(null)
  const ekApi = async (method, body) => {
    const { data } = await authClient().auth.getSession()
    const r = await fetch('/api/einkauf', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data?.session?.access_token || '') }, body: body ? JSON.stringify(body) : undefined })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.error) throw new Error(j.error || 'Fehler')
    return j
  }
  const loadEk = () => ekApi('GET').then(j => { ekRef.current = j; setEk(j) }).catch(() => {})
  // Sarah (Kundenservice, Posteingang)
  const [sh, setSh] = useState(null)
  const shRef = useRef(null)
  const shApi = async (method, body) => {
    const { data } = await authClient().auth.getSession()
    const r = await fetch('/api/sarah', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data?.session?.access_token || '') }, body: body ? JSON.stringify(body) : undefined })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.error) throw new Error(j.error || 'Fehler')
    return j
  }
  const loadSh = () => shApi('GET').then(j => { shRef.current = j; setSh(j) }).catch(() => {})
  // Jonas (Instagram & Facebook)
  const [jo, setJo] = useState(null)
  const joRef = useRef(null)
  const joApi = async (method, body) => {
    const { data } = await authClient().auth.getSession()
    const r = await fetch('/api/jonas', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data?.session?.access_token || '') }, body: body ? JSON.stringify(body) : undefined })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.error) throw new Error(j.error || 'Fehler')
    return j
  }
  // Creative Studio (Mia + Noah)
  const [cr, setCr] = useState(null)
  const crRef = useRef(null)
  const crApi = async (method, body) => {
    const { data } = await authClient().auth.getSession()
    const r = await fetch('/api/creative', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data?.session?.access_token || '') }, body: body ? JSON.stringify(body) : undefined })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.error) throw new Error(j.error || 'Fehler')
    return j
  }
  const loadCr = () => crApi('GET').then(j => { crRef.current = j; setCr(j) }).catch(() => {})
  // Strategie & Planung (David + Clara)
  const [st, setSt] = useState(null)
  const stRef = useRef(null)
  const stApi = async (method, body) => {
    const { data } = await authClient().auth.getSession()
    const r = await fetch('/api/strategie', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (data?.session?.access_token || '') }, body: body ? JSON.stringify(body) : undefined })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.error) throw new Error(j.error || 'Fehler')
    return j
  }
  const loadSt = () => stApi('GET').then(j => { stRef.current = j; setSt(j) }).catch(() => {})
  // Statistik (Felix): Umsatz + Gewinn im aktuellen Monat
  const [sx, setSx] = useState(null)
  const sxRef = useRef(null)
  const loadSx = async () => {
    try {
      const { data } = await authClient().auth.getSession()
      const r = await fetch('/api/stats', { headers: { Authorization: 'Bearer ' + (data?.session?.access_token || '') } })
      if (!r.ok) return
      const j = await r.json(), n = new Date()
      const l = (j.orders || []).filter(o => { const d = new Date(o.date); return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() })
      const v = { n: l.length, rev: l.reduce((a, o) => a + o.revenue, 0), profit: l.reduce((a, o) => a + o.profit, 0) }
      sxRef.current = v; setSx(v)
    } catch {}
  }
  // Ads-Analyse (Paul): Werbekosten + Anfragen diese Woche, offene Empfehlungen
  const [ax, setAx] = useState(null)
  const axRef = useRef(null)
  const loadAx = async () => {
    try {
      const { data } = await authClient().auth.getSession()
      const h = { Authorization: 'Bearer ' + (data?.session?.access_token || '') }
      const p2 = (n) => String(n).padStart(2, '0'), iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
      const t = new Date(), mon = new Date(t); mon.setDate(t.getDate() - (t.getDay() + 6) % 7)
      const from = new Date(t); from.setDate(t.getDate() - 29)
      const [r1, r2] = await Promise.all([fetch(`/api/ads?since=${iso(from)}&until=${iso(t)}`, { headers: h }), fetch('/api/ads/action', { headers: h })])
      if (!r1.ok) return
      const j = await r1.json(), act = r2.ok ? await r2.json() : {}
      const wk = (j.days || []).filter(d => d.date >= iso(mon))
      const v = { spend: wk.reduce((a, d) => a + d.spend, 0), leads: wk.reduce((a, d) => a + d.leads, 0), live: (j.ads || []).filter(a => a.status === 'ACTIVE').length, open: openRecCount(j, act.ignored || []) }
      axRef.current = v; setAx(v)
    } catch {}
  }
  const loadJo = () => joApi('GET').then(j => { joRef.current = j; setJo(j) }).catch(() => {})
  const loadFu = () => fetch('/api/followup').then(r => r.json()).then(j => { if (Array.isArray(j.approve)) { fuRef.current = j; setFu(j) } }).catch(() => {})

  // Offene Aufgaben der Agenten laden (und jede Minute neu)
  useEffect(() => {
    let alive = true
    const load = () => fetch('/api/agent-tasks').then(r => r.json()).then(j => { if (alive && Array.isArray(j)) { tasksRef.current = j; setTasks(j) } }).catch(() => {})
    load(); loadFu(); loadEk(); loadSh(); loadJo(); loadCr(); loadSt(); loadSx(); loadAx(); loadAl()
    const t = setInterval(() => { load(); loadFu(); loadEk(); loadSh(); loadJo(); loadCr(); loadSt(); loadAl() }, 120000)
    const t2 = setInterval(loadAx, 600000) // Meta-Zahlen alle 10 Minuten
    return () => { alive = false; clearInterval(t); clearInterval(t2) }
  }, [])

  const send = () => {
    const w = ref.current?.contentWindow
    if (!w) return
    const row = (o) => ({
      oid: o.id,
      nr: o.offer_num || mId(o),
      name: o.project || 'ohne Projekt',
      status: mStatus(o.status).label,
      cls: mIsRed(o) ? 'wait' : mBought(o) ? 'ok' : 'open',
    })
    const week = Date.now() - 7 * 86400000
    w.postMessage({
      type: 'nf-data',
      user: userRef.current || undefined,
      tasks: tasksRef.current.map(t => ({ id: t.id, type: t.type, tnc: t.tnc_id, name: t.project || 'ohne Projekt', email: t.email || '', at: t.created_at })),
      orders: offers.slice(0, 8).map(row),
      fu: fuRef.current || undefined,
      ek: ekRef.current || undefined,
      sh: shRef.current || undefined,
      jo: joRef.current || undefined,
      cr: crRef.current || undefined,
      st: stRef.current || undefined,
      al: alRef.current,
      sx: sxRef.current || undefined,
      ax: axRef.current || undefined,
      due: fuRef.current ? fuRef.current.approve.map(a => ({ nr: a.nr, name: a.name, status: a.label, cls: 'wait' })) : [],
      stats: {
        total: offers.length,
        open: offers.filter(o => !mBought(o) && o.published).length,
        week: offers.filter(o => new Date(o.created_at).getTime() > week).length,
      },
    }, window.location.origin)
  }

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return
      if (e.data?.type === 'nf-ready') send()
      if (e.data?.type === 'nf-nav') setTab(e.data.tab)
      if (e.data?.type === 'nf-refresh') { fetch('/api/agent-tasks').then(r => r.json()).then(j => { if (Array.isArray(j)) { tasksRef.current = j; setTasks(j) } }).catch(() => {}); loadFu(); loadEk(); loadSh(); loadJo(); loadCr(); loadSt(); loadAl(); onRefresh && onRefresh() }
      if (e.data?.type === 'nf-logout') onLogout()
      if (e.data?.type === 'nf-open') {
        const t = tasksRef.current.find(x => x.id === e.data.id)
        if (!t) return
        if (t.type === 'update') onOpenUpdate(t.tnc_id)
        else onOpenOffer(t.tnc_id, { project: t.project || '', email: t.email || '' })
      }
      if (e.data?.type === 'nf-fu' && e.data.action === 'plan') {
        fetch('/api/followup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'plan', ids: e.data.ids, at: e.data.at }) })
          .then(r => r.json()).then(j => { if (j.error) alert('Fehler: ' + j.error) }).catch(err => alert('Fehler: ' + err.message)).finally(loadFu)
        return
      }
      if (e.data?.type === 'nf-fu') {
        const ids = e.data.action === 'all' ? (fuRef.current?.approve || []).map(a => a.id) : e.data.ids || [e.data.id]
        const action = e.data.action === 'skip' ? 'skip' : e.data.action === 'wa' ? 'wa_done' : 'send'
        ;(async () => {
          const errs = []
          for (const id of ids) {
            const j = await fetch('/api/followup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id, now: e.data.action === 'now' }) }).then(r => r.json()).catch(err => ({ error: err.message }))
            if (j.error) errs.push(j.error)
          }
          if (errs.length) alert('Fehler: ' + errs.join(', '))
          loadFu()
        })()
      }
      if (e.data?.type === 'nf-ek') {
        const { action, id, fields } = e.data
        ekApi('PATCH', { action, id, fields })
          .then(j => ref.current?.contentWindow?.postMessage({ type: 'nf-ek-res', id, action, ok: true, tnc: j.tnc || '', colors: j.colors || [] }, window.location.origin))
          .catch(err => ref.current?.contentWindow?.postMessage({ type: 'nf-ek-res', id, action, ok: false, error: err.message }, window.location.origin))
          .finally(loadEk)
      }
      if (e.data?.type === 'nf-sh') {
        const { action, id, text } = e.data
        shApi('POST', { action, id, text })
          .then(() => ref.current?.contentWindow?.postMessage({ type: 'nf-sh-res', id, action, ok: true }, window.location.origin))
          .catch(err => ref.current?.contentWindow?.postMessage({ type: 'nf-sh-res', id, action, ok: false, error: err.message }, window.location.origin))
          .finally(loadSh)
      }
      if (e.data?.type === 'nf-st') {
        const { type, ...body } = e.data
        stApi('POST', body)
          .then(j => ref.current?.contentWindow?.postMessage({ type: 'nf-st-res', action: body.action, ok: true, ...j }, window.location.origin))
          .catch(err => ref.current?.contentWindow?.postMessage({ type: 'nf-st-res', action: body.action, ok: false, error: err.message }, window.location.origin))
          .finally(loadSt)
      }
      if (e.data?.type === 'nf-cr') {
        const { action, file, ...rest } = e.data
        const res = (ok, error) => ref.current?.contentWindow?.postMessage({ type: 'nf-cr-res', action, id: rest.id, ok, error }, window.location.origin)
        ;(async () => {
          if (action === 'upload') {
            // Datei direkt in den Speicher laden, danach als fertig markieren
            const up = await crApi('POST', { action: 'upload', id: rest.id, name: file?.name, mime: file?.type })
            const r = await fetch(up.url, { method: 'PUT', headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'true' }, body: file })
            if (!r.ok) throw new Error('Upload fehlgeschlagen (' + r.status + ')')
            await crApi('POST', { action: 'uploaded', id: rest.id, path: up.path, mime: file.type })
          } else await crApi('POST', { action, ...rest })
        })().then(() => res(true)).catch(err => res(false, err.message)).finally(loadCr)
      }
      if (e.data?.type === 'nf-jo') {
        const { action, id, text } = e.data
        joApi('POST', { action, id, text })
          .then(() => ref.current?.contentWindow?.postMessage({ type: 'nf-jo-res', id, action, ok: true }, window.location.origin))
          .catch(err => ref.current?.contentWindow?.postMessage({ type: 'nf-jo-res', id, action, ok: false, error: err.message }, window.location.origin))
          .finally(loadJo)
      }
      if (e.data?.type === 'nf-alert-dismiss') { alRef.current = alRef.current.filter(x => x.id !== e.data.id); setAl(alRef.current); authHdr().then(h => fetch('/api/make-alert?id=' + encodeURIComponent(e.data.id), { method: 'PATCH', headers: h })).catch(() => {}) }
      if (e.data?.type === 'nf-alert-retry') {
        const { id, anfrage } = e.data
        const back = (ok, error) => ref.current?.contentWindow?.postMessage({ type: 'nf-alert-retry-res', id, ok, error }, window.location.origin)
        authHdr().then(h => fetch('/api/anfrage?id=' + encodeURIComponent(anfrage), { method: 'PUT', headers: h }).then(async r => {
          const j = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status)
          alRef.current = alRef.current.filter(x => x.id !== id); setAl(alRef.current)
          await fetch('/api/make-alert?id=' + encodeURIComponent(id), { method: 'PATCH', headers: h })
          back(true)
        })).catch(err => back(false, err.message))
      }
      if (e.data?.type === 'nf-dismiss') fetch('/api/agent-tasks?id=' + encodeURIComponent(e.data.id), { method: 'PATCH' }).then(() => {
        tasksRef.current = tasksRef.current.filter(x => x.id !== e.data.id); setTasks(tasksRef.current)
      })
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [offers])

  useEffect(() => { send() }, [offers, tasks, fu, user, ek, sh, jo, cr, st, sx, ax, al])

  return (
    <>
    <iframe
      ref={ref}
      src="/zentrale.html"
      title="NeonFrame Zentrale"
      onLoad={send}
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', border: 0, background: '#050a17' }}
    />
    {(push === 'offer' || push === 'busy') && (
      <div style={{ position: 'fixed', left: 12, bottom: small ? 70 : 18, zIndex: 20, display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(8,16,36,.94)', border: '1px solid #2f5a9e', borderRadius: 999, padding: 4, boxShadow: '0 6px 24px rgba(0,0,0,.5)', fontFamily: '-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif' }}>
        <button onClick={enablePush} disabled={push === 'busy'} style={{ background: 'linear-gradient(145deg,#7fe0ff,#3aa8ff 45%,#1f5fd6)', color: '#fff', border: 0, borderRadius: 999, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
          {push === 'busy' ? 'Wird aktiviert...' : '🔔 Push-Nachrichten aktivieren'}
        </button>
        <button onClick={hidePush} aria-label="Ausblenden" style={{ background: 'transparent', color: '#8fa3c7', border: 0, fontSize: 18, padding: '0 8px', cursor: 'pointer' }}>×</button>
      </div>
    )}
    </>
  )
}
