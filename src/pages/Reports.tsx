import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Badge, Select, Spinner, Table, THead, TBody, TR, TH, TD, Label } from '@/components/ui'
import { rupiah, qty, dateId } from '@/lib/format'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts'
import { Download, FileText } from 'lucide-react'
import { toast } from 'sonner'
import type { Transaction } from '@/lib/types'

const PRESETS = [
  { key: 'today', label: 'Hari Ini' }, { key: 'yesterday', label: 'Kemarin' },
  { key: 'week', label: 'Minggu Ini' }, { key: 'month', label: 'Bulan Ini' },
  { key: 'year', label: 'Tahun Ini' }, { key: 'custom', label: 'Rentang Tanggal' },
]
const COLORS = ['#059669', '#f59e0b', '#3b82f6', '#8b5cf6', '#ef4444', '#14b8a6']

function rangeOf(key: string): [string, string] {
  const now = new Date()
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  switch (key) {
    case 'today': return [iso(now), iso(now)]
    case 'yesterday': { const d = new Date(now); d.setDate(d.getDate() - 1); return [iso(d), iso(d)] }
    case 'week': { const d = new Date(now); d.setDate(d.getDate() - 6); return [iso(d), iso(now)] }
    case 'month': return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(now)]
    case 'year': return [iso(new Date(now.getFullYear(), 0, 1)), iso(now)]
    default: return ['', '']
  }
}

export default function Reports() {
  const [preset, setPreset] = useState('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [txs, setTxs] = useState<Transaction[]>([])
  const [expenses, setExpenses] = useState<{ amount: number; expense_date: string; category?: { name: string } | null }[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'omzet' | 'laba'>('omzet')

  useEffect(() => {
    const [f, t] = preset === 'custom' ? [from, to] : rangeOf(preset)
    if (preset !== 'custom') { setFrom(f); setTo(t) }
    load(f, t)
  }, [preset, from, to])

  const load = async (f: string, t: string) => {
    setLoading(true)
    let q = supabase.from('transactions')
      .select('*, cashier:profiles!transactions_cashier_id_fkey(full_name), customer:customers(name), transaction_items(*), payments(*)')
      .order('created_at', { ascending: false }).limit(2000)
    if (f) q = q.gte('created_at', f + 'T00:00:00+07:00')
    if (t) q = q.lte('created_at', t + 'T23:59:59+07:00')
    const { data } = await q
    setTxs((data ?? []) as Transaction[])

    let eq = supabase.from('expenses').select('amount, expense_date, category:expense_categories(name)')
    if (f) eq = eq.gte('expense_date', f)
    if (t) eq = eq.lte('expense_date', t)
    const { data: ed } = await eq
    setExpenses((ed ?? []) as unknown as typeof expenses)
    setLoading(false)
  }

  const completed = useMemo(() => txs.filter(t => t.status === 'COMPLETED'), [txs])
  const cancelled = useMemo(() => txs.filter(t => t.status === 'CANCELLED'), [txs])

  const grossSales = completed.reduce((s, t) => s + Number(t.subtotal) + Number(t.additional_fee), 0)
  const discounts = completed.reduce((s, t) => s + Number(t.discount) + (t.transaction_items ?? []).reduce((a, i) => a + Number(i.discount), 0), 0)
  const returAmount = 0 // retur dicatat terpisah; nilai retur = total return_items
  const netSales = completed.reduce((s, t) => s + Number(t.total), 0)
  const hpp = (completed.flatMap(t => t.transaction_items ?? [])).reduce((s, i) => s + Number(i.cost_price) * Number(i.quantity), 0)
  const grossProfit = netSales - hpp
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0)
  const netProfit = grossProfit - totalExpenses

  // per metode bayar (verified saja)
  const byMethod = useMemo(() => {
    const m: Record<string, number> = {}
    completed.forEach(t => (t.payments ?? []).forEach(p => {
      if (p.status === 'VERIFIED') m[p.method] = (m[p.method] ?? 0) + Number(p.amount)
    }))
    return Object.entries(m).map(([name, value]) => ({ name: name === 'TUNAI' ? 'Tunai' : name === 'TRANSFER' ? 'Transfer' : 'QRIS', value }))
  }, [completed])

  // per produk
  const byProduct = useMemo(() => {
    const m = new Map<string, { name: string; qty: number; omzet: number }>()
    completed.forEach(t => (t.transaction_items ?? []).forEach(i => {
      const cur = m.get(i.product_id ?? i.product_name) ?? { name: i.product_name, qty: 0, omzet: 0 }
      cur.qty += Number(i.quantity); cur.omzet += Number(i.total)
      m.set(i.product_id ?? i.product_name, cur)
    }))
    return [...m.values()].sort((a, b) => b.omzet - a.omzet)
  }, [completed])

  // harian
  const byDay = useMemo(() => {
    const m = new Map<string, number>()
    completed.forEach(t => { const k = t.created_at.slice(0, 10); m.set(k, (m.get(k) ?? 0) + Number(t.total)) })
    return [...m.entries()].sort().map(([name, total]) => ({ name: name.slice(5), total }))
  }, [completed])

  // per kasir
  const byCashier = useMemo(() => {
    const m = new Map<string, number>()
    completed.forEach(t => { const k = (t as any).cashier?.full_name ?? 'Tidak diketahui'; m.set(k, (m.get(k) ?? 0) + Number(t.total)) })
    return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  }, [completed])

  const exportCSV = () => {
    const header = 'No Transaksi,Tanggal,Kasir,Pelanggan,Subtotal,Diskon,Biaya Tambahan,Total,Status\n'
    const rows = txs.map(t => [t.trx_number, t.created_at.slice(0, 10), (t as any).cashier?.full_name ?? '', (t as any).customer?.name ?? 'Umum',
      t.subtotal, t.discount, t.additional_fee, t.total, t.status].join(',')).join('\n')
    const blob = new Blob(['﻿' + header + rows], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `laporan-${from}_${to}.csv`; a.click()
  }

  const exportPDF = async () => {
    const { jsPDF } = await import('jspdf')
    const { default: autoTable } = await import('jspdf-autotable')
    const doc = new jsPDF()
    doc.setFontSize(14); doc.text('LAPORAN PENJUALAN', 14, 15)
    doc.setFontSize(9); doc.text(`Periode: ${from} s/d ${to}`, 14, 21)
    autoTable(doc, {
      startY: 26,
      head: [['No. Trx', 'Tanggal', 'Kasir', 'Total', 'Status']],
      body: txs.slice(0, 200).map(t => [t.trx_number, t.created_at.slice(0, 10), (t as any).cashier?.full_name ?? '', rupiah(t.total), t.status]),
    })
    doc.save(`laporan-${from}_${to}.pdf`)
  }

  const statCards = [
    { label: 'Penjualan Kotor', value: grossSales, tone: 'text-gray-900' },
    { label: 'Diskon', value: -discounts, tone: 'text-orange-600' },
    { label: 'Penjualan Bersih', value: netSales, tone: 'text-primary-700 font-bold' },
    { label: 'HPP', value: hpp, tone: 'text-gray-700' },
    { label: 'Laba Kotor', value: grossProfit, tone: grossProfit >= 0 ? 'text-primary-700 font-bold' : 'text-red-600 font-bold' },
    { label: 'Biaya Operasional', value: totalExpenses, tone: 'text-red-600' },
    { label: 'Laba Bersih', value: netProfit, tone: netProfit >= 0 ? 'text-primary-800 font-bold' : 'text-red-700 font-bold' },
    { label: 'Transaksi Batal', value: cancelled.length, tone: 'text-red-500' },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Laporan</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4" /> CSV</Button>
          <Button variant="outline" size="sm" onClick={exportPDF}><FileText className="h-4 w-4" /> PDF</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {PRESETS.map(p => (
          <Button key={p.key} size="sm" variant={preset === p.key ? 'default' : 'outline'} onClick={() => setPreset(p.key)}>{p.label}</Button>
        ))}
        {preset === 'custom' && (
          <>
            <Input type="date" className="w-40" value={from} onChange={e => setFrom(e.target.value)} />
            <span>s/d</span>
            <Input type="date" className="w-40" value={to} onChange={e => setTo(e.target.value)} />
          </>
        )}
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant={tab === 'omzet' ? 'default' : 'outline'} onClick={() => setTab('omzet')}>Penjualan</Button>
        <Button size="sm" variant={tab === 'laba' ? 'default' : 'outline'} onClick={() => setTab('laba')}>Laba Rugi</Button>
      </div>

      {loading ? <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {statCards.map(c => (
              <Card key={c.label} className="p-4">
                <p className="text-xs text-gray-500">{c.label}</p>
                <p className={`text-lg ${c.tone}`}>{typeof c.value === 'number' && c.label !== 'Transaksi Batal' ? rupiah(c.value) : c.value}</p>
              </Card>
            ))}
          </div>

          {tab === 'omzet' ? (
            <div className="grid lg:grid-cols-2 gap-4">
              <Card>
                <div className="p-5 pb-0 font-semibold">Penjualan Harian</div>
                <div className="h-64 p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byDay}><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip formatter={((v: number) => rupiah(v)) as any} /><Bar dataKey="total" fill="#059669" radius={[3, 3, 0, 0]} /></BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card>
                <div className="p-5 pb-0 font-semibold">Metode Pembayaran (diverifikasi)</div>
                <div className="h-64 p-4">
                  {byMethod.length ? <ResponsiveContainer width="100%" height="100%">
                    <PieChart><Pie data={byMethod} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} label><Cell fill={COLORS[0]} />{byMethod.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={((v: number) => rupiah(v)) as any} /><Legend /></PieChart>
                  </ResponsiveContainer> : <p className="text-sm text-gray-400 text-center py-16">Belum ada data</p>}
                </div>
              </Card>
              <Card className="lg:col-span-2">
                <div className="p-5 pb-0 font-semibold">Penjualan per Produk</div>
                <div className="p-4 overflow-x-auto">
                  <Table>
                    <THead><TR><TH>Produk</TH><TH className="text-right">Qty</TH><TH className="text-right">Omzet</TH></TR></THead>
                    <TBody>
                      {byProduct.map((p, i) => (
                        <TR key={i}><TD>{p.name}</TD><TD className="text-right">{qty(p.qty)}</TD><TD className="text-right font-medium">{rupiah(p.omzet)}</TD></TR>
                      ))}
                      {!byProduct.length && <TR><TD colSpan={3} className="text-center text-gray-400 py-6">Tidak ada data</TD></TR>}
                    </TBody>
                  </Table>
                </div>
              </Card>
              <Card>
                <div className="p-5 pb-0 font-semibold">Penjualan per Kasir</div>
                <div className="h-56 p-4">
                  {byCashier.length ? <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byCashier} layout="vertical"><XAxis type="number" hide /><YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 10 }} /><Tooltip formatter={((v: number) => rupiah(v)) as any} /><Bar dataKey="value" fill="#8b5cf6" radius={[0, 3, 3, 0]} /></BarChart>
                  </ResponsiveContainer> : <p className="text-sm text-gray-400 text-center py-14">Belum ada data</p>}
                </div>
              </Card>
            </div>
          ) : (
            <Card>
              <div className="p-5 pb-0 font-semibold">Rincian Laba Rugi</div>
              <div className="p-5 space-y-2 text-sm max-w-lg">
                <Row label="Penjualan Kotor" value={grossSales} />
                <Row label="(-) Diskon" value={-discounts} negative />
                <Row label="(-) Retur" value={-returAmount} negative />
                <Row label="= Penjualan Bersih" value={netSales} bold />
                <Row label="(-) HPP" value={-hpp} negative />
                <Row label="= Laba Kotor" value={grossProfit} bold />
                <Row label="(-) Biaya Operasional" value={-totalExpenses} negative />
                <Row label="= Laba Bersih" value={netProfit} bold big />
              </div>
            </Card>
          )}

          <Card>
            <div className="p-5 pb-0 font-semibold">Daftar Transaksi ({txs.length})</div>
            <div className="p-4 overflow-x-auto">
              <Table>
                <THead><TR><TH>No. Trx</TH><TH>Tanggal</TH><TH>Kasir</TH><TH>Pelanggan</TH><TH className="text-right">Total</TH><TH>Status</TH></TR></THead>
                <TBody>
                  {txs.map(t => (
                    <TR key={t.id} className={t.status === 'CANCELLED' ? 'opacity-50' : ''}>
                      <TD className="font-mono text-xs">{t.trx_number}</TD>
                      <TD className="text-sm whitespace-nowrap">{dateId(t.created_at)}</TD>
                      <TD className="text-sm">{(t as any).cashier?.full_name ?? '-'}</TD>
                      <TD className="text-sm">{(t as any).customer?.name ?? 'Umum'}</TD>
                      <TD className="text-right font-medium">{rupiah(t.total)}</TD>
                      <TD><Badge tone={t.status === 'COMPLETED' ? 'green' : 'red'}>{t.status === 'COMPLETED' ? 'Selesai' : 'Batal'}</Badge></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

function Row({ label, value, negative, bold, big }: { label: string; value: number; negative?: boolean; bold?: boolean; big?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? 'border-t pt-2' : ''}`}>
      <span className={bold ? 'font-semibold' : 'text-gray-600'}>{label}</span>
      <span className={`font-medium ${big ? 'text-base' : ''} ${value < 0 ? 'text-red-600' : 'text-gray-900'}`}>{rupiah(value)}</span>
    </div>
  )
}
