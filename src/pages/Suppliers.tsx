import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Textarea, Spinner, EmptyState } from '@/components/ui'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Supplier } from '@/lib/types'
import { useAuth } from '@/hooks/useAuth'

const empty = { name: '', address: '', phone: '', contact_person: '', notes: '' }

export default function Suppliers() {
  const { role } = useAuth()
  const canEdit = role === 'OWNER' || role === 'ADMIN'
  const [items, setItems] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [form, setForm] = useState(empty)

  const load = async () => {
    const { data } = await supabase.from('suppliers').select('*').order('name')
    setItems((data ?? []) as Supplier[]); setLoading(false)
  }
  useEffect(() => { load() }, [])

  const openCreate = () => { setEditing(null); setForm(empty); setDialogOpen(true) }
  const openEdit = (s: Supplier) => {
    setEditing(s)
    setForm({ name: s.name, address: s.address ?? '', phone: s.phone ?? '', contact_person: s.contact_person ?? '', notes: s.notes ?? '' })
    setDialogOpen(true)
  }

  const save = async () => {
    if (!form.name.trim()) { toast.error('Nama wajib diisi'); return }
    const payload = { ...form, address: form.address || null, phone: form.phone || null, contact_person: form.contact_person || null, notes: form.notes || null }
    const { error } = editing
      ? await supabase.from('suppliers').update(payload).eq('id', editing.id)
      : await supabase.from('suppliers').insert(payload)
    if (error) toast.error(error.message); else { toast.success('Tersimpan'); setDialogOpen(false); load() }
  }

  const remove = async (s: Supplier) => {
    if (!confirm(`Hapus supplier "${s.name}"?`)) return
    const { error } = await supabase.from('suppliers').delete().eq('id', s.id)
    if (error) toast.error(error.message); else { toast.success('Supplier dihapus'); load() }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Supplier</h1>
        {canEdit && <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> Tambah</Button>}
      </div>
      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> :
          items.length ? (
            <Table>
              <THead><TR><TH>Nama</TH><TH>Kontak</TH><TH>Telepon</TH><TH>Alamat</TH>{canEdit && <TH className="w-16"></TH>}</TR></THead>
              <TBody>
                {items.map(s => (
                  <TR key={s.id}>
                    <TD className="font-medium">{s.name}</TD>
                    <TD className="text-sm">{s.contact_person ?? '-'}</TD>
                    <TD className="text-sm">{s.phone ?? '-'}</TD>
                    <TD className="text-sm text-gray-500 max-w-[220px] truncate">{s.address ?? '-'}</TD>
                    {canEdit && (
                      <TD>
                        <div className="flex gap-1 justify-end">
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(s)}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(s)}><Trash2 className="h-4 w-4 text-red-400" /></Button>
                        </div>
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Belum ada supplier" />}
      </Card>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editing ? 'Edit Supplier' : 'Tambah Supplier'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Nama *</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Kontak Person</Label><Input value={form.contact_person} onChange={e => setForm({ ...form, contact_person: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Telepon</Label><Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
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
