import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Select, Spinner, EmptyState } from '@/components/ui'
import { dateTimeId, qty, rupiah } from '@/lib/format'
import { Plus, ArrowDownToLine, ArrowUpFromLine, ClipboardEdit } from 'lucide-react'
import { toast } from 'sonner'
import type { Product, StockMovement } from '@/lib/types'
import { useAuth } from '@/hooks/useAuth'

const TYPE_LABEL: Record<string, string> = {
  IN: 'Stok Masuk', OUT: 'Stok Keluar', ADJUST: 'Penyesuaian', OPNAME: 'Stok Opname',
  SALE: 'Penjualan', RETURN: 'Retur', RESERVE: 'Reservasi', RELEASE: 'Lepas Reservasi',
}
const TYPE_TONE: Record<string, 'green'|'red'|'gold'|'gray'|'blue'> = {
  IN: 'green', RETURN: 'green', SALE: 'red', OUT: 'red', ADJUST: 'gold', OPNAME: 'gold', RESERVE: 'blue', RELEASE: 'blue',
}

export default function Stock() {
  const { role } = useAuth()
  const canEdit = role === 'OWNER' || role === 'ADMIN'
  const [products, setProducts] = useState<Product[]>([])
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'mutasi' | 'produk'>('mutasi')
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ product_id: '', type: 'IN', quantity: '', target: '', reason: '' })
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const [p, m] = await Promise.all([
      supabase.from('products').select('*, category:categories(name)').eq('is_deleted', false).order('name'),
      supabase.from('stock_movements').select('*, product:products(name, sku), creator:profiles!stock_movements_created_by_fkey(full_name)').order('created_at', { ascending: false }).limit(200),
    ])
    setProducts((p.data ?? []) as Product[])
    setMovements((m.data ?? []) as StockMovement[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filteredProducts = useMemo(() => products.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase())
  ), [products, search])

  const filteredMovements = useMemo(() => movements.filter(m =>
    !search || (m.product?.name ?? '').toLowerCase().includes(search.toLowerCase())
  ), [movements, search])

  const inventoryValue = products.reduce((s, p) => s + Number(p.stock) * Number(p.cost_price), 0)

  const save = async () => {
    if (!form.product_id) { toast.error('Pilih produk'); return }
    const prod = products.find(p => p.id === form.product_id)
    if (!prod) return
    let delta: number
    if (form.type === 'OPNAME' || form.type === 'ADJUST') {
      const target = Number(form.target)
      if (isNaN(target) || target < 0) { toast.error('Masukkan stok target yang valid'); return }
      delta = target - Number(prod.stock)
      if (delta === 0) { toast.info('Tidak ada perubahan stok'); return }
    } else {
      const qtyNum = Number(form.quantity)
      if (!qtyNum || qtyNum <= 0) { toast.error('Jumlah harus lebih dari 0'); return }
      delta = form.type === 'IN' ? qtyNum : -qtyNum
    }
    setSaving(true)
    const { error } = await supabase.rpc('adjust_stock', {
      p_product_id: form.product_id, p_quantity: delta, p_type: form.type, p_reason: form.reason || null,
    })
    setSaving(false)
    if (error) toast.error(error.message)
    else { toast.success('Stok diperbarui'); setDialogOpen(false); load() }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Manajemen Stok</h1>
          <p className="text-sm text-gray-500">Nilai persediaan: <span className="font-semibold text-primary-700">{rupiah(inventoryValue)}</span></p>
        </div>
        {canEdit && <Button size="sm" onClick={() => { setForm({ product_id: '', type: 'IN', quantity: '', target: '', reason: '' }); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Mutasi Stok</Button>}
      </div>

      <div className="flex gap-2">
        <Button variant={tab === 'mutasi' ? 'default' : 'outline'} size="sm" onClick={() => setTab('mutasi')}>Riwayat Mutasi</Button>
        <Button variant={tab === 'produk' ? 'default' : 'outline'} size="sm" onClick={() => setTab('produk')}>Level Stok Produk</Button>
      </div>

      <div className="relative max-w-sm">
        <Input placeholder="Cari..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> : tab === 'mutasi' ? (
          filteredMovements.length ? (
            <Table>
              <THead><TR><TH>Waktu</TH><TH>Produk</TH><TH>Jenis</TH><TH className="text-right">Perubahan</TH><TH className="text-right">Sebelum → Sesudah</TH><TH>Alasan</TH><TH>Oleh</TH></TR></THead>
              <TBody>
                {filteredMovements.map(m => (
                  <TR key={m.id}>
                    <TD className="text-xs whitespace-nowrap">{dateTimeId(m.created_at)}</TD>
                    <TD><div className="font-medium">{m.product?.name ?? '-'}</div><div className="text-xs text-gray-400">{m.product?.sku}</div></TD>
                    <TD><Badge tone={TYPE_TONE[m.type] ?? 'gray'}>{TYPE_LABEL[m.type] ?? m.type}</Badge></TD>
                    <TD className={`text-right font-semibold ${Number(m.quantity) >= 0 ? 'text-primary-600' : 'text-red-600'}`}>{Number(m.quantity) >= 0 ? '+' : ''}{qty(m.quantity)}</TD>
                    <TD className="text-right text-sm text-gray-600">{qty(m.stock_before)} → {qty(m.stock_after)}</TD>
                    <TD className="text-sm text-gray-500 max-w-[180px] truncate">{m.reason ?? '-'}</TD>
                    <TD className="text-sm">{(m as any).creator?.full_name ?? '-'}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Belum ada mutasi stok" />
        ) : (
          filteredProducts.length ? (
            <Table>
              <THead><TR><TH>Produk</TH><TH>SKU</TH><TH className="text-right">Stok</TH><TH className="text-right">Reservasi</TH><TH className="text-right">Min</TH><TH className="text-right">Nilai</TH><TH>Status</TH></TR></THead>
              <TBody>
                {filteredProducts.map(p => {
                  const avail = Number(p.stock) - Number(p.reserved_stock)
                  const low = avail <= Number(p.min_stock)
                  return (
                    <TR key={p.id}>
                      <TD className="font-medium">{p.name}</TD>
                      <TD className="text-xs text-gray-400">{p.sku}</TD>
                      <TD className="text-right font-semibold">{qty(p.stock)}</TD>
                      <TD className="text-right text-sm text-blue-600">{Number(p.reserved_stock) > 0 ? qty(p.reserved_stock) : '-'}</TD>
                      <TD className="text-right text-sm text-gray-500">{qty(p.min_stock)}</TD>
                      <TD className="text-right">{rupiah(Number(p.stock) * Number(p.cost_price))}</TD>
                      <TD><Badge tone={low ? 'red' : 'green'}>{low ? 'Menipis' : 'Aman'}</Badge></TD>
                    </TR>
                  )
                })}
              </TBody>
            </Table>
          ) : <EmptyState title="Tidak ada produk" />
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Mutasi Stok Manual</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Produk *</Label>
              <Select value={form.product_id} onChange={e => setForm({ ...form, product_id: e.target.value })}>
                <option value="">Pilih produk...</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name} (stok: {qty(p.stock)})</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Jenis</Label>
                <Select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                  <option value="IN">Stok Masuk</option>
                  <option value="OUT">Stok Keluar</option>
                  <option value="ADJUST">Penyesuaian (delta)</option>
                  <option value="OPNAME">Stok Opname (target)</option>
                </Select>
              </div>
              {form.type === 'OPNAME' || form.type === 'ADJUST' ? (
                <div className="space-y-1.5"><Label>{form.type === 'OPNAME' ? 'Stok Target' : 'Stok Akhir'}</Label>
                  <Input type="number" min="0" value={form.target} onChange={e => setForm({ ...form, target: e.target.value })} /></div>
              ) : (
                <div className="space-y-1.5"><Label>Jumlah</Label>
                  <Input type="number" min="0" step="0.01" value={form.quantity} onChange={e => setForm({ ...form, quantity: e.target.value })} /></div>
              )}
            </div>
            <div className="space-y-1.5"><Label>Alasan</Label>
              <Input value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="cth: Bahan rusak, koreksi opname" /></div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Batal</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
