import { supabase } from './supabase'

export async function uploadFile(bucket: string, file: File, path?: string): Promise<string> {
  const ext = file.name.split('.').pop() ?? 'bin'
  const key = path ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage.from(bucket).upload(key, file, { upsert: false })
  if (error) throw error
  const { data } = supabase.storage.from(bucket).getPublicUrl(key)
  return data.publicUrl
}
