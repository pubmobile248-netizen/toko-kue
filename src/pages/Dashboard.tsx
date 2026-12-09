import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Card, CardHeader, CardTitle, CardContent, Badge } from '@/components/ui'
import { rupiah, dateTimeId } from '@/lib/format'
import { ShoppingCart, Wallet, Package, Users, AlertTriangle, ClipboardList } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts'
import type { Transaction, Product } from '@/lib/types'

interface Stats {
  omzetToday: number; omzetMonth: number; trxToday: number
  productCount: number; customerCount: number; lowStock: number
  cash: number; transfer: number; qris: number; piutang: number; pendingOrders: number
  grossProfit: number
}

const COLORS = ['#059669', '#f59e0b', '#3b82f6', '#8b5cf6', '#ef4444']

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [daily, setDaily] = useState<{ name: string; total: number }[]>([])
  const [monthly, setMonthly] = useState<{ name: string; total: number }[]>([])
  const [payMethods, setPayMethods] = useState<{ name: string; value: number }[]>([])
  const [topProducts, setTopProducts] = useState<{ name: string; qty: number; omzet: number }[]>([])
  const [lowStockProducts, setLowStockProducts] = useState<Product[]>([])
  const [recent, setRecent] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    load()
  }, [])

  const load = async () => {
    setLoading(true)
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)

    const [txRes, prodRes, custRes, ordRes, itemsRes] = await Promise.all([
      supabase.from('transactions').select('*, transaction_items(*), payments(*)')
        .eq('status', 'COMPLETED').gte('created_at', monthStart.toISOString()),
      supabase.from('products').select('*').eq('is_active', true).eq('is_deleted', false),
      supabase.from('customers').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('orders').select('id', { count: 'exact', head: true }).not('status', 'in', '(SELESAI,DIBATALKAN)'),
      supabase.from('transaction_items').select('product_id, product_name, quantity, total, cost_price, transaction_id')
        .gte('created_at', monthStart.toISOString()),
    ])

    const txs = (txRes.data ?? []) as Transaction[]
    const todayTx = txs.filter(t => new Date(t.created_at) >= todayStart)
    const monthTx = txs

    let cash = 0, transfer = 0, qris = 0
    monthTx.forEach(t => (t.payments ?? []).forEach(p => {
      if (p.status === 'VERIFIED') {
        if (p.method === 'TUNAI') cash += Number(p.amount)
        else if (p.method === 'TRANSFER') transfer += Number(p.amount)
        else if (p.method === 'QRIS') qris += Number(p.amount)
      }
    }))
    // fallback: jika tidak ada payments rows, pakai paid_amount tunai
    monthTx.forEach(t => {
      if (!(t.payments ?? []).length && Number(t.paid_amount) > 0) cash += Number(t.paid_amount)
    })

    // piutang = order belum lunas
    const { data: openOrders } = await supabase.from('orders').select('remaining_amount').not('status', 'in', '(SELESAI,DIBATALKAN)')
    const piutang = (openOrders ?? []).reduce((s, o) => s + Number(o.remaining_amount), 0)

    // HPP & laba kotor bulan ini
    const txIds = new Set(monthTx.map(t => t.id))
    const monthItems = ((itemsRes.data ?? []) as { transaction_id: string; product_id: string | null; product_name: string; total: number; cost_price: number; quantity: number }[])
      .filter(i => txIds.has(i.transaction_id))
    const hpp = monthItems.reduce((s, i) => s + Number(i.cost_price) * Number(i.quantity), 0)
    const omzetMonth = monthTx.reduce((s, t) => s + Number(t.total), 0)
    const diskonMonth = monthTx.reduce((s, t) => s + Number(t.discount) + Number(t.additional_fee), 0)

    const products = (prodRes.data ?? []) as Product[]
    const low = products.filter(p => Number(p.stock) <= Number(p.min_stock) + 0.0001)
    setLowStockProducts(low.slice(0, 8))

    setStats({
      omzetToday: todayTx.reduce((s, t) => s + Number(t.total), 0),
      omzetMonth, trxToday: todayTx.length,
      productCount: products.length, customerCount: custRes.count ?? 0,
      lowStock: low.length, cash, transfer, qris, piutang,
      pendingOrders: ordRes.count ?? 0,
      grossProfit: omzetMonth - diskonMonth - hpp,
    })

    // grafik harian 14 hari
    const dailyMap = new Map<string, number>()
    const fourteenAgo = new Date(now); fourteenAgo.setDate(now.getDate() - 13)
    for (let d = new Date(fourteenAgo); d <= now; d.setDate(d.getDate() + 1)) {
      dailyMap.set(d.toISOString().slice(0, 10), 0)
    }
    txs.forEach(t => {
      const k = t.created_at.slice(0, 10)
      if (dailyMap.has(k)) dailyMap.set(k, (dailyMap.get(k) ?? 0) + Number(t.total))
    })
    setDaily([...dailyMap.entries()].map(([k, v]) => ({ name: k.slice(5), total: v })))

    // grafik bulanan 6 bulan
    const monthlyMap = new Map<string, number>()
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      monthlyMap.set(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, 0)
    }
    txs.forEach(t => {
      const k = t.created_at.slice(0, 7)
      if (monthlyMap.has(k)) monthlyMap.set(k, (monthlyMap.get(k) ?? 0) + Number(t.total))
    })
    setMonthly([...monthlyMap.entries()].map(([k, v]) => ({ name: k.slice(5), total: v })))

    // metode pembayaran bulan ini
    const pm: Record<string, number> = {}
    monthTx.forEach(t => (t.payments ?? []).forEach(p => {
      if (p.status === 'VERIFIED') pm[p.method] = (pm[p.method] ?? 0) + Number(p.amount)
    }))
    monthTx.forEach(t => { if (!(t.payments ?? []).length && Number(t.paid_amount) > 0) pm['TUNAI'] = (pm['TUNAI'] ?? 0) + Number(t.paid_amount) })
    setPayMethods(Object.entries(pm).map(([name, value]) => ({ name: name === 'TUNAI' ? 'Tunai' : name === 'TRANSFER' ? 'Transfer' : 'QRIS', value })))

    // produk terlaris
    const agg = new Map<string, { name: string; qty: number; omzet: number }>()
    monthItems.forEach(i => {
      const cur = agg.get(i.product_id ?? i.product_name) ?? { name: i.product_name, qty: 0, omzet: 0 }
      cur.qty += Number(i.quantity); cur.omzet += Number(i.total)
      agg.set(i.product_id ?? i.product_name, cur)
    })
    setTopProducts([...agg.values()].sort((a, b) => b.omzet - a.omzet).slice(0, 5))

    // transaksi terbaru
    const { data: recentData } = await supabase
      .from('transactions').select('*, cashier:profiles!transactions_cashier_id_fkey(full_name), customer:customers(name, whatsapp), transaction_items(*), payments(*)')
      .order('created_at', { ascending: false }).limit(8)
    setRecent((recentData ?? []) as Transaction[])
    setLoading(false)
  }

  const cards = [
    { label: 'Omzet Hari Ini', value: stats?.omzetToday ?? 0, icon: ShoppingCart, color: 'text-primary-600 bg-primary-50' },
    { label: 'Omzet Bulan Ini', value: stats?.omzetMonth ?? 0, icon: Wallet, color: 'text-gold-600 bg-gold-50' },
    { label: 'Transaksi Hari Ini', value: stats?.trxToday ?? 0, icon: ReceiptIcon, color: 'text-blue-600 bg-blue-50', plain: true },
    { label: 'Total Produk', value: stats?.productCount ?? 0, icon: Package, color: 'text-purple-600 bg-purple-50', plain: true },
    { label: 'Total Pelanggan', value: stats?.customerCount ?? 0, icon: Users, color: 'text-pink-600 bg-pink-50', plain: true },
    { label: 'Stok Menipis', value: stats?.lowStock ?? 0, icon: AlertTriangle, color: 'text-red-600 bg-red-50', plain: true },
    { label: 'Pembayaran Tunai', value: stats?.cash ?? 0, icon: Wallet, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'Pembayaran Transfer', value: stats?.transfer ?? 0, icon: Wallet, color: 'text-sky-600 bg-sky-50' },
    { label: 'Pembayaran QRIS', value: stats?.qris ?? 0, icon: Wallet, color: 'text-violet-600 bg-violet-50' },
    { label: 'Total Piutang', value: stats?.piutang ?? 0, icon: ClipboardList, color: 'text-orange-600 bg-orange-50' },
    { label: 'Pesanan Belum Selesai', value: stats?.pendingOrders ?? 0, icon: ClipboardList, color: 'text-teal-600 bg-teal-50', plain: true },
    { label: 'Estimasi Laba Kotor', value: stats?.grossProfit ?? 0, icon: Wallet, color: 'text-primary-700 bg-primary-100' },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
        {cards.map(c => (
          <Card key={c.label} className="p-4">
            <div className="flex items-start justify-between">
              <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${c.color}`}>
                <c.icon className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-xs text-gray-500">{c.label}</p>
            <p className="text-lg font-bold text-gray-900 truncate">
              {c.plain ? c.value : rupiah(c.value)}
            </p>
          </Card>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle>Penjualan Harian (14 hari)</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `${(v / 1000).toFixed(0)}rb`} />
                <Tooltip formatter={((v: number) => rupiah(v)) as any} />
                <Bar dataKey="total" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Penjualan Bulanan (6 bulan)</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `${(v / 1000000).toFixed(1)}jt`} />
                <Tooltip formatter={((v: number) => rupiah(v)) as any} />
                <Bar dataKey="total" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle>Pembayaran per Metode</CardTitle></CardHeader>
          <CardContent className="h-64">
            {payMethods.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={payMethods} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} label>
                    {payMethods.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={((v: number) => rupiah(v)) as any} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : <p className="text-sm text-gray-400 text-center py-16">Belum ada data</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Produk Terlaris</CardTitle></CardHeader>
          <CardContent>
            {topProducts.length ? topProducts.map((p, i) => (
              <div key={i} className="flex justify-between py-2 border-b last:border-0 text-sm">
                <span className="truncate">{p.name}</span>
                <span className="font-medium text-gray-700 shrink-0 ml-2">{p.qty}x · {rupiah(p.omzet)}</span>
              </div>
            )) : <p className="text-sm text-gray-400 text-center py-8">Belum ada penjualan</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-red-500" /> Stok Menipis</CardTitle></CardHeader>
          <CardContent>
            {lowStockProducts.length ? lowStockProducts.map(p => (
              <div key={p.id} className="flex justify-between py-2 border-b last:border-0 text-sm">
                <span className="truncate">{p.name}</span>
                <Badge tone="red">{p.stock} {p.unit}</Badge>
              </div>
            )) : <p className="text-sm text-gray-400 text-center py-8">Semua stok aman</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Transaksi Terbaru</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-gray-500">
                  <th className="py-2 pr-4">No. Transaksi</th><th className="py-2 pr-4">Waktu</th>
                  <th className="py-2 pr-4">Kasir</th><th className="py-2 pr-4">Pelanggan</th>
                  <th className="py-2 pr-4 text-right">Total</th><th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {recent.map(t => (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-4 font-mono text-xs">{t.trx_number}</td>
                    <td className="py-2.5 pr-4">{dateTimeId(t.created_at)}</td>
                    <td className="py-2.5 pr-4">{(t as any).cashier?.full_name ?? '-'}</td>
                    <td className="py-2.5 pr-4">{(t as any).customer?.name ?? 'Umum'}</td>
                    <td className="py-2.5 pr-4 text-right font-medium">{rupiah(t.total)}</td>
                    <td className="py-2.5"><Badge tone={t.status === 'COMPLETED' ? 'green' : 'red'}>{t.status === 'COMPLETED' ? 'Selesai' : 'Batal'}</Badge></td>
                  </tr>
                ))}
                {!recent.length && <tr><td colSpan={6} className="py-8 text-center text-gray-400">Belum ada transaksi</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// ikon tambahan agar tidak perlu import ReceiptText bentrok
import { ReceiptText as ReceiptIcon } from 'lucide-react'
