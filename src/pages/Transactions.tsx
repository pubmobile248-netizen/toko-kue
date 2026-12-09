import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Select, Spinner, EmptyState, Textarea } from '@/components/ui'
import { rupiah, qty, dateId, dateTimeId } from '@/lib/format'
import { Search, Eye, Printer, XCircle, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import type { Transaction } from '@/lib/types'
import { useAuth } from '@/hooks/useAuth'
import { useStoreSettings } from '@/hooks/useStoreSettings'
import Receipt, { printReceipt, receiptToPdf, shareWhatsApp } from '@/components/Receipt'

export default function Transactions() {
  const { role, profile } = useAuth()
  const { settings } = useStoreSettings()
  const isManager = role === 'OWNER' || role === 'ADMIN'
  const [txs, setTxs] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [detail, setDetail] = useState<Transaction | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnItems, setReturnItems] = useState<Record<string, { qty: number; condition: string }>>({})
  const [returnReason, setReturnReason] = useState('')
  const receiptRef = useRef<HTMLDivElement>(null)
  const [receiptWidth, setReceiptWidth] = useState<'58' | '80' | 'A4'>('80')

  const [pendingPayments, setPendingPayments] = useState<{ id: string; method: string; amount: number; reference_number?: string; proof_url?: string; transaction?: { trx_number: string } | null; order?: { order_number: string } | null }[]>([])

  const loadPendingPayments = async () => {
    if (!isManager) return
    const { data } = await supabase.from('payments')
      .select('id, method, amount, reference_number, proof_url, transaction:transactions(trx_number), orders(order_number)')
      .eq('status', 'PENDING').order('paid_at', { ascending: false }).limit(50)
    setPendingPayments((data ?? []) as any)
  }

  const verifyPayment = async (id: string, approve: boolean) => {
    const { error } = await supabase.rpc('verify_payment', { p_payment_id: id, p_approve: approve })
    if (error) toast.error(error.message)
    else { toast.success(approve ? 'Pembayaran diverifikasi' : 'Pembayaran ditolak'); loadPendingPayments(); load() }
  }

  const load = async () => {
    let q = supabase.from('transactions')
      .select('*, cashier:profiles!transactions_cashier_id_fkey(full_name), customer:customers(name, whatsapp), transaction_items(*), payments(*)')
      .order('created_at', { ascending: false }).limit(300)
    if (dateFrom) q = q.gte('created_at', dateFrom + 'T00:00:00+07:00')
    if (dateTo) q = q.lte('created_at', dateTo + 'T23:59:59+07:00')
    const { data } = await q
    setTxs((data ?? []) as Transaction[])
    setLoading(false)
    loadPendingPayments()
  }
  useEffect(() => { load() }, [dateFrom, dateTo])

  const filtered = useMemo(() => txs.filter(t => {
    const q = search.toLowerCase()
    const ok = !q || t.trx_number.toLowerCase().includes(q) || (t.customer?.name ?? '').toLowerCase().includes(q)
    const okStatus = !statusFilter || t.status === statusFilter
    return ok && okStatus
  }), [txs, search, statusFilter])

  const openDetail = async (t: Transaction) => {
    const { data } = await supabase.from('transactions')
      .select('*, cashier:profiles!transactions_cashier_id_fkey(full_name), customer:customers(name, whatsapp, address), transaction_items(*), payments(*)')
      .eq('id', t.id).single()
    setDetail(data as Transaction)
  }

  const doCancel = async () => {
    if (!detail || !cancelReason.trim()) { toast.error('Alasan pembatalan wajib diisi'); return }
    const { error } = await supabase.rpc('cancel_transaction', { p_tx_id: detail.id, p_reason: cancelReason })
    if (error) toast.error(error.message)
    else { toast.success('Transaksi dibatalkan, stok dikembalikan'); setCancelOpen(false); setCancelReason(''); setDetail(null); load() }
  }

  const doReturn = async () => {
    if (!detail) return
    const items = (detail.transaction_items ?? [])
      .filter(i => (returnItems[i.id]?.qty ?? 0) > 0)
      .map(i => ({
        transaction_item_id: i.id, product_id: i.product_id, product_name: i.product_name,
        quantity: returnItems[i.id].qty, unit_price: i.unit_price,
        condition: returnItems[i.id].condition,
      }))
    if (!items.length) { toast.error('Pilih minimal satu item'); return }
    const { error } = await supabase.rpc('process_return', {
      p_tx_id: detail.id, p_reason: returnReason || 'Retur barang', p_items: items,
    })
    if (error) toast.error(error.message)
    else { toast.success('Retur diproses'); setReturnOpen(false); setReturnItems({}); setReturnReason(''); setDetail(null); load() }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Riwayat Transaksi</h1>
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input className="pl-9" placeholder="Cari no. transaksi / pelanggan..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Input type="date" className="w-40" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
        <Input type="date" className="w-40" value={dateTo} onChange={e => setDateTo(e.target.value)} />
        <Select className="w-36" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">Semua Status</option>
          <option value="COMPLETED">Selesai</option>
          <option value="CANCELLED">Dibatalkan</option>
        </Select>
      </div>

      {isManager && pendingPayments.length > 0 && (
        <Card className="border-gold-300 bg-gold-50/50">
          <div className="p-4 border-b font-semibold text-sm">Pembayaran Menunggu Verifikasi ({pendingPayments.length})</div>
          <div className="divide-y">
            {pendingPayments.map(p => (
              <div key={p.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-medium">{p.transaction?.trx_number ?? p.order?.order_number ?? '-'}</span>
                  <span className="ml-2 text-gray-500">{p.method}{p.reference_number ? ` · Ref ${p.reference_number}` : ''}</span>
                  <span className="ml-2 font-semibold">{rupiah(p.amount)}</span>
                  {p.proof_url && <a href={p.proof_url} target="_blank" rel="noreferrer" className="ml-2 text-primary-600 underline text-xs">Lihat bukti</a>}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => verifyPayment(p.id, true)}>Verifikasi</Button>
                  <Button size="sm" variant="destructive" onClick={() => verifyPayment(p.id, false)}>Tolak</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> :
          filtered.length ? (
            <Table>
              <THead><TR><TH>No. Transaksi</TH><TH>Tanggal</TH><TH>Kasir</TH><TH>Pelanggan</TH><TH className="text-right">Total</TH><TH>Pembayaran</TH><TH>Status</TH><TH className="w-28"></TH></TR></THead>
              <TBody>
                {filtered.map(t => (
                  <TR key={t.id} className={t.status === 'CANCELLED' ? 'opacity-60' : ''}>
                    <TD className="font-mono text-xs">{t.trx_number}</TD>
                    <TD className="text-sm whitespace-nowrap">{dateTimeId(t.created_at)}</TD>
                    <TD className="text-sm">{(t as any).cashier?.full_name ?? '-'}</TD>
                    <TD className="text-sm">{(t as any).customer?.name ?? 'Umum'}</TD>
                    <TD className="text-right font-medium">{rupiah(t.total)}</TD>
                    <TD className="text-xs">
                      {(t.payments ?? []).map(p => (
                        <Badge key={p.id} tone={p.method === 'TUNAI' ? 'green' : p.method === 'TRANSFER' ? 'blue' : 'gold'} className="mr-1">
                          {p.method === 'TUNAI' ? 'Tunai' : p.method === 'TRANSFER' ? 'Transfer' : 'QRIS'}{p.status === 'PENDING' ? ' ⏳' : ''}
                        </Badge>
                      ))}
                      {!(t.payments ?? []).length && <span className="text-gray-400">Tunai</span>}
                    </TD>
                    <TD><Badge tone={t.status === 'COMPLETED' ? 'green' : 'red'}>{t.status === 'COMPLETED' ? 'Selesai' : 'Batal'}</Badge></TD>
                    <TD>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDetail(t)} title="Detail"><Eye className="h-4 w-4" /></Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Tidak ada transaksi" />}
      </Card>

      {/* Detail transaksi */}
      <Dialog open={!!detail} onOpenChange={o => !o && setDetail(null)}>
        <DialogContent className="max-w-2xl">
          {detail && (
            <>
              <DialogHeader><DialogTitle>Detail {detail.trx_number}</DialogTitle></DialogHeader>
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p><span className="text-gray-500">Tanggal:</span> {dateTimeId(detail.created_at)}</p>
                  <p><span className="text-gray-500">Kasir:</span> {(detail as any).cashier?.full_name ?? '-'}</p>
                  <p><span className="text-gray-500">Pelanggan:</span> {(detail as any).customer?.name ?? 'Umum'}{(detail as any).customer?.whatsapp ? ` (${(detail as any).customer.whatsapp})` : ''}</p>
                  <p><span className="text-gray-500">Status:</span> {detail.status === 'COMPLETED' ? 'Selesai' : 'Dibatalkan'}</p>
                  {detail.cancel_reason && <p className="text-red-600">Alasan batal: {detail.cancel_reason}</p>}
                </div>
                <div>
                  <p><span className="text-gray-500">Subtotal:</span> {rupiah(detail.subtotal)}</p>
                  <p><span className="text-gray-500">Diskon:</span> {rupiah(detail.discount)}</p>
                  <p><span className="text-gray-500">Biaya Tambahan:</span> {rupiah(detail.additional_fee)}</p>
                  <p className="font-bold"><span className="text-gray-500">Total:</span> {rupiah(detail.total)}</p>
                  <p><span className="text-gray-500">Dibayar:</span> {rupiah(detail.paid_amount)} · Kembali: {rupiah(detail.change_amount)}</p>
                </div>
              </div>
              <Table>
                <THead><TR><TH>Item</TH><TH className="text-right">Qty</TH><TH className="text-right">Harga</TH><TH className="text-right">Diskon</TH><TH className="text-right">Total</TH>{detail.status === 'COMPLETED' && isManager && <TH className="w-20">Retur</TH>}</TR></THead>
                <TBody>
                  {(detail.transaction_items ?? []).map(i => (
                    <TR key={i.id}>
                      <TD>{i.product_name}</TD>
                      <TD className="text-right">{qty(i.quantity)}</TD>
                      <TD className="text-right">{rupiah(i.unit_price)}</TD>
                      <TD className="text-right">{Number(i.discount) ? rupiah(i.discount) : '-'}</TD>
                      <TD className="text-right font-medium">{rupiah(i.total)}</TD>
                      {detail.status === 'COMPLETED' && isManager && (
                        <TD>
                          <Input type="number" min="0" max={i.quantity} className="h-8 w-16 text-xs" placeholder="0"
                            value={returnItems[i.id]?.qty ?? ''}
                            onChange={e => {
                              const v = Math.min(Number(e.target.value) || 0, Number(i.quantity))
                              setReturnItems({ ...returnItems, [i.id]: { qty: v, condition: returnItems[i.id]?.condition ?? 'BAIK' } })
                            }} />
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>
              {(detail.payments ?? []).length > 0 && (
                <div className="text-sm space-y-1">
                  <p className="font-medium">Pembayaran:</p>
                  {(detail.payments ?? []).map(p => (
                    <div key={p.id} className="flex justify-between text-gray-600">
                      <span>{p.method} {p.bank_name ? `· ${p.bank_name}` : ''} {p.reference_number ? `· Ref ${p.reference_number}` : ''} — {p.status === 'VERIFIED' ? 'Terverifikasi' : p.status === 'PENDING' ? 'Menunggu verifikasi' : 'Ditolak'}</span>
                      <span>{rupiah(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2 justify-between items-center pt-2 border-t">
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setReceiptWidth(w => w === '80' ? '58' : w === '58' ? 'A4' : '80')}>Ukuran {receiptWidth === 'A4' ? 'A4' : receiptWidth + 'mm'}</Button>
                  <Button size="sm" onClick={() => receiptRef.current && printReceipt(receiptRef.current)}><Printer className="h-4 w-4" /> Cetak</Button>
                  <Button size="sm" variant="outline" onClick={() => receiptRef.current && receiptToPdf(receiptRef.current, `${detail.trx_number}.pdf`)}>PDF</Button>
                  <Button size="sm" variant="outline" onClick={() => shareWhatsApp(detail, settings)}>WA</Button>
                </div>
                {detail.status === 'COMPLETED' && (
                  <div className="flex gap-2">
                    {isManager && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setReturnOpen(true)}><RotateCcw className="h-4 w-4" /> Retur</Button>
                        <Button size="sm" variant="destructive" onClick={() => setCancelOpen(true)}><XCircle className="h-4 w-4" /> Batalkan</Button>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div ref={receiptRef} className="hidden">
                <Receipt tx={detail} cashierName={(detail as any).cashier?.full_name} width={receiptWidth} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog batal */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Batalkan Transaksi</DialogTitle></DialogHeader>
          <p className="text-sm text-gray-600">Stok akan dikembalikan dan transaksi ditandai batal (tidak dihapus).</p>
          <div className="space-y-1.5"><Label>Alasan *</Label>
            <Textarea value={cancelReason} onChange={e => setCancelReason(e.target.value)} placeholder="cth: Salah input, pelanggan batal" /></div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Kembali</Button>
            <Button variant="destructive" onClick={doCancel}>Ya, Batalkan</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog retur */}
      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Proses Retur</DialogTitle></DialogHeader>
          <p className="text-xs text-gray-500">Isi jumlah retur per item. Kondisi BAIK → stok kembali; RUSAK → tidak masuk stok.</p>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {(detail?.transaction_items ?? []).map(i => {
              const r = returnItems[i.id]
              if (!r || r.qty <= 0) return null
              return (
                <div key={i.id} className="flex items-center justify-between text-sm border-b pb-2">
                  <span>{i.product_name} ×{r.qty}</span>
                  <Select className="h-8 w-28 text-xs" value={r.condition} onChange={e => setReturnItems({ ...returnItems, [i.id]: { ...r, condition: e.target.value } })}>
                    <option value="BAIK">Kondisi Baik</option>
                    <option value="RUSAK">Rusak</option>
                  </Select>
                </div>
              )
            })}
            {!Object.values(returnItems).some(r => r.qty > 0) && <p className="text-sm text-gray-400">Belum ada item dipilih</p>}
          </div>
          <div className="space-y-1.5"><Label>Alasan retur</Label>
            <Input value={returnReason} onChange={e => setReturnReason(e.target.value)} /></div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setReturnOpen(false)}>Batal</Button>
            <Button onClick={doReturn}>Proses Retur</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
