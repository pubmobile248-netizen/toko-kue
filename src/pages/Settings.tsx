import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { uploadFile } from '@/lib/storage'
import { Button, Input, Card, Label, Select } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { useStoreSettings, StoreInfo } from '@/hooks/useStoreSettings'
import { toast } from 'sonner'
import { Store, ShieldCheck, Users, Upload, Loader2 } from 'lucide-react'
import type { Profile } from '@/lib/types'

const PRINTER_SIZES = ['58', '80']

export default function Settings() {
  const { role, profile, refreshProfile } = useAuth()
  const isOwner = role === 'OWNER'
  const isManager = role === 'OWNER' || role === 'ADMIN'
  const { settings, save, reload } = useStoreSettings()
  const [form, setForm] = useState<StoreInfo>(settings)
  const [saving, setSaving] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<'toko' | 'pengguna'>('toko')
  const [users, setUsers] = useState<Profile[]>([])

  useEffect(() => { setForm(settings) }, [settings])

  const loadUsers = async () => {
    const { data } = await supabase.from('profiles').select('*').order('full_name')
    setUsers((data ?? []) as Profile[])
  }
  useEffect(() => { if (isManager) loadUsers() }, [isManager])

  const uploadLogo = async (file: File) => {
    setUploadingLogo(true)
    try {
      const url = await uploadFile('product-photos', file, `store/logo-${Date.now()}.${file.name.split('.').pop() ?? 'png'}`)
      setForm(f => ({ ...f, logo_url: url }))
      toast.success('Logo diunggah — klik Simpan Pengaturan untuk menerapkan')
    } catch (e: any) { toast.error(e.message ?? 'Upload gagal') }
    setUploadingLogo(false)
  }

  const saveStore = async () => {
    setSaving(true)
    const { error } = await supabase.from('store_settings').upsert(
      { key: 'store', value: form as unknown as Record<string, unknown>, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    )
    setSaving(false)
    if (error) toast.error('Gagal menyimpan: ' + error.message)
    else { await reload(); toast.success('Pengaturan toko disimpan') }
  }

  const updateUserRole = async (u: Profile, newRole: string) => {
    await supabase.from('profiles').update({ role: newRole }).eq('id', u.id)
    toast.success(`${u.full_name} → ${newRole}`)
    loadUsers()
  }

  const toggleUser = async (u: Profile) => {
    await supabase.from('profiles').update({ is_active: !u.is_active }).eq('id', u.id)
    loadUsers()
  }

  if (!isManager) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Pengaturan</h1>
        <Card className="p-6 text-center text-gray-500">
          <ShieldCheck className="h-10 w-10 mx-auto mb-2 text-gray-300" />
          Halaman pengaturan hanya untuk OWNER/ADMIN.
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Pengaturan</h1>
      <div className="flex gap-2">
        <Button size="sm" variant={tab === 'toko' ? 'default' : 'outline'} onClick={() => setTab('toko')}><Store className="h-4 w-4" /> Toko</Button>
        <Button size="sm" variant={tab === 'pengguna' ? 'default' : 'outline'} onClick={() => setTab('pengguna')}><Users className="h-4 w-4" /> Pengguna</Button>
      </div>

      {tab === 'toko' && (
        <Card className="p-6 max-w-2xl">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5"><Label>Nama Toko</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label>Logo Toko</Label>
              <div className="flex items-center gap-3">
                <div className="h-16 w-16 rounded-xl border border-gray-200 bg-gray-50 flex items-center justify-center overflow-hidden shrink-0">
                  {form.logo_url ? <img src={form.logo_url} className="h-full w-full object-contain" alt="logo" /> : <Store className="h-7 w-7 text-gray-300" />}
                </div>
                <div className="flex-1 space-y-2">
                  <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
                  <Button type="button" variant="outline" size="sm" onClick={() => logoInputRef.current?.click()} disabled={uploadingLogo}>
                    {uploadingLogo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload Logo
                  </Button>
                  <Input value={form.logo_url} onChange={e => setForm({ ...form, logo_url: e.target.value })} placeholder="…atau tempel URL logo" className="h-9 text-xs" />
                </div>
              </div>
            </div>
            <div className="sm:col-span-2 space-y-1.5"><Label>Alamat</Label><Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>WhatsApp</Label><Input value={form.whatsapp} onChange={e => setForm({ ...form, whatsapp: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Email</Label><Input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Nomor Rekening</Label><Input value={form.bank_accounts} onChange={e => setForm({ ...form, bank_accounts: e.target.value })} placeholder="BCA 123456 a.n. Toko" /></div>
            <div className="space-y-1.5"><Label>Gambar QRIS URL</Label><Input value={form.qris_url} onChange={e => setForm({ ...form, qris_url: e.target.value })} placeholder="https://..." /></div>
            <div className="space-y-1.5"><Label>Ukuran Printer Struk</Label>
              <Select value={form.printer_size} onChange={e => setForm({ ...form, printer_size: e.target.value as '58' | '80' })}>
                <option value="58">Thermal 58mm</option><option value="80">Thermal 80mm</option>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Pajak (%)</Label><Input type="number" min="0" step="0.1" value={form.tax_percent} onChange={e => setForm({ ...form, tax_percent: Number(e.target.value) || 0 })} /></div>
            <div className="space-y-1.5"><Label>Batas Stok Minimum Default</Label><Input type="number" min="0" value={form.min_stock_default} onChange={e => setForm({ ...form, min_stock_default: Number(e.target.value) || 0 })} /></div>
            <div className="space-y-1.5"><Label>Zona Waktu</Label>
              <Select value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })}>
                <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
              </Select>
            </div>
          </div>
          {isOwner ? (
            <Button className="mt-6" onClick={saveStore} disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</Button>
          ) : (
            <p className="mt-4 text-xs text-amber-600">Hanya OWNER yang dapat mengubah pengaturan toko.</p>
          )}
        </Card>
      )}

      {tab === 'pengguna' && (
        <Card className="p-6 max-w-2xl">
          {!isOwner ? <p className="text-sm text-amber-600">Hanya OWNER yang dapat mengubah role pengguna.</p> : null}
          <div className="space-y-3">
            {users.map(u => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0">
                <div>
                  <p className="font-medium">{u.full_name || '(tanpa nama)'} {u.id === profile?.id && <span className="text-xs text-gray-400">(Anda)</span>}</p>
                  <p className="text-xs text-gray-400">{u.is_active ? 'Aktif' : 'Nonaktif'}</p>
                </div>
                {isOwner ? (
                  <div className="flex gap-2 items-center">
                    <Select className="h-8 w-32 text-xs" value={u.role} onChange={e => updateUserRole(u, e.target.value)}>
                      <option value="OWNER">OWNER</option><option value="ADMIN">ADMIN</option><option value="KASIR">KASIR</option>
                    </Select>
                    <Button size="sm" variant={u.is_active ? 'outline' : 'secondary'} onClick={() => toggleUser(u)}>
                      {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs font-semibold px-2 py-1 rounded bg-gray-100">{u.role}</span>
                )}
              </div>
            ))}
            {!users.length && <p className="text-sm text-gray-400">Belum ada pengguna lain.</p>}
          </div>
          <p className="mt-4 text-xs text-gray-400">
            Untuk menambah pengguna baru: buat user di Supabase Dashboard → Authentication → Users, lalu atur role di sini.
          </p>
        </Card>
      )}
    </div>
  )
}
