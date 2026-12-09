import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Select, Spinner, EmptyState, Textarea } from '@/components/ui'
import { rupiah, qty, dateId, dateTimeId } from '@/lib/format'
import { Plus, Search, Banknote, XCircle, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Order, Product, Customer } from '@/lib/types'
import { useAuth } from '@/hooks/useAuth'
import { uploadFile } from '@/lib/storage'
import { MoneyInput } from '@/components/MoneyInput'

const STATUS_LABEL: Record<string, string> = {
  MENUNGGU_KONFIRMASI: 'Menunggu Konfirmasi', MENUNGGU_DP: 'Menunggu DP', DP_DITERIMA: 'DP Diterima',
  DIPROSES: 'Diproses', SIAP_DIAMBIL: 'Siap Diambil', SELESAI: 'Selesai', DIBATALKAN: 'Dibatalkan',
}
const STATUS_TONE: Record<string, 'gray'|'gold'|'green'|'blue'|'red'|'emerald'> = {
  MENUNGGU_KONFIRMASI: 'gray', MENUNGGU_DP: 'gold', DP_DITERIMA: 'gold', DIPROSES: 'blue',
  SIAP_DIAMBIL: 'emerald', SELESAI: 'green', DIBATALKAN: 'red',
}
const NEXT_STATUS: Record<string, string[]> = {
  MENUNGGU_KONFIRMASI: ['MENUNGGU_DP', 'DP_DITERIMA', 'DIPROSES'],
  MENUNGGU_DP: ['DP_DITERIMA', 'DIPROSES'],
  DP_DITERIMA: ['DIPROSES'],
  DIPROSES: ['SIAP_DIAMBIL'],
  SIAP_DIAMBIL: ['SELESAI'],
}

interface CartItem { product: Product; qty: number; discount: number }

export default function Orders() {
  const { role } = useAuth()
  const isManager = role === 'OWNER' || role === 'ADMIN'
  const [orders, setOrders] = useState<Order[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [prodSearch, setProdSearch] = useState('')
  const [prodCat, setProdCat] = useState('')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editOrder, setEditOrder] = useState<Order | null>(null)
  const [editCart, setEditCart] = useState<CartItem[]>([])
  const [editForm, setEditForm] = useState({ customer_name: '', whatsapp: '', pickup_date: '', discount: 0, notes: '' })
  const [prepOpen, setPrepOpen] = useState(false)
  const [detail, setDetail] = useState<Order | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const [cart, setCart] = useState<CartItem[]>([])
  const [form, setForm] = useState({ customer_id: '', customer_name: '', whatsapp: '', pickup_date: '', discount: 0, notes: '' })
  const [payForm, setPayForm] = useState({ amount: 0, method: 'TUNAI' as const, reference: '', bank: '', proof: null as File | null })
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const [o, p, c, cats] = await Promise.all([
      supabase.from('orders').select('*, order_items(*), payments(*), customer:customers(name, whatsapp)').order('created_at', { ascending: false }).limit(300),
      supabase.from('products').select('*, category:categories(name)').eq('is_active', true).eq('is_deleted', false).order('name'),
      supabase.from('customers').select('*').order('name'),
      supabase.from('categories').select('id, name').order('name'),
    ])
    setOrders((o.data ?? []) as Order[])
    setProducts((p.data ?? []) as Product[])
    setCustomers((c.data ?? []) as Customer[])
    setCategories((cats.data ?? []) as { id: string; name: string }[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => orders.filter(o => {
    const q = search.toLowerCase()
    const ok = !q || o.order_number.toLowerCase().includes(q) || o.customer_name.toLowerCase().includes(q) || (o.customer_whatsapp ?? '').includes(q)
    return ok && (!statusFilter || o.status === statusFilter)
  }), [orders, search, statusFilter])

  const openDetail = async (o: Order) => {
    const { data } = await supabase.from('orders')
      .select('*, order_items(*), payments(*), customer:customers(name, whatsapp)')
      .eq('id', o.id).single()
    setDetail(data as Order)
  }

  const addToCart = (p: Product) => {
    setProdSearch('') // kosongkan pencarian setelah produk dipilih
    const avail = Number(p.stock) - Number(p.reserved_stock)
    setCart(prev => {
      const ex = prev.find(i => i.product.id === p.id)
      if (ex) { if (ex.qty + 1 > avail) { toast.error('Stok tidak cukup untuk reservasi'); return prev } return prev.map(i => i.product.id === p.id ? { ...i, qty: i.qty + 1 } : i) }
      if (avail <= 0) { toast.error(`${p.name} stok habis`); return prev }
      return [...prev, { product: p, qty: 1, discount: 0 }]
    })
  }

  const prepList = useMemo(() => {
    const active = orders.filter(o => !['SELESAI', 'DIBATALKAN'].includes(o.status))
    const map = new Map<string, { name: string; qty: number; orders: string[] }>()
    active.forEach(o => (o.order_items ?? []).forEach(i => {
      const k = i.product_id ?? i.product_name
      const cur = map.get(k) ?? { name: i.product_name, qty: 0, orders: [] as string[] }
      cur.qty += Number(i.quantity)
      if (!cur.orders.includes(o.order_number)) cur.orders.push(o.order_number)
      map.set(k, cur)
    }))
    return [...map.values()].sort((a, b) => b.qty - a.qty)
  }, [orders])

  const filteredOrderProducts = useMemo(() => {
    const q = prodSearch.toLowerCase()
    return products.filter(p => {
      const okSearch = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode ?? '').includes(q)
      const okCat = !prodCat || p.category_id === prodCat
      return okSearch && okCat
    })
  }, [products, prodSearch, prodCat])

  const cartTotal = cart.reduce((s, i) => s + i.product.sell_price * i.qty - i.discount, 0) - form.discount
  const editCartTotal = editCart.reduce((s, i) => s + i.product.sell_price * i.qty - i.discount, 0) - editForm.discount

  const createOrder = async () => {
    if (!form.customer_name.trim()) { toast.error('Nama pelanggan wajib diisi'); return }
    if (!cart.length) { toast.error('Keranjang kosong'); return }
    setSaving(true)
    const { error } = await supabase.rpc('create_order', {
      p_customer_id: form.customer_id || null,
      p_customer_name: form.customer_name,
      p_whatsapp: form.whatsapp || null,
      p_pickup_date: form.pickup_date || null,
      p_items: cart.map(i => ({ product_id: i.product.id, product_name: i.product.name, unit_price: i.product.sell_price, quantity: i.qty, discount: i.discount })),
      p_discount: form.discount || 0,
      p_notes: form.notes || null,
    })
    setSaving(false)
    if (error) toast.error(error.message)
    else { toast.success('Pre-order dibuat, stok direservasi'); setCreateOpen(false); setCart([]); setForm({ customer_id: '', customer_name: '', whatsapp: '', pickup_date: '', discount: 0, notes: '' }); load() }
  }

  const updateStatus = async (o: Order, status: string) => {
    const { error } = await supabase.from('orders').update({ status }).eq('id', o.id)
    if (error) toast.error(error.message); else { toast.success('Status diperbarui'); setDetail(null); load() }
  }

  const addPayment = async () => {
    if (!detail || payForm.amount <= 0) { toast.error('Nominal tidak valid'); return }
    const proofUrl = payForm.proof ? await uploadFile('payment-proofs', payForm.proof).catch(() => null) : null
    const { error } = await supabase.rpc('add_order_payment', {
      p_order_id: detail.id, p_amount: payForm.amount, p_method: payForm.method,
      p_reference: payForm.reference || null, p_bank: payForm.bank || null, p_proof: proofUrl,
    })
    if (error) toast.error(error.message)
    else { toast.success('Pembayaran dicatat'); setPayOpen(false); setPayForm({ amount: 0, method: 'TUNAI', reference: '', bank: '', proof: null }); openDetail(detail); load() }
  }

  const deleteOrder = async (o: Order) => {
    if (o.status === 'SELESAI') { toast.error('Order selesai tidak bisa dihapus'); return }
    if (Number(o.paid_amount) > 0 && o.status !== 'DIBATALKAN') {
      toast.error('Order sudah ada pembayaran. Batalkan dulu, pembayaran tetap tercatat.'); return
    }
    if (!confirm(`Hapus ${o.order_number}?${o.status !== 'DIBATALKAN' ? ' Reservasi stok akan dilepas.' : ''}`)) return
    // lepas reservasi dulu bila belum dibatalkan
    if (o.status !== 'DIBATALKAN') {
      const { error: ce } = await supabase.rpc('cancel_order', { p_order_id: o.id, p_reason: 'Dihapus karena salah input' })
      if (ce) { toast.error(ce.message); return }
    }
    const { error } = await supabase.from('orders').delete().eq('id', o.id)
    if (error) toast.error(error.message); else { toast.success('Order dihapus'); setDetail(null); load() }
  }

  const openEdit = async (o: Order) => {
    const { data } = await supabase.from('orders')
      .select('*, order_items(*)').eq('id', o.id).single()
    const full = data as Order
    setEditOrder(full)
    setEditForm({
      customer_name: full.customer_name, whatsapp: full.customer_whatsapp ?? '',
      pickup_date: full.pickup_date ?? '', discount: Number(full.discount) || 0, notes: full.notes ?? '',
    })
    setEditCart((full.order_items ?? []).map(i => {
      const prod = products.find(p => p.id === i.product_id)
      return {
        product: prod ?? ({ id: i.product_id ?? '', name: i.product_name, sell_price: Number(i.unit_price), stock: 999999, reserved_stock: 0, unit: 'PCS', sku: '', cost_price: 0, min_stock: 0, is_active: true } as Product),
        qty: Number(i.quantity), discount: Number(i.discount) || 0,
      }
    }))
    setProdSearch(''); setProdCat('')
    setEditOpen(true)
  }

  const editAddToCart = (p: Product) => {
    setProdSearch('')
    const inOrder = editCart.find(i => i.product.id === p.id)
    const avail = Number(p.stock) - Number(p.reserved_stock) + (inOrder ? inOrder.qty : 0)
    setEditCart(prev => {
      const ex = prev.find(i => i.product.id === p.id)
      if (ex) {
        if (ex.qty + 1 > avail) { toast.error('Stok tidak cukup untuk reservasi'); return prev }
        return prev.map(i => i.product.id === p.id ? { ...i, qty: i.qty + 1 } : i)
      }
      if (avail <= 0) { toast.error(`${p.name} stok habis`); return prev }
      return [...prev, { product: p, qty: 1, discount: 0 }]
    })
  }

  const saveEdit = async () => {
    if (!editOrder) return
    if (!editForm.customer_name.trim()) { toast.error('Nama pelanggan wajib diisi'); return }
    if (!editCart.length) { toast.error('Item tidak boleh kosong'); return }
    setSaving(true)
    const { error } = await supabase.rpc('update_order', {
      p_order_id: editOrder.id,
      p_customer_name: editForm.customer_name,
      p_whatsapp: editForm.whatsapp || null,
      p_pickup_date: editForm.pickup_date || null,
      p_discount: editForm.discount || 0,
      p_notes: editForm.notes || null,
      p_items: editCart.map(i => ({ product_id: i.product.id, product_name: i.product.name, unit_price: i.product.sell_price, quantity: i.qty, discount: i.discount })),
    })
    setSaving(false)
    if (error) toast.error(error.message)
    else { toast.success('Order diperbarui'); setEditOpen(false); setDetail(null); load() }
  }

  const cancelOrder = async (o: Order) => {
    const reason = prompt('Alasan pembatalan order:')
    if (reason === null) return
    const { error } = await supabase.rpc('cancel_order', { p_order_id: o.id, p_reason: reason })
    if (error) toast.error(error.message); else { toast.success('Order dibatalkan, reservasi stok dilepas'); setDetail(null); load() }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Pre-Order Lebaran</h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setPrepOpen(true)}>Daftar Siapkan</Button>
          <Button size="sm" onClick={() => { setProdSearch(''); setProdCat(''); setCreateOpen(true) }}><Plus className="h-4 w-4" /> Buat Pesanan</Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input className="pl-9" placeholder="Cari no. order / pelanggan / WA..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select className="w-44" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">Semua Status</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>

      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> :
          filtered.length ? (
            <Table>
              <THead><TR><TH>No. Order</TH><TH>Pelanggan</TH><TH>WA</TH><TH>Ambil</TH><TH className="text-right">Total</TH><TH className="text-right">Sisa</TH><TH>Status</TH><TH className="text-right">Progres</TH></TR></THead>
              <TBody>
                {filtered.map(o => (
                  <TR key={o.id} className="cursor-pointer" onClick={() => openDetail(o)}>
                    <TD className="font-mono text-xs">{o.order_number}</TD>
                    <TD className="font-medium">{o.customer_name}</TD>
                    <TD className="text-sm">{o.customer_whatsapp ?? '-'}</TD>
                    <TD className="text-sm">{o.pickup_date ? dateId(o.pickup_date) : '-'}</TD>
                    <TD className="text-right">{rupiah(o.total)}</TD>
                    <TD className="text-right font-medium text-orange-600">{Number(o.remaining_amount) > 0 ? rupiah(o.remaining_amount) : '-'}</TD>
                    <TD><Badge tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge></TD>
                    <TD className="text-right text-sm">{rupiah(o.paid_amount)} / {rupiah(o.total)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Belum ada pre-order" />}
      </Card>

      {/* Buat order */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Buat Pre-Order</DialogTitle></DialogHeader>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Pelanggan</Label>
              <Select value={form.customer_id} onChange={e => {
                const c = customers.find(x => x.id === e.target.value)
                setForm({ ...form, customer_id: e.target.value, customer_name: c?.name ?? form.customer_name, whatsapp: c?.whatsapp ?? form.whatsapp })
              }}>
                <option value="">Pelanggan baru / umum</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Nama Pelanggan *</Label><Input value={form.customer_name} onChange={e => setForm({ ...form, customer_name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>WhatsApp</Label><Input value={form.whatsapp} onChange={e => setForm({ ...form, whatsapp: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Tanggal Ambil</Label><Input type="date" value={form.pickup_date} onChange={e => setForm({ ...form, pickup_date: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Diskon Order</Label><MoneyInput value={form.discount} onChange={n => setForm({ ...form, discount: n })} /></div>
            <div className="space-y-1.5"><Label>Catatan</Label><Input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <div className="mt-3">
            <Label>Pilih Produk (stok akan direservasi)</Label>
            <div className="flex gap-2 mt-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input className="pl-9 h-9" placeholder="Cari nama / SKU / barcode..." value={prodSearch} onChange={e => setProdSearch(e.target.value)} />
              </div>
              <Select className="w-40 h-9" value={prodCat} onChange={e => setProdCat(e.target.value)}>
                <option value="">Semua Kategori</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2 max-h-48 overflow-y-auto">
              {filteredOrderProducts.map(p => {
                const avail = Number(p.stock) - Number(p.reserved_stock)
                const inCart = cart.find(i => i.product.id === p.id)
                return (
                  <button key={p.id} disabled={avail <= 0} onClick={() => addToCart(p)}
                    className={`text-left rounded-lg border p-2 text-xs ${inCart ? 'border-primary-500 bg-primary-50' : 'border-gray-200'} ${avail <= 0 ? 'opacity-40' : ''}`}>
                    <div className="font-medium truncate">{p.name}</div>
                    <div className="text-primary-700 font-semibold">{rupiah(p.sell_price)}</div>
                    <div className="text-gray-400">tersedia {qty(avail)}</div>
                  </button>
                )
              })}
              {!filteredOrderProducts.length && <p className="col-span-3 text-center text-sm text-gray-400 py-4">Produk tidak ditemukan</p>}
            </div>
            {cart.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {cart.map(i => (
                  <div key={i.product.id} className="flex items-center justify-between text-sm border-b pb-1.5">
                    <span className="truncate">{i.product.name}</span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => setCart(cart.map(c => c.product.id === i.product.id ? { ...c, qty: Math.max(0, c.qty - 1) } : c).filter(c => c.qty > 0))}>−</Button>
                      <span className="w-6 text-center font-semibold">{i.qty}</span>
                      <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => addToCart(i.product)}>+</Button>
                      <span className="w-24 text-right font-medium">{rupiah(i.product.sell_price * i.qty - i.discount)}</span>
                    </div>
                  </div>
                ))}
                <div className="flex justify-between font-bold pt-1"><span>Total Order</span><span className="text-primary-700">{rupiah(Math.max(cartTotal, 0))}</span></div>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button onClick={createOrder} disabled={saving}>{saving ? 'Menyimpan...' : 'Buat Pesanan'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Detail order */}
      <Dialog open={!!detail} onOpenChange={o => !o && setDetail(null)}>
        <DialogContent className="max-w-2xl">
          {detail && (
            <>
              <DialogHeader><DialogTitle>{detail.order_number} — {detail.customer_name}</DialogTitle></DialogHeader>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p><span className="text-gray-500">WA:</span> {detail.customer_whatsapp ?? '-'}</p>
                  <p><span className="text-gray-500">Tanggal pesan:</span> {dateTimeId(detail.created_at)}</p>
                  <p><span className="text-gray-500">Ambil:</span> {detail.pickup_date ? dateId(detail.pickup_date) : '-'}</p>
                  <p><span className="text-gray-500">Status:</span> <Badge tone={STATUS_TONE[detail.status]}>{STATUS_LABEL[detail.status]}</Badge></p>
                </div>
                <div>
                  <p><span className="text-gray-500">Total:</span> {rupiah(detail.total)}</p>
                  <p><span className="text-gray-500">Dibayar:</span> {rupiah(detail.paid_amount)}</p>
                  <p><span className="text-gray-500">Sisa:</span> <span className="font-semibold text-orange-600">{rupiah(detail.remaining_amount)}</span></p>
                </div>
              </div>
              <Table>
                <THead><TR><TH>Produk</TH><TH className="text-right">Qty</TH><TH className="text-right">Harga</TH><TH className="text-right">Total</TH></TR></THead>
                <TBody>
                  {(detail.order_items ?? []).map(i => (
                    <TR key={i.id}><TD>{i.product_name}</TD><TD className="text-right">{qty(i.quantity)}</TD><TD className="text-right">{rupiah(i.unit_price)}</TD><TD className="text-right">{rupiah(i.total)}</TD></TR>
                  ))}
                </TBody>
              </Table>
              {(detail.payments ?? []).length > 0 && (
                <div className="text-sm space-y-1">
                  <p className="font-medium">Riwayat Pembayaran:</p>
                  {(detail.payments ?? []).map(p => (
                    <div key={p.id} className="flex justify-between text-gray-600">
                      <span>{dateTimeId(p.paid_at)} · {p.method} {p.reference_number ? `· ${p.reference_number}` : ''} · {p.status === 'VERIFIED' ? 'Terverifikasi' : p.status === 'PENDING' ? 'Menunggu verifikasi' : 'Ditolak'}</span>
                      <span>{rupiah(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2 justify-between pt-2 border-t">
                <div className="flex gap-2">
                  {detail.status !== 'SELESAI' && detail.status !== 'DIBATALKAN' && (
                    <Button size="sm" onClick={() => { setPayForm({ amount: detail.remaining_amount, method: 'TUNAI', reference: '', bank: '', proof: null }); setPayOpen(true) }}>
                      <Banknote className="h-4 w-4" /> Bayar / DP
                    </Button>
                  )}
                </div>
                <div className="flex gap-2 flex-wrap">
                  {detail.status !== 'SELESAI' && detail.status !== 'DIBATALKAN' && (
                    <Button size="sm" variant="secondary" onClick={() => openEdit(detail)}>Edit</Button>
                  )}
                  {(NEXT_STATUS[detail.status] ?? []).map(s => (
                    <Button key={s} size="sm" variant="outline" onClick={() => updateStatus(detail, s)}>{STATUS_LABEL[s]}</Button>
                  ))}
                  {isManager && detail.status !== 'DIBATALKAN' && detail.status !== 'SELESAI' && (
                    <Button size="sm" variant="destructive" onClick={() => cancelOrder(detail)}><XCircle className="h-4 w-4" /> Batalkan</Button>
                  )}
                  {isManager && detail.status === 'DIBATALKAN' && (
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => deleteOrder(detail)}><Trash2 className="h-4 w-4" /> Hapus</Button>
                  )}
                  {isManager && detail.status !== 'SELESAI' && detail.status !== 'DIBATALKAN' && Number(detail.paid_amount) === 0 && (
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => deleteOrder(detail)}><Trash2 className="h-4 w-4" /> Hapus</Button>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Bayar order */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Pembayaran Order</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Metode</Label>
              <Select value={payForm.method} onChange={e => setPayForm({ ...payForm, method: e.target.value as typeof payForm.method })}>
                <option value="TUNAI">Tunai</option><option value="TRANSFER">Transfer</option><option value="QRIS">QRIS</option>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Nominal (maks {rupiah(detail?.remaining_amount ?? 0)})</Label>
              <MoneyInput value={payForm.amount} onChange={n => setPayForm({ ...payForm, amount: n })} /></div>
            {payForm.method !== 'TUNAI' && (
              <>
                <div className="space-y-1.5"><Label>Referensi</Label><Input value={payForm.reference} onChange={e => setPayForm({ ...payForm, reference: e.target.value })} /></div>
                {payForm.method === 'TRANSFER' && <div className="space-y-1.5"><Label>Bank</Label><Input value={payForm.bank} onChange={e => setPayForm({ ...payForm, bank: e.target.value })} /></div>}
                <p className="text-xs text-amber-600">Status menunggu verifikasi admin.</p>
                <div className="space-y-1.5"><Label>Bukti Pembayaran</Label>
                  <Input type="file" accept="image/*,application/pdf" onChange={e => setPayForm({ ...payForm, proof: e.target.files?.[0] ?? null })} /></div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setPayOpen(false)}>Batal</Button>
            <Button onClick={addPayment}>Simpan Pembayaran</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit order */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Edit {editOrder?.order_number}</DialogTitle></DialogHeader>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Nama Pelanggan *</Label><Input value={editForm.customer_name} onChange={e => setEditForm({ ...editForm, customer_name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>WhatsApp</Label><Input value={editForm.whatsapp} onChange={e => setEditForm({ ...editForm, whatsapp: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Tanggal Ambil</Label><Input type="date" value={editForm.pickup_date} onChange={e => setEditForm({ ...editForm, pickup_date: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Diskon Order</Label><MoneyInput value={editForm.discount} onChange={n => setEditForm({ ...editForm, discount: n })} /></div>
            <div className="sm:col-span-2 space-y-1.5"><Label>Catatan</Label><Input value={editForm.notes} onChange={e => setEditForm({ ...editForm, notes: e.target.value })} /></div>
          </div>
          <div className="mt-3">
            <Label>Item Pesanan (reservasi stok diperbarui otomatis)</Label>
            <div className="flex gap-2 mt-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input className="pl-9 h-9" placeholder="Cari produk..." value={prodSearch} onChange={e => setProdSearch(e.target.value)} />
              </div>
              <Select className="w-40 h-9" value={prodCat} onChange={e => setProdCat(e.target.value)}>
                <option value="">Semua Kategori</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2 max-h-44 overflow-y-auto">
              {filteredOrderProducts.map(p => {
                const inCart = editCart.find(i => i.product.id === p.id)
                return (
                  <button key={p.id} onClick={() => editAddToCart(p)}
                    className={`text-left rounded-lg border p-2 text-xs ${inCart ? 'border-primary-500 bg-primary-50' : 'border-gray-200'}`}>
                    <div className="font-medium truncate">{p.name}</div>
                    <div className="text-primary-700 font-semibold">{rupiah(p.sell_price)}</div>
                  </button>
                )
              })}
            </div>
            {editCart.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {editCart.map(i => (
                  <div key={i.product.id} className="flex items-center justify-between text-sm border-b pb-1.5">
                    <span className="truncate">{i.product.name}</span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => setEditCart(editCart.map(c => c.product.id === i.product.id ? { ...c, qty: Math.max(0, c.qty - 1) } : c).filter(c => c.qty > 0))}>−</Button>
                      <span className="w-6 text-center font-semibold">{i.qty}</span>
                      <Button variant="outline" size="icon" className="h-6 w-6" onClick={() => editAddToCart(i.product)}>+</Button>
                      <span className="w-24 text-right font-medium">{rupiah(i.product.sell_price * i.qty - i.discount)}</span>
                    </div>
                  </div>
                ))}
                <div className="flex justify-between font-bold pt-1"><span>Total Baru</span><span className="text-primary-700">{rupiah(Math.max(editCartTotal, 0))}</span></div>
                {Number(editOrder?.paid_amount) > 0 && <p className="text-xs text-amber-600">Sudah dibayar {rupiah(editOrder?.paid_amount ?? 0)} — sisa tagihan dihitung ulang otomatis.</p>}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setEditOpen(false)}>Batal</Button>
            <Button onClick={saveEdit} disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Daftar siapkan barang */}
      <Dialog open={prepOpen} onOpenChange={setPrepOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Daftar Penyiapan Barang</DialogTitle></DialogHeader>
          <p className="text-xs text-gray-500 -mt-2">Total kebutuhan semua pre-order yang belum selesai/dibatalkan.</p>
          <div className="max-h-96 overflow-y-auto">
            {prepList.length ? (
              <table className="w-full text-sm border-separate border-spacing-y-1">
                <thead>
                  <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                    <th className="px-3 py-2 rounded-l-lg w-[40%]">Produk</th>
                    <th className="px-3 py-2 text-right w-24">Total Qty</th>
                    <th className="px-3 py-2 rounded-r-lg">No. Order</th>
                  </tr>
                </thead>
                <tbody>
                  {prepList.map((p, i) => (
                    <tr key={i} className="bg-white border border-gray-100 rounded-lg">
                      <td className="px-3 py-2.5 font-medium text-gray-900">{p.name}</td>
                      <td className="px-3 py-2.5 text-right">
                        <span className="inline-block min-w-[3rem] rounded-md bg-primary-50 px-2 py-0.5 font-bold text-primary-700">{qty(p.qty)}</span>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-gray-500 leading-relaxed">{p.orders.join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="text-sm text-gray-400 text-center py-8">Tidak ada pesanan aktif</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
