import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button, Input, Select, Card, Badge, Dialog, DialogContent, DialogHeader, DialogTitle, Table, THead, TBody, TR, TH, TD, Label, Textarea, Spinner, EmptyState } from '@/components/ui'
import { rupiah, qty } from '@/lib/format'
import { Plus, Search, Pencil, Archive, Download, Upload, Tag, Trash2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { MoneyInput } from '@/components/MoneyInput'
import { toast } from 'sonner'
import type { Product, Category } from '@/lib/types'

const UNITS = ['TOPLES', 'KOTAK', 'PCS', 'PACK', 'KG']
const isManager = (r?: string | null) => r === 'OWNER' || r === 'ADMIN'

const emptyForm = { name: '', category_id: '', barcode: '', unit: 'PCS', sell_price: '', cost_price: '', stock: '0', min_stock: '10', description: '' }

export default function Products() {
  const { role } = useAuth()
  const canEdit = isManager(role)
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('')
  const [stockFilter, setStockFilter] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [catDialog, setCatDialog] = useState(false)
  const [newCat, setNewCat] = useState('')
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = async () => {
    const [p, c] = await Promise.all([
      supabase.from('products').select('*, category:categories(name)').eq('is_deleted', false).order('name'),
      supabase.from('categories').select('*').order('name'),
    ])
    setProducts((p.data ?? []) as Product[])
    setCategories((c.data ?? []) as Category[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => products.filter(p => {
    const q = search.toLowerCase()
    const matchSearch = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode ?? '').includes(q)
    const matchCat = !catFilter || p.category_id === catFilter
    const matchStock = !stockFilter || (stockFilter === 'low' ? Number(p.stock) <= Number(p.min_stock) : stockFilter === 'out' ? Number(p.stock) <= 0 : Number(p.stock) > 0)
    return matchSearch && matchCat && matchStock
  }), [products, search, catFilter, stockFilter])

  const openCreate = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true) }
  const openEdit = (p: Product) => {
    setEditing(p)
    setForm({
      name: p.name, category_id: p.category_id ?? '', barcode: p.barcode ?? '', unit: p.unit,
      sell_price: String(p.sell_price), cost_price: String(p.cost_price),
      stock: String(p.stock), min_stock: String(p.min_stock), description: p.description ?? '',
    })
    setDialogOpen(true)
  }

  const save = async () => {
    if (!form.name.trim() || !form.sell_price) { toast.error('Nama dan harga jual wajib diisi'); return }
    setSaving(true)
    if (editing) {
      const { error } = await supabase.from('products').update({
        name: form.name, category_id: form.category_id || null, barcode: form.barcode || null,
        unit: form.unit, sell_price: Number(form.sell_price), cost_price: Number(form.cost_price),
        min_stock: Number(form.min_stock), description: form.description || null, is_active: editing.is_active,
      }).eq('id', editing.id)
      if (error) toast.error(error.message)
      else toast.success('Produk diperbarui')
    } else {
      // SKU otomatis: SKU-<timestamp pendek>-<rand>
      const sku = `SKU-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`
      const { error } = await supabase.from('products').insert({
        sku, name: form.name, category_id: form.category_id || null, barcode: form.barcode || null,
        unit: form.unit, sell_price: Number(form.sell_price), cost_price: Number(form.cost_price),
        stock: Number(form.stock) || 0, min_stock: Number(form.min_stock) || 0,
        description: form.description || null,
      })
      if (error) toast.error(error.message)
      else toast.success('Produk ditambahkan')
    }
    setSaving(false); setDialogOpen(false); load()
  }

  const remove = async (p: Product) => {
    if (!confirm(`Hapus permanen produk "${p.name}"? Tindakan ini tidak bisa dibatalkan.`)) return
    const { error } = await supabase.from('products').delete().eq('id', p.id)
    if (error) {
      if (confirm('Produk punya riwayat transaksi/stok sehingga tidak bisa dihapus. Arsipkan saja?')) {
        await supabase.from('products').update({ is_deleted: true }).eq('id', p.id)
        toast.success('Produk diarsipkan')
      } else toast.error(error.message)
    } else toast.success('Produk dihapus')
    load()
  }

  const archive = async (p: Product) => {
    if (!confirm(`Arsipkan produk "${p.name}"?`)) return
    await supabase.from('products').update({ is_deleted: true }).eq('id', p.id)
    toast.success('Produk diarsipkan'); load()
  }

  const toggleActive = async (p: Product) => {
    await supabase.from('products').update({ is_active: !p.is_active }).eq('id', p.id)
    load()
  }

  const removeCategory = async (id: string, name: string) => {
    if (!confirm(`Hapus kategori "${name}"? Produk dalam kategori ini menjadi tanpa kategori.`)) return
    const { error } = await supabase.from('categories').delete().eq('id', id)
    if (error) toast.error(error.message); else { toast.success('Kategori dihapus'); load() }
  }

  const addCategory = async () => {
    if (!newCat.trim()) return
    const { error } = await supabase.from('categories').insert({ name: newCat.trim() })
    if (error) toast.error(error.message); else { toast.success('Kategori ditambahkan'); setNewCat(''); load() }
    setCatDialog(false)
  }

  const exportCSV = () => {
    const header = 'SKU,Nama,Kategori,Satuan,Harga Modal,Harga Jual,Stok,Stok Min\n'
    const rows = filtered.map(p => [p.sku, `"${p.name.replace(/"/g, '""')}"`, p.category?.name ?? '', p.unit,
      p.cost_price, p.sell_price, p.stock, p.min_stock].join(',')).join('\n')
    downloadFile(header + rows, 'produk.csv', 'text/csv')
  }

  const importCSV = async (file: File) => {
    const text = await file.text()
    const lines = text.split(/\r?\n/).filter(Boolean)
    if (lines.length < 2) { toast.error('File kosong'); return }
    const header = lines[0].toLowerCase()
    const sep = header.includes(';') ? ';' : ','
    const dataLines = header.includes(';') ? lines.slice(1) : lines.slice(1)
    let ok = 0, fail = 0
    for (const line of dataLines) {
      const cols = line.split(sep).map(s => s.trim().replace(/^"|"$/g, ''))
      // asumsikan urutan: sku,nama,kategori,satuan,harga_modal,harga_jual,stok,stok_min
      const [sku, name, catName, unit, cost, sell, stock, minStock] = cols
      if (!name) { fail++; continue }
      let category_id: string | null = null
      if (catName) {
        const found = categories.find(c => c.name.toLowerCase() === catName.toLowerCase())
        if (found) category_id = found.id
        else {
          const { data: nc } = await supabase.from('categories').insert({ name: catName }).select().single()
          category_id = nc?.id ?? null
        }
      }
      const { error } = await supabase.from('products').insert({
        sku: sku || `SKU-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`,
        name, category_id, unit: UNITS.includes(unit) ? unit : 'PCS',
        cost_price: Number(cost) || 0, sell_price: Number(sell) || 0,
        stock: Number(stock) || 0, min_stock: Number(minStock ?? 10) || 0,
      })
      error ? fail++ : ok++
    }
    toast.success(`Import selesai: ${ok} berhasil, ${fail} gagal`)
    load()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Produk</h1>
        {canEdit && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Import</Button>
            <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4" /> Export</Button>
            <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={e => e.target.files?.[0] && importCSV(e.target.files[0])} />
            <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> Tambah</Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input className="pl-9" placeholder="Cari nama, SKU, barcode..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select className="w-44" value={catFilter} onChange={e => setCatFilter(e.target.value)}>
          <option value="">Semua Kategori</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select className="w-40" value={stockFilter} onChange={e => setStockFilter(e.target.value)}>
          <option value="">Semua Stok</option>
          <option value="ok">Stok Aman</option>
          <option value="low">Stok Menipis</option>
          <option value="out">Habis</option>
        </Select>
        {canEdit && <Button variant="ghost" size="sm" onClick={() => setCatDialog(true)}><Tag className="h-4 w-4" /> Kategori</Button>}
      </div>

      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> :
          filtered.length ? (
            <Table>
              <THead><TR><TH>Produk</TH><TH>Kategori</TH><TH className="text-right">Harga Jual</TH><TH className="text-right">Stok</TH><TH className="text-right">Min</TH><TH>Status</TH>{canEdit && <TH className="w-24"></TH>}</TR></THead>
              <TBody>
                {filtered.map(p => (
                  <TR key={p.id} className={!p.is_active ? 'opacity-50' : ''}>
                    <TD>
                      <div className="flex items-center gap-3">
                        {p.photo_url ? <img src={p.photo_url} className="h-10 w-10 rounded-lg object-cover" /> :
                          <div className="h-10 w-10 rounded-lg bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-xs">{p.name.slice(0,2).toUpperCase()}</div>}
                        <div>
                          <div className="font-medium text-gray-900">{p.name}</div>
                          <div className="text-xs text-gray-400">{p.sku}{p.barcode ? ` · ${p.barcode}` : ''} · {p.unit}</div>
                        </div>
                      </div>
                    </TD>
                    <TD className="text-sm text-gray-600">{p.category?.name ?? '-'}</TD>
                    <TD className="text-right font-medium">{rupiah(p.sell_price)}</TD>
                    <TD className="text-right">
                      <span className={Number(p.stock) <= Number(p.min_stock) ? 'text-red-600 font-semibold' : ''}>{qty(p.stock)}</span>
                    </TD>
                    <TD className="text-right text-gray-500">{qty(p.min_stock)}</TD>
                    <TD>
                      <Badge tone={p.is_active ? 'green' : 'gray'}>{p.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
                    </TD>
                    {canEdit && (
                      <TD>
                        <div className="flex gap-1 justify-end">
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(p)}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => archive(p)} title="Arsipkan"><Archive className="h-4 w-4 text-gray-400" /></Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(p)} title="Hapus permanen"><Trash2 className="h-4 w-4 text-red-400" /></Button>
                        </div>
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Tidak ada produk" hint="Tambah produk atau ubah filter" />}
      </Card>

      {/* Form produk */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{editing ? 'Edit Produk' : 'Tambah Produk'}</DialogTitle></DialogHeader>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5"><Label>Nama Produk *</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Kategori</Label>
              <Select value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })}>
                <option value="">- Tanpa kategori -</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Satuan</Label>
              <Select value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })}>
                {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Barcode (opsional)</Label><Input value={form.barcode} onChange={e => setForm({ ...form, barcode: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Harga Modal (HPP)</Label><MoneyInput value={Number(form.cost_price) || 0} onChange={n => setForm({ ...form, cost_price: n ? String(n) : '' })} /></div>
            <div className="space-y-1.5"><Label>Harga Jual *</Label><MoneyInput value={Number(form.sell_price) || 0} onChange={n => setForm({ ...form, sell_price: n ? String(n) : '' })} /></div>
            {!editing && <div className="space-y-1.5"><Label>Stok Awal</Label><Input type="number" min="0" value={form.stock} onChange={e => setForm({ ...form, stock: e.target.value })} /></div>}
            <div className="space-y-1.5"><Label>Stok Minimum</Label><Input type="number" min="0" value={form.min_stock} onChange={e => setForm({ ...form, min_stock: e.target.value })} /></div>
            <div className="sm:col-span-2 space-y-1.5"><Label>Deskripsi</Label><Textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></div>
          </div>
          {editing && <p className="text-xs text-gray-400 mt-2">Perubahan harga modal dicatat sebagai riwayat biaya; HPP transaksi lama tidak berubah.</p>}
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Batal</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Tambah kategori */}
      <Dialog open={catDialog} onOpenChange={setCatDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Tambah Kategori</DialogTitle></DialogHeader>
          <Input placeholder="Nama kategori" value={newCat} onChange={e => setNewCat(e.target.value)} />
          <div className="mt-3 max-h-48 overflow-y-auto divide-y">
            {categories.map(c => (
              <div key={c.id} className="flex items-center justify-between py-1.5 text-sm">
                <span>{c.name}</span>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => removeCategory(c.id, c.name)}><Trash2 className="h-3.5 w-3.5 text-red-400" /></Button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" onClick={() => setCatDialog(false)}>Batal</Button>
            <Button onClick={addCategory}>Simpan</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob(['﻿' + content], { type: mime + ';charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}
