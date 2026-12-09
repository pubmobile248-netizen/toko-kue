import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!supabaseUrl || !supabaseAnonKey) {
  // Jangan crash total — tampilkan peringatan di UI lewat error saat query.
  console.warn('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY belum diisi. Isi file .env')
}

export const supabase = createClient(supabaseUrl || 'https://placeholder.supabase.co', supabaseAnonKey || 'placeholder')
