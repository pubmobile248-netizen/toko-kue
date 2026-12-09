import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Select, Spinner, EmptyState } from '@/components/ui'
import { rupiah, dateId } from '@/lib/format'
import { Plus, Search, Trash2, Wallet, CalendarDays, PieChart, TrendingDown } from 'lucide-react'
import { toast } from 'sonner'
import type { Expense, ExpenseCategory } from '@/lib/types'
import { useAuth } from '@/hooks/useAuth'
import { MoneyInput } from '@/components/MoneyInput'

const CAT_TONE: Record<string, 'green' | 'gold' | 'red' | 'gray' | 'blue' | 'emerald'> = {
  BAHAN_BAKU: 'green', KEMASAN: 'emerald', TRANSPORTASI: 'blue',
  GAJI: 'gold', LISTRIK: 'gold', SEWA: 'gold', LAINNYA: 'gray',
}
const CAT_ICON: Record<string, string> = {
  BAHAN_BAKU: '🥣', KEMASAN: '📦', TRANSPORTASI: '🚚', GAJI: '👷', LISTRIK: '⚡', SEWA: '🏠', LAINNYA: '🧾',
}

export default function Expenses() {
  const { profile } = useAuth()
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ category_id: '', description: '', amount: '', expense_date: new Date().toISOString().slice(0, 10), payment_method: 'TUNAI' })
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const [e, c] = await Promise.all([
      supabase.from('expenses').select('*, category:expense_categories(name, type)').order('expense_date', { ascending: false }).limit(500),
      supabase.from('expense_categories').select('*').order('name'),
    ])
    setExpenses((e.data ?? []) as unknown as Expense[])
    setCategories((c.data ?? []) as ExpenseCategory[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = expenses.filter(e =>
    !search || e.description.toLowerCase().includes(search.toLowerCase()) || (e.category?.name ?? '').toLowerCase().includes(search.toLowerCase())
  )

  const stats = useMemo(() => {
    const now = new Date()
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
    const today = now.toISOString().slice(0, 10)
    const monthTotal = expenses.filter(e => e.expense_date >= monthStart).reduce((s, e) => s + Number(e.amount), 0)
    const todayTotal = expenses.filter(e => e.expense_date === today).reduce((s, e) => s + Number(e.amount), 0)
    const byCat = new Map<string, number>()
    expenses.forEach(e => {
      const k = e.category?.name ?? 'Lainnya'
      byCat.set(k, (byCat.get(k) ?? 0) + Number(e.amount))
    })
    const topCat = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]
    return { monthTotal, todayTotal, count: expenses.length, topCat }
  }, [expenses])

  const save = async () => {
    if (!form.description.trim() || !form.amount || Number(form.amount) <= 0) { toast.error('Deskripsi & nominal wajib diisi'); return }
    setSaving(true)
    const num = `EXP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 9000 + 1000)}`
    const { error } = await supabase.from('expenses').insert({
      expense_number: num, category_id: form.category_id || null,
      description: form.description, amount: Number(form.amount),
      expense_date: form.expense_date, payment_method: form.payment_method,
      created_by: profile?.id,
    })
    setSaving(false)
    if (error) toast.error(error.message)
    else { toast.success('Pengeluaran dicatat'); setDialogOpen(false); setForm({ category_id: '', description: '', amount: '', expense_date: new Date().toISOString().slice(0, 10), payment_method: 'TUNAI' }); load() }
  }

  const remove = async (e: Expense) => {
    if (!confirm(`Hapus pengeluaran "${e.expense_number}"?`)) return
    const { error } = await supabase.from('expenses').delete().eq('id', e.id)
    if (error) toast.error(error.message); else { toast.success('Pengeluaran dihapus'); load() }
  }

  const cards = [
    { label: 'Total Bulan Ini', value: stats.monthTotal, icon: Wallet, cls: 'text-red-600 bg-red-50' },
    { label: 'Hari Ini', value: stats.todayTotal, icon: CalendarDays, cls: 'text-orange-600 bg-orange-50' },
    { label: 'Jumlah Catatan', value: stats.count, icon: PieChart, cls: 'text-blue-600 bg-blue-50', plain: true },
    { label: 'Kategori Terbesar', value: stats.topCat?.[0] ?? '-', icon: TrendingDown, cls: 'text-purple-600 bg-purple-50', plain: true },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Pengeluaran Operasional</h1>
          <p className="text-sm text-gray-500">Total tercatat: <span className="font-semibold text-red-600">{rupiah(filtered.reduce((s, e) => s + Number(e.amount), 0))}</span></p>
        </div>
        <Button size="sm" onClick={() => setDialogOpen(true)} className="shadow-sm"><Plus className="h-4 w-4" /> Catat Pengeluaran</Button>
      </div>

      {/* Kartu ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(c => (
          <Card key={c.label} className="p-4">
            <div className={`h-9 w-9 rounded-lg flex items-center justify-center ${c.cls}`}><c.icon className="h-4 w-4" /></div>
            <p className="mt-2 text-xs text-gray-500">{c.label}</p>
            <p className="text-base font-bold text-gray-900 truncate">{c.plain ? String(c.value) : rupiah(Number(c.value))}</p>
          </Card>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input className="pl-9 bg-white" placeholder="Cari deskripsi / kategori..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <Card className="overflow-hidden">
        {loading ? <div className="p-10 flex justify-center"><Spinner className="h-7 w-7" /></div> :
          filtered.length ? (
            <>
              {/* Versi desktop: tabel */}
              <div className="hidden sm:block overflow-x-auto">
                <Table>
                  <THead><TR className="bg-gray-50"><TH>No.</TH><TH>Tanggal</TH><TH>Kategori</TH><TH>Deskripsi</TH><TH className="text-right">Nominal</TH><TH>Bayar</TH><TH className="w-12"></TH></TR></THead>
                  <TBody>
                    {filtered.map(e => (
                      <TR key={e.id}>
                        <TD className="font-mono text-xs text-gray-400">{e.expense_number}</TD>
                        <TD className="text-sm whitespace-nowrap">{dateId(e.expense_date)}</TD>
                        <TD>
                          <Badge tone={CAT_TONE[e.category?.type ?? 'LAINNYA'] ?? 'gray'}>
                            {CAT_ICON[e.category?.type ?? 'LAINNYA']} {e.category?.name ?? 'Lainnya'}
                          </Badge>
                        </TD>
                        <TD className="text-sm">{e.description}</TD>
                        <TD className="text-right font-semibold text-red-600">{rupiah(e.amount)}</TD>
                        <TD><Badge tone="gray">{e.payment_method ?? '-'}</Badge></TD>
                        <TD><Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-red-50" onClick={() => remove(e)}><Trash2 className="h-4 w-4 text-red-400" /></Button></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
              {/* Versi HP: kartu */}
              <div className="sm:hidden divide-y">
                {filtered.map(e => (
                  <div key={e.id} className="p-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge tone={CAT_TONE[e.category?.type ?? 'LAINNYA'] ?? 'gray'}>{e.category?.name ?? 'Lainnya'}</Badge>
                        <span className="text-xs text-gray-400">{dateId(e.expense_date)}</span>
                      </div>
                      <p className="text-sm font-medium mt-1 truncate">{e.description}</p>
                      <p className="text-xs text-gray-400">{e.expense_number} · {e.payment_method ?? '-'}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-red-600">{rupiah(e.amount)}</p>
                      <button onClick={() => remove(e)} className="text-xs text-red-400 mt-1">Hapus</button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : <EmptyState title="Belum ada pengeluaran" hint="Klik Catat Pengeluaran untuk mulai" />}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Catat Pengeluaran</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Kategori</Label>
              <Select value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })}>
                <option value="">- Pilih -</option>
                {categories.map(c => <option key={c.id} value={c.id}>{CAT_ICON[c.type] ?? '🧾'} {c.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Deskripsi *</Label><Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="cth: Beli tepung 25kg" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Nominal *</Label><MoneyInput value={Number(form.amount) || 0} onChange={n => setForm({ ...form, amount: n ? String(n) : '' })} /></div>
              <div className="space-y-1.5"><Label>Tanggal</Label><Input type="date" value={form.expense_date} onChange={e => setForm({ ...form, expense_date: e.target.value })} /></div>
            </div>
            <div className="space-y-1.5"><Label>Metode Bayar</Label>
              <Select value={form.payment_method} onChange={e => setForm({ ...form, payment_method: e.target.value })}>
                <option value="TUNAI">Tunai</option><option value="TRANSFER">Transfer</option><option value="QRIS">QRIS</option>
              </Select>
            </div>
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
