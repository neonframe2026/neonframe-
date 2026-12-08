// Mail an den Kunden: „Dein Angebot wurde aktualisiert“ (nach „Angebot bearbeiten“ → Speichern, nur wenn angehakt)
export function buildUpdateMail({ first, link, image, size, colors, usage, price, hasVariants, assets }) {
  const F = 'font-family:Arial,Helvetica,sans-serif;'
  const A = assets || 'https://angebote.neonframe.de/email'
  const eur = price ? Number(price).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €' : ''
  const specRows = [['Größe', size], ['Ausführung', usage], ['Farben', colors], ['Preis', eur]]
    .filter(([, v]) => v)
    .map(([l, v]) => `<tr><td width="100" valign="top" style="${F}padding:6px 0;font-size:14px;line-height:20px;font-weight:bold;color:#475569;width:100px">${l}:</td><td valign="top" style="${F}padding:6px 0;font-size:14px;line-height:20px;color:#111111">${v}</td></tr>`).join('')
  const imageCell = image ? `<td class="stack" width="160" valign="top" align="center" style="width:160px;padding:0 18px 0 0"><a href="${link}" target="_blank" style="text-decoration:none;border:0"><img class="stack-img" src="${image}" width="140" alt="Dein Angebot" style="display:block;width:140px;max-width:140px;height:auto;border:2px solid #0ea5e9;border-radius:10px;margin:0 auto"></a></td>` : ''
  const text = 'wir haben die Rückmeldung unserer Designer erhalten und dein Angebot angepasst. Die neue Variante findest du ab sofort direkt in deinem Angebot.'
    + (hasVariants ? ' Deine vorherige Variante ist natürlich weiterhin für dich verfügbar, so kannst du beide in Ruhe vergleichen.' : '')
  return `<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">
<style>:root{color-scheme:light only;supported-color-schemes:light only}@media (max-width:600px){.pad{padding:26px 20px 22px !important}.stack{display:block !important;width:100% !important;padding:0 !important}.stack-img{margin:0 auto 10px !important}.stack-spec{padding-top:12px !important}.btn{padding:16px 20px !important}.btntxt{font-size:16px !important}}</style></head>
<body style="margin:0;padding:0;background:#f4f4f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f4f5" style="background:#f4f4f5"><tr><td align="center" style="padding:32px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
<tr><td bgcolor="#09080a" style="background:#09080a;padding:0;font-size:0;line-height:0"><img src="${A}/header.png" width="600" alt="NeonFrame" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>
<tr><td class="pad" bgcolor="#ffffff" style="background:#ffffff;padding:36px 36px 28px">
<div style="${F}margin:0 0 16px;font-size:22px;line-height:28px;font-weight:bold;color:#111111">Hallo ${first},</div>
<div style="${F}margin:0 0 20px;font-size:15px;line-height:24px;color:#333333">${text}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f8fafc" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px"><tr><td style="padding:16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${imageCell}<td class="stack stack-spec" valign="middle"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${specRows}</table></td></tr></table>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="24" style="height:24px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" class="btn" bgcolor="#0ea5e9" style="background:#0ea5e9;border-radius:12px;padding:18px 40px"><a class="btntxt" href="${link}" target="_blank" style="${F}white-space:nowrap;font-size:18px;line-height:22px;font-weight:bold;color:#ffffff;text-decoration:none;display:inline-block"><span style="color:#ffffff;text-decoration:none">Angebot ansehen</span></a></td></tr></table>
</td></tr><tr><td height="30" style="height:30px;font-size:1px;line-height:1px">&nbsp;</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:0;line-height:0;font-size:0"><a href="mailto:info@neonframe.de" style="text-decoration:none;border:0"><img src="${A}/kontakt.png" width="528" alt="Noch Fragen? Antworte einfach auf diese E-Mail oder schreib an info@neonframe.de" style="display:block;width:100%;max-width:528px;height:auto;border:0;border-radius:12px"></a></td></tr></table>
<div style="${F}margin:26px 0 4px;font-size:15px;line-height:22px;color:#555555">Viele Grüße</div>
<div style="${F}margin:0;font-size:15px;line-height:22px;font-weight:bold;color:#111111">Dein NeonFrame-Team</div>
</td></tr>
<tr><td align="center" bgcolor="#f8fafc" style="${F}background:#f8fafc;border-top:1px solid #eeeeee;padding:20px 36px;font-size:12px;line-height:18px;color:#aaaaaa;border-radius:0 0 16px 16px"><a href="https://neonframe.de" style="color:#0ea5e9;text-decoration:none">neonframe.de</a> &nbsp;·&nbsp; <a href="mailto:info@neonframe.de" style="color:#0ea5e9;text-decoration:none">info@neonframe.de</a></td></tr>
</table></td></tr></table></body></html>`.replace(/>\s+</g, '><')
}
