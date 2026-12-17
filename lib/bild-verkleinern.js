import sharp from 'sharp'

// Bilder vor dem Speichern verkleinern (Supabase-Speicher sparen)
// - max. 2000 px an der längsten Seite
// - JPEG Qualität 85 (kein WebP, damit Bilder auch in Outlook-Mails laden)
// - PNG mit Transparenz bleibt PNG
// - bei Fehler oder Nicht-Bild: Original unverändert zurück
const MAX = 2000

export async function bildVerkleinern(buffer, type = '') {
  try {
    if (!buffer?.length || !/^image\/(jpeg|jpg|png|webp)$/i.test(type)) return { buffer, type, ext: null }
    const img = sharp(buffer, { failOn: 'none' }).rotate()
    const meta = await img.metadata()
    const resized = img.resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true })
    let out, outType, ext
    if (meta.hasAlpha && meta.format === 'png') {
      out = await resized.png({ compressionLevel: 9, palette: true, quality: 90 }).toBuffer()
      outType = 'image/png'; ext = 'png'
    } else {
      out = await resized.flatten({ background: '#ffffff' }).jpeg({ quality: 85, mozjpeg: true }).toBuffer()
      outType = 'image/jpeg'; ext = 'jpg'
    }
    // Nur nehmen, wenn es wirklich kleiner geworden ist
    if (out.length >= buffer.length) return { buffer, type, ext: null }
    return { buffer: out, type: outType, ext }
  } catch (e) {
    console.error('bildVerkleinern', e)
    return { buffer, type, ext: null }
  }
}
