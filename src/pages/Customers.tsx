import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Textarea, Spinner, EmptyState } from '@/components/ui'
import { rupiah, dateId } from '@/lib/format'
import { Plus, Search, Pencil, Trash2, Power } from 'lucide-react'
import { toast } from 'sonner'
import type { Customer } from '@/lib/types'

interface CustStats { total_trx: number; total_spent: number }

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [stats, setStats] = useState<Record<string, CustStats>>({})
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [form, setForm] = useState({ name: '', whatsapp: '', address: '', notes: '' })

  const load = async () => {
    const { data } = await supabase.from('customers').select('*').order('name')
    setCustomers((data ?? []) as Customer[])
    // statistik belanja per pelanggan
    const { data: txRows } = await supabase.from('transactions')
      .select('customer_id, total').eq('status', 'COMPLETED').not('customer_id', 'is', null)
    const txs = (txRows ?? []) as { customer_id: string; total: number }[]
    const map: Record<string, CustStats> = {}
    txs.forEach(t => {
      const c = map[t.customer_id!] ?? { total_trx: 0, total_spent: 0 }
      c.total_trx++; c.total_spent += Number(t.total)
      map[t.customer_id!] = c
    })
    setStats(map)
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => customers.filter(c =>
    !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.whatsapp ?? '').includes(search)
  ), [customers, search])

  const openCreate = () => { setEditing(null); setForm({ name: '', whatsapp: '', address: '', notes: '' }); setDialogOpen(true) }
  const openEdit = (c: Customer) => {
    setEditing(c)
    setForm({ name: c.name, whatsapp: c.whatsapp ?? '', address: c.address ?? '', notes: c.notes ?? '' })
    setDialogOpen(true)
  }

  const save = async () => {
    if (!form.name.trim()) { toast.error('Nama wajib diisi'); return }
    const payload = { name: form.name, whatsapp: form.whatsapp || null, address: form.address || null, notes: form.notes || null }
    const { error } = editing
      ? await supabase.from('customers').update(payload).eq('id', editing.id)
      : await supabase.from('customers').insert(payload)
    if (error) toast.error(error.message); else { toast.success('Tersimpan'); setDialogOpen(false); load() }
  }

  const remove = async (c: Customer) => {
    if (!confirm(`Hapus pelanggan "${c.name}"?`)) return
    const { error } = await supabase.from('customers').delete().eq('id', c.id)
    if (error) {
      // masih punya riwayat transaksi → nonaktifkan saja
      if (confirm('Pelanggan punya riwayat transaksi. Nonaktifkan saja?')) {
        await supabase.from('customers').update({ is_active: false }).eq('id', c.id)
        toast.success('Pelanggan dinonaktifkan')
      } else toast.error(error.message)
    } else toast.success('Pelanggan dihapus')
    load()
  }

  const toggleActive = async (c: Customer) => {
    await supabase.from('customers').update({ is_active: !c.is_active }).eq('id', c.id)
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Pelanggan</h1>
        <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> Tambah</Button>
      </div>
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input className="pl-9" placeholder="Cari pelanggan..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> :
          filtered.length ? (
            <Table>
              <THead><TR><TH>Nama</TH><TH>WhatsApp</TH><TH>Alamat</TH><TH className="text-right">Total Belanja</TH><TH className="text-right">Trx</TH><TH className="w-16"></TH></TR></THead>
              <TBody>
                {filtered.map(c => (
                  <TR key={c.id}>
                    <TD className="font-medium">{c.name}</TD>
                    <TD className="text-sm">{c.whatsapp ?? '-'}</TD>
                    <TD className="text-sm text-gray-500 max-w-[200px] truncate">{c.address ?? '-'}</TD>
                    <TD className="text-right font-medium">{rupiah(stats[c.id]?.total_spent ?? 0)}</TD>
                    <TD className="text-right">{stats[c.id]?.total_trx ?? 0}</TD>
                    <TD>
                      <div className="flex gap-1 justify-end">
                        {!c.is_active && <Badge tone="gray">Nonaktif</Badge>}
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => toggleActive(c)} title={c.is_active ? 'Nonaktifkan' : 'Aktifkan'}><Power className="h-4 w-4 text-gray-400" /></Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(c)}><Trash2 className="h-4 w-4 text-red-400" /></Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Belum ada pelanggan" />}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editing ? 'Edit Pelanggan' : 'Tambah Pelanggan'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Nama *</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>WhatsApp</Label><Input value={form.whatsapp} onChange={e => setForm({ ...form, whatsapp: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Alamat</Label><Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Catatan</Label><Textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Batal</Button>
            <Button onClick={save}>Simpan</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
