import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { bildVerkleinern } from '../../../lib/bild-verkleinern'

export async function POST(request) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
       (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  )

  const formData = await request.formData()
  const file = formData.get('file')
  const offerId = formData.get('offerId')

  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })

  const bytes = await file.arrayBuffer()
  // Bild verkleinern (max. 2000 px, JPEG 85) – spart Speicher
  const klein = await bildVerkleinern(Buffer.from(bytes), file.type)
  const buffer = klein.buffer
  const ext = klein.ext || file.name.split('.').pop()
  const fileName = `${offerId}-${Date.now()}.${ext}`

  const { error } = await supabase.storage
    .from('offer-images')
    .upload(fileName, buffer, { contentType: klein.type || file.type, upsert: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const { data: { publicUrl } } = supabase.storage
    .from('offer-images')
    .getPublicUrl(fileName)

  return NextResponse.json({ url: publicUrl })
}
