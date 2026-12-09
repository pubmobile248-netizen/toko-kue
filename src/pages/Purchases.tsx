import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Select, Spinner, EmptyState, Textarea } from '@/components/ui'
import { rupiah, dateId } from '@/lib/format'
import { Plus, PackageCheck, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Purchase, Product, Supplier } from '@/lib/types'
import { useAuth } from '@/hooks/useAuth'
import { MoneyInput } from '@/components/MoneyInput'

const STATUS_LABEL: Record<string, string> = { DRAFT: 'Draft', DIPESAN: 'Dipesan', DITERIMA: 'Diterima', DIBATALKAN: 'Dibatalkan' }
const STATUS_TONE: Record<string, 'gray'|'blue'|'green'|'red'> = { DRAFT: 'gray', DIPESAN: 'blue', DITERIMA: 'green', DIBATALKAN: 'red' }

interface ItemRow { product_id: string; product_name: string; quantity: number; unit_cost: number }

export default function Purchases() {
  const { role } = useAuth()
  const canEdit = role === 'OWNER' || role === 'ADMIN'
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ supplier_id: '', purchase_date: new Date().toISOString().slice(0, 10), discount: 0, payment_method: 'TUNAI', notes: '' })
  const [items, setItems] = useState<ItemRow[]>([])
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const [po, p, s] = await Promise.all([
      supabase.from('purchases').select('*, purchase_items(*), supplier:suppliers(name)').order('created_at', { ascending: false }).limit(200),
      supabase.from('products').select('id, name, sku, cost_price').eq('is_deleted', false).order('name'),
      supabase.from('suppliers').select('*').order('name'),
    ])
    setPurchases((po.data ?? []) as Purchase[])
    setProducts((p.data ?? []) as Product[])
    setSuppliers((s.data ?? []) as Supplier[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = purchases.filter(p => !search || p.purchase_number.toLowerCase().includes(search.toLowerCase()) || (p.supplier?.name ?? '').toLowerCase().includes(search.toLowerCase()))

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0)
  const total = Math.max(subtotal - form.discount, 0)

  const addItem = () => setItems([...items, { product_id: '', product_name: '', quantity: 1, unit_cost: 0 }])
  const updateItem = (idx: number, patch: Partial<ItemRow>) => {
    setItems(items.map((it, i) => {
      if (i !== idx) return it
      const merged = { ...it, ...patch }
      if (patch.product_id) {
        const prod = products.find(p => p.id === patch.product_id)
        if (prod) { merged.product_name = prod.name; if (!merged.unit_cost) merged.unit_cost = Number((prod as any).cost_price) || 0 }
      }
      return merged
    }))
  }

  const savePO = async (markOrdered: boolean) => {
    if (!items.length || items.some(i => !i.product_id || i.quantity <= 0)) { toast.error('Lengkapi item pembelian'); return }
    setSaving(true)
    const num = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 9000 + 1000)}`
    const { data: po, error } = await supabase.from('purchases').insert({
      purchase_number: num, supplier_id: form.supplier_id || null,
      purchase_date: form.purchase_date, status: markOrdered ? 'DIPESAN' : 'DRAFT',
      subtotal, discount: form.discount, total, payment_method: form.payment_method,
      notes: form.notes || null,
    }).select().single()
    if (error) { setSaving(false); toast.error(error.message); return }
    const { error: ei } = await supabase.from('purchase_items').insert(
      items.map(i => ({ purchase_id: po.id, product_id: i.product_id, product_name: i.product_name, quantity: i.quantity, unit_cost: i.unit_cost, subtotal: i.quantity * i.unit_cost }))
    )
    setSaving(false)
    if (ei) { toast.error(ei.message); return }
    toast.success(markOrdered ? 'PO dibuat & dikirim ke supplier' : 'Draft PO tersimpan')
    setCreateOpen(false); setItems([]); load()
  }

  const receive = async (po: Purchase) => {
    if (!confirm(`Terima seluruh barang untuk ${po.purchase_number}? Stok akan bertambah.`)) return
    const { error } = await supabase.rpc('receive_purchase', { p_purchase_id: po.id })
    if (error) toast.error(error.message); else { toast.success('Barang diterima, stok diperbarui'); load() }
  }

  const setStatus = async (po: Purchase, status: string) => {
    await supabase.from('purchases').update({ status }).eq('id', po.id)
    load()
  }

  const remove = async (po: Purchase) => {
    if (po.status === 'DITERIMA') { toast.error('PO yang sudah diterima tidak dapat dihapus'); return }
    if (!confirm(`Hapus ${po.purchase_number}?`)) return
    const { error } = await supabase.from('purchases').delete().eq('id', po.id)
    if (error) toast.error(error.message); else { toast.success('PO dihapus'); load() }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Pembelian</h1>
        {canEdit && <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Buat PO</Button>}
      </div>
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input className="pl-9" placeholder="Cari no. PO / supplier..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> :
          filtered.length ? (
            <Table>
              <THead><TR><TH>No. PO</TH><TH>Tanggal</TH><TH>Supplier</TH><TH className="text-right">Total</TH><TH>Status</TH><TH className="w-44"></TH></TR></THead>
              <TBody>
                {filtered.map(p => (
                  <TR key={p.id}>
                    <TD className="font-mono text-xs">{p.purchase_number}</TD>
                    <TD className="text-sm">{dateId(p.purchase_date)}</TD>
                    <TD className="text-sm">{p.supplier?.name ?? '-'}</TD>
                    <TD className="text-right font-medium">{rupiah(p.total)}</TD>
                    <TD><Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge></TD>
                    <TD>
                      <div className="flex gap-1 justify-end">
                        {canEdit && p.status === 'DIPESAN' && (
                          <Button size="sm" variant="outline" onClick={() => receive(p)}><PackageCheck className="h-4 w-4" /> Terima</Button>
                        )}
                        {canEdit && p.status === 'DRAFT' && (
                          <Button size="sm" variant="ghost" onClick={() => setStatus(p, 'DIPESAN')}>Kirim</Button>
                        )}
                        {canEdit && p.status !== 'DITERIMA' && p.status !== 'DIBATALKAN' && (
                          <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setStatus(p, 'DIBATALKAN')}>Batal</Button>
                        )}
                        {canEdit && p.status !== 'DITERIMA' && (
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => remove(p)}><Trash2 className="h-4 w-4 text-red-400" /></Button>
                        )}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Belum ada pembelian" />}
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>Buat Purchase Order</DialogTitle></DialogHeader>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label>Supplier</Label>
              <Select value={form.supplier_id} onChange={e => setForm({ ...form, supplier_id: e.target.value })}>
                <option value="">- Umum -</option>
                {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Tanggal</Label><Input type="date" value={form.purchase_date} onChange={e => setForm({ ...form, purchase_date: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Metode Bayar</Label>
              <Select value={form.payment_method} onChange={e => setForm({ ...form, payment_method: e.target.value })}>
                <option value="TUNAI">Tunai</option><option value="TRANSFER">Transfer</option><option value="QRIS">QRIS</option>
              </Select>
            </div>
          </div>
          <div className="mt-3">
            <div className="flex justify-between items-center">
              <Label>Item Pembelian</Label>
              <Button size="sm" variant="outline" onClick={addItem}><Plus className="h-4 w-4" /> Item</Button>
            </div>
            <div className="space-y-2 mt-2 max-h-64 overflow-y-auto">
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <Select className="col-span-5" value={it.product_id} onChange={e => updateItem(idx, { product_id: e.target.value })}>
                    <option value="">Pilih produk...</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                  <Input className="col-span-2" type="number" min="0" step="0.01" placeholder="Qty" value={it.quantity || ''} onChange={e => updateItem(idx, { quantity: Number(e.target.value) || 0 })} />
                  <div className="col-span-3"><MoneyInput className="h-9 text-xs" placeholder="Harga beli" value={it.unit_cost} onChange={n => updateItem(idx, { unit_cost: n })} /></div>
                  <div className="col-span-2 text-right text-sm font-medium">{rupiah(it.quantity * it.unit_cost)}</div>
                </div>
              ))}
              {!items.length && <p className="text-sm text-gray-400 text-center py-4">Belum ada item</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-3 items-end mt-3">
            <div className="space-y-1.5 w-44"><Label>Diskon</Label><MoneyInput value={form.discount} onChange={n => setForm({ ...form, discount: n })} /></div>
            <div className="flex-1" />
            <div className="text-right"><p className="text-sm text-gray-500">Subtotal {rupiah(subtotal)}</p><p className="text-lg font-bold">Total {rupiah(Math.max(total, 0))}</p></div>
          </div>
          <div className="space-y-1.5 mt-2"><Label>Catatan</Label><Textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button variant="secondary" onClick={() => savePO(false)} disabled={saving}>Simpan Draft</Button>
            <Button onClick={() => savePO(true)} disabled={saving}>{saving ? 'Menyimpan...' : 'Buat & Kirim PO'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
