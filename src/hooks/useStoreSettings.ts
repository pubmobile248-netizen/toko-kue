import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export interface StoreInfo {
  name: string
  logo_url: string
  address: string
  whatsapp: string
  email: string
  bank_accounts: string
  qris_url: string
  printer_size: '58' | '80'
  timezone: string
  tax_percent: number
  discount_enabled: boolean
  min_stock_default: number
}

const DEFAULTS: StoreInfo = {
  name: 'Toko Kue Lebaran', logo_url: '', address: '', whatsapp: '', email: '',
  bank_accounts: '', qris_url: '', printer_size: '80', timezone: 'Asia/Jakarta',
  tax_percent: 0, discount_enabled: true, min_stock_default: 10,
}

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreInfo>(DEFAULTS)
  const [loading, setLoading] = useState(true)

  const reload = async () => {
    const { data } = await supabase.from('store_settings').select('value').eq('key', 'store').maybeSingle()
    if (data?.value) setSettings({ ...DEFAULTS, ...(data.value as Partial<StoreInfo>) })
    setLoading(false)
  }

  useEffect(() => { reload() }, [])

  const save = async (s: StoreInfo) => {
    await supabase.from('store_settings').upsert(
      { key: 'store', value: s as unknown as Record<string, unknown>, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    )
    setSettings(s)
  }

  return { settings, loading, save, reload }
}
