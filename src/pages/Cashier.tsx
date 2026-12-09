import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Select, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Label, Spinner } from '@/components/ui'
import { rupiah, qty } from '@/lib/format'
import { Search, Plus, Minus, Trash2, ShoppingCart, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Product, Customer, Transaction } from '@/lib/types'
import { useStoreSettings } from '@/hooks/useStoreSettings'
import Receipt, { printReceipt, receiptToPdf, shareWhatsApp } from '@/components/Receipt'
import { useAuth } from '@/hooks/useAuth'
import { uploadFile } from '@/lib/storage'
import { MoneyInput } from '@/components/MoneyInput'

interface CartItem { product: Product; qty: number; discount: number; notes?: string }
interface PayLine { method: 'TUNAI' | 'TRANSFER' | 'QRIS'; amount: number; received?: number; reference?: string; bank?: string; proof?: File | null }

const BANKS = ['BCA', 'BNI', 'BRI', 'Mandiri', 'Permata', 'CIMB', 'Lainnya']

export default function Cashier() {
  const { profile } = useAuth()
  const { settings } = useStoreSettings()
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [customerId, setCustomerId] = useState('')
  const [trxDiscount, setTrxDiscount] = useState(0)
  const [additionalFee, setAdditionalFee] = useState(0)
  const [notes, setNotes] = useState('')
  const [payOpen, setPayOpen] = useState(false)
  const [payments, setPayments] = useState<PayLine[]>([{ method: 'TUNAI', amount: 0 }])
  const [submitting, setSubmitting] = useState(false)
  const [doneTx, setDoneTx] = useState<Transaction | null>(null)
  const [receiptWidth, setReceiptWidth] = useState<'58' | '80' | 'A4'>('80')
  const receiptRef = useRef<HTMLDivElement>(null)
  const idempotencyKey = useRef(crypto.randomUUID())

  const load = async () => {
    const [p, c, cu] = await Promise.all([
      supabase.from('products').select('*, category:categories(name)').eq('is_active', true).eq('is_deleted', false).order('name'),
      supabase.from('categories').select('id, name').order('name'),
      supabase.from('customers').select('*').order('name'),
    ])
    setProducts((p.data ?? []) as Product[])
    setCategories(c.data ?? [])
    setCustomers((cu.data ?? []) as Customer[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => products.filter(p => {
    const q = search.toLowerCase()
    const okSearch = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode ?? '').includes(q)
    return okSearch && (!catFilter || p.category_id === catFilter)
  }), [products, search, catFilter])

  const subtotal = cart.reduce((s, i) => s + i.product.sell_price * i.qty - i.discount, 0)
  const total = Math.max(subtotal - trxDiscount + additionalFee, 0)
  const paidTotal = payments.reduce((s, p) => s + (p.amount || 0), 0)

  const addToCart = (p: Product) => {
    const avail = Number(p.stock) - Number(p.reserved_stock)
    setCart(prev => {
      const ex = prev.find(i => i.product.id === p.id)
      if (ex) {
        if (ex.qty + 1 > avail) { toast.error(`Stok ${p.name} tidak cukup (sisa ${qty(avail)})`); return prev }
        return prev.map(i => i.product.id === p.id ? { ...i, qty: i.qty + 1 } : i)
      }
      if (avail <= 0) { toast.error(`${p.name} stok habis`); return prev }
      return [...prev, { product: p, qty: 1, discount: 0 }]
    })
  }

  const setQty = (id: string, qtyNew: number) => {
    setCart(prev => prev.map(i => {
      if (i.product.id !== id) return i
      const avail = Number(i.product.stock) - Number(i.product.reserved_stock)
      const q = Math.max(0, Math.min(qtyNew, avail))
      return { ...i, qty: q }
    }).filter(i => i.qty > 0))
  }

  const openPayment = () => {
    if (!cart.length) { toast.error('Keranjang kosong'); return }
    setPayments([{ method: 'TUNAI', amount: total }])
    setPayOpen(true)
  }

  const updatePay = (idx: number, patch: Partial<PayLine>) =>
    setPayments(prev => prev.map((p, i) => i === idx ? { ...p, ...patch } : p))

  const addPayLine = () => setPayments(prev => [...prev, { method: 'TRANSFER', amount: 0 }])
  const removePayLine = (idx: number) => setPayments(prev => prev.filter((_, i) => i !== idx))

  const cashReceived = payments.filter(p => p.method === 'TUNAI').reduce((s, p) => s + (p.received ?? p.amount), 0)
  const change = Math.max(cashReceived - paidTotal, 0)

  const canSubmit = useMemo(() => {
    if (!payments.length) return false
    if (paidTotal + 0.001 < total) return false
    return payments.every(p => p.amount > 0 && (p.method !== 'TUNAI' || (p.received ?? p.amount) >= p.amount - 0.001))
  }, [payments, paidTotal, total])

  const submit = async () => {
    if (submitting) return // cegah double click
    setSubmitting(true)
    try {
      const items = cart.map(i => ({
        product_id: i.product.id, product_name: i.product.name,
        quantity: i.qty, discount: i.discount,
        unit_price: i.product.sell_price, cost_price: i.product.cost_price,
      }))
      const payPayload = await Promise.all(payments.map(async p => ({
        method: p.method, amount: p.amount,
        reference_number: p.reference || null, bank_name: p.bank || null,
        proof_url: p.proof ? await uploadFile('payment-proofs', p.proof).catch(() => null) : null,
      })))
      const { data, error } = await supabase.rpc('create_sale', {
        p_customer_id: customerId || null,
        p_items: items,
        p_discount: trxDiscount,
        p_additional_fee: additionalFee,
        p_notes: notes || null,
        p_payments: payPayload,
        p_paid_amount: cashReceived || paidTotal,
        p_change_amount: change,
      })
      if (error) { toast.error(error.message); return }
      idempotencyKey.current = crypto.randomUUID()
      // ambil transaksi lengkap untuk struk
      const { data: tx } = await supabase.from('transactions')
        .select('*, transaction_items(*), payments(*), customer:customers(name, whatsapp), cashier:profiles!transactions_cashier_id_fkey(full_name)')
        .eq('id', data.trx_id).single()
      setDoneTx(tx as Transaction)
      setPayOpen(false)
      setCart([]); setTrxDiscount(0); setAdditionalFee(0); setNotes('')
      setPayments([{ method: 'TUNAI', amount: 0 }])
      load()
    } finally {
      setSubmitting(false)
    }
  }

  const finishReceipt = () => { setDoneTx(null); setSearch('') }

  if (loading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Kasir</h1>
        <Badge tone="green">{profile?.full_name}</Badge>
      </div>

      <div className="grid lg:grid-cols-5 gap-4">
        {/* Produk */}
        <div className="lg:col-span-3 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input className="pl-9" placeholder="Cari produk / scan barcode..." value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select className="w-40" value={catFilter} onChange={e => setCatFilter(e.target.value)}>
              <option value="">Semua</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[65vh] overflow-y-auto pr-1">
            {filtered.map(p => {
              const avail = Number(p.stock) - Number(p.reserved_stock)
              const out = avail <= 0
              return (
                <button key={p.id} onClick={() => addToCart(p)} disabled={out}
                  className={`text-left rounded-xl border bg-white p-3 transition-all active:scale-95 ${out ? 'opacity-50' : 'hover:border-primary-400 hover:shadow'} ${cart.some(i => i.product.id === p.id) ? 'border-primary-500 ring-1 ring-primary-500' : 'border-gray-200'}`}>
                  {p.photo_url
                    ? <img src={p.photo_url} className="h-20 w-full rounded-lg object-cover mb-2" />
                    : <div className="h-20 w-full rounded-lg bg-primary-50 flex items-center justify-center text-primary-300 font-bold text-2xl mb-2">{p.name.slice(0, 1)}</div>}
                  <div className="text-sm font-medium text-gray-900 line-clamp-2 min-h-[2.5em]">{p.name}</div>
                  <div className="flex justify-between items-center mt-1">
                    <span className="text-primary-700 font-bold text-sm">{rupiah(p.sell_price)}</span>
                    <span className={`text-xs ${out ? 'text-red-500' : 'text-gray-400'}`}>Stok {qty(avail)}</span>
                  </div>
                </button>
              )
            })}
            {!filtered.length && <p className="col-span-full text-center text-gray-400 py-10">Produk tidak ditemukan</p>}
          </div>
        </div>

        {/* Keranjang */}
        <div className="lg:col-span-2">
          <Card className="flex flex-col max-h-[80vh]">
            <div className="p-4 border-b flex items-center justify-between">
              <h2 className="font-semibold flex items-center gap-2"><ShoppingCart className="h-4 w-4" /> Keranjang</h2>
              {cart.length > 0 && <Button variant="ghost" size="sm" onClick={() => setCart([])}>Kosongkan</Button>}
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {!cart.length && <p className="text-center text-gray-400 py-8 text-sm">Tap produk untuk menambah</p>}
              {cart.map(i => (
                <div key={i.product.id} className="rounded-lg border border-gray-200 p-2.5">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{i.product.name}</div>
                      <div className="text-xs text-gray-500">{rupiah(i.product.sell_price)} / {i.product.unit}</div>
                    </div>
                    <button onClick={() => setCart(cart.filter(c => c.product.id !== i.product.id))} className="text-gray-400 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(i.product.id, i.qty - 1)}><Minus className="h-3 w-3" /></Button>
                      <span className="w-10 text-center text-sm font-semibold">{i.qty}</span>
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(i.product.id, i.qty + 1)}><Plus className="h-3 w-3" /></Button>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold">{rupiah(i.product.sell_price * i.qty - i.discount)}</div>
                      <button className="text-xs text-primary-600" onClick={() => {
                        const d = prompt('Diskon item (Rp):', String(i.discount))
                        if (d !== null) setCart(cart.map(c => c.product.id === i.product.id ? { ...c, discount: Math.max(0, Number(d) || 0) } : c))
                      }}>Diskon</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="p-4 border-t space-y-2 bg-gray-50 rounded-b-xl">
              <div className="space-y-1.5">
                <Label className="text-xs">Pelanggan</Label>
                <Select value={customerId} onChange={e => setCustomerId(e.target.value)}>
                  <option value="">Pelanggan Umum</option>
                  {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
              <div className="flex justify-between text-sm"><span>Subtotal</span><span>{rupiah(subtotal)}</span></div>
              <div className="flex gap-2">
                <div className="flex-1"><Label className="text-xs">Diskon Transaksi</Label>
                  <MoneyInput value={trxDiscount} onChange={setTrxDiscount} placeholder="0" /></div>
                <div className="flex-1"><Label className="text-xs">Biaya Tambahan</Label>
                  <MoneyInput value={additionalFee} onChange={setAdditionalFee} placeholder="0" /></div>
              </div>
              <div className="flex justify-between text-base font-bold border-t pt-2"><span>Total</span><span className="text-primary-700">{rupiah(total)}</span></div>
              <Input placeholder="Catatan (opsional)" value={notes} onChange={e => setNotes(e.target.value)} />
              <Button className="w-full" size="lg" onClick={openPayment} disabled={!cart.length}>
                <CheckCircle2 className="h-5 w-5" /> Bayar {rupiah(total)}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Dialog pembayaran */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Pembayaran — Total {rupiah(total)}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {payments.map((p, idx) => (
              <div key={idx} className="rounded-lg border border-gray-200 p-3 space-y-2">
                <div className="flex gap-2 items-center">
                  <Select className="flex-1" value={p.method} onChange={e => updatePay(idx, { method: e.target.value as PayLine['method'] })}>
                    <option value="TUNAI">Tunai</option>
                    <option value="TRANSFER">Transfer Bank</option>
                    <option value="QRIS">QRIS</option>
                  </Select>
                  {payments.length > 1 && <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => removePayLine(idx)}><Trash2 className="h-4 w-4" /></Button>}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><Label className="text-xs">Nominal</Label>
                    <MoneyInput value={p.amount} onChange={n => updatePay(idx, { amount: n })} placeholder="0" /></div>
                  {p.method === 'TUNAI' ? (
                    <div><Label className="text-xs">Uang Diterima</Label>
                      <MoneyInput value={p.received ?? 0} onChange={n => updatePay(idx, { received: n })} placeholder={String(p.amount)} /></div>
                  ) : (
                    <>
                      {p.method === 'TRANSFER' && <div><Label className="text-xs">Bank</Label>
                        <Select value={p.bank ?? ''} onChange={e => updatePay(idx, { bank: e.target.value })}>
                          <option value="">Pilih bank</option>{BANKS.map(b => <option key={b}>{b}</option>)}
                        </Select></div>}
                      <div><Label className="text-xs">No. Referensi</Label>
                        <Input value={p.reference ?? ''} onChange={e => updatePay(idx, { reference: e.target.value })} /></div>
                    </>
                  )}
                </div>
                {p.method !== 'TUNAI' && (
                  <div>
                    <Label className="text-xs">Bukti Pembayaran (opsional)</Label>
                    <Input type="file" accept="image/*,application/pdf" className="h-9 text-xs" onChange={e => updatePay(idx, { proof: e.target.files?.[0] ?? null })} />
                    <p className="text-xs text-amber-600 mt-1">Menunggu verifikasi admin setelah bukti diunggah.</p>
                  </div>
                )}
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addPayLine}>+ Tambah Metode Bayar (campuran)</Button>
            <div className="rounded-lg bg-gray-50 p-3 text-sm space-y-1">
              <div className="flex justify-between"><span>Total Dibayar</span><span className="font-semibold">{rupiah(paidTotal)}</span></div>
              <div className="flex justify-between"><span>Kembalian</span><span className="font-semibold text-primary-700">{rupiah(change)}</span></div>
              {paidTotal + 0.001 < total && <p className="text-xs text-red-600">Kurang {rupiah(total - paidTotal)}</p>}
            </div>
            {payments.some(p => p.method === 'QRIS') && settings.qris_url && (
              <div className="text-center"><img src={settings.qris_url} className="mx-auto h-40 rounded-lg border" alt="QRIS" /></div>
            )}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setPayOpen(false)}>Batal</Button>
            <Button onClick={submit} disabled={!canSubmit || submitting}>
              {submitting ? 'Memproses...' : 'Selesaikan Transaksi'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Struk setelah transaksi */}
      <Dialog open={!!doneTx} onOpenChange={o => !o && finishReceipt()}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Transaksi Berhasil — {doneTx?.trx_number}</DialogTitle></DialogHeader>
          {doneTx && (
            <>
              <div ref={receiptRef} className="bg-white rounded-lg border overflow-auto max-h-[50vh]">
                <Receipt tx={doneTx} cashierName={profile?.full_name} width={receiptWidth} />
              </div>
              <div className="flex flex-wrap gap-2 justify-center">
                <Button size="sm" variant="outline" onClick={() => setReceiptWidth(w => w === '80' ? '58' : w === '58' ? 'A4' : '80')}>Ukuran: {receiptWidth === 'A4' ? 'A4' : receiptWidth + 'mm'}</Button>
                <Button size="sm" onClick={() => receiptRef.current && printReceipt(receiptRef.current)}>Cetak</Button>
                <Button size="sm" variant="outline" onClick={() => receiptRef.current && receiptToPdf(receiptRef.current, `${doneTx.trx_number}.pdf`)}>PDF</Button>
                <Button size="sm" variant="outline" onClick={() => doneTx && shareWhatsApp(doneTx, settings)}>WhatsApp</Button>
              </div>
              <Button className="w-full mt-2" onClick={finishReceipt}>Transaksi Baru</Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
