import { useStoreSettings, StoreInfo } from '@/hooks/useStoreSettings'
import { rupiah, qty, dateTimeId } from '@/lib/format'
import type { Transaction } from '@/lib/types'

interface Props {
  tx: Transaction
  cashierName?: string
  width?: '58' | '80' | 'A4'
}

export default function Receipt({ tx, cashierName, width = '80' }: Props) {
  const { settings } = useStoreSettings()
  const s = settings
  const items = tx.transaction_items ?? []
  const payments = tx.payments ?? []
  const wClass = width === '58' ? 'receipt-58' : width === '80' ? 'receipt-80' : 'w-[190mm] text-[12px]'

  const header = (
    <div className="text-center">
      {s.logo_url && <img src={s.logo_url} className="mx-auto mb-1 h-16 w-16 object-contain" alt="logo" />}
      <div className="font-bold text-base">{s.name}</div>
      {s.address && <div className="text-[11px]">{s.address}</div>}
      {s.whatsapp && <div className="text-[11px]">WA: {s.whatsapp}</div>}
      <div className="my-1 border-t border-dashed border-black" />
    </div>
  )

  const meta = (
    <div className="text-[11px] space-y-0.5">
      <div className="flex justify-between"><span>No. Transaksi</span><span className="font-mono">{tx.trx_number}</span></div>
      <div className="flex justify-between"><span>Tanggal</span><span>{dateTimeId(tx.created_at)}</span></div>
      <div className="flex justify-between"><span>Kasir</span><span>{cashierName ?? '-'}</span></div>
      <div className="flex justify-between"><span>Pelanggan</span><span>{(tx as any).customer?.name ?? 'Umum'}</span></div>
      {tx.status === 'CANCELLED' && <div className="text-center font-bold text-red-600">*** DIBATALKAN ***</div>}
      <div className="border-t border-dashed border-black my-1" />
    </div>
  )

  const lines = (
    <table className="w-full text-[11px]">
      <thead>
        <tr className="border-b border-black">
          <th className="text-left py-0.5">Item</th>
          <th className="text-right py-0.5 w-10">Qty</th>
          <th className="text-right py-0.5 w-16">Harga</th>
          <th className="text-right py-0.5 w-16">Total</th>
        </tr>
      </thead>
      <tbody>
        {items.map(i => (
          <tr key={i.id} className="border-b border-dotted border-gray-400">
            <td className="py-0.5 pr-1">{i.product_name}{i.discount > 0 ? ` (-${rupiah(i.discount)})` : ''}</td>
            <td className="text-right py-0.5">{qty(i.quantity)}</td>
            <td className="text-right py-0.5">{rupiah(i.unit_price)}</td>
            <td className="text-right py-0.5">{rupiah(i.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const totals = (
    <div className="text-[11px] space-y-0.5 mt-1">
      <div className="flex justify-between"><span>Subtotal</span><span>{rupiah(tx.subtotal)}</span></div>
      {Number(tx.discount) > 0 && <div className="flex justify-between"><span>Diskon</span><span>-{rupiah(tx.discount)}</span></div>}
      {items.some(i => Number(i.discount) > 0) && <div className="flex justify-between"><span>Diskon Item</span><span>-{rupiah(items.reduce((s, i) => s + Number(i.discount), 0))}</span></div>}
      {Number(tx.additional_fee) > 0 && <div className="flex justify-between"><span>Biaya Tambahan</span><span>+{rupiah(tx.additional_fee)}</span></div>}
      <div className="flex justify-between font-bold text-sm border-t border-black pt-1 mt-1">
        <span>TOTAL</span><span>{rupiah(tx.total)}</span>
      </div>
      <div className="border-t border-dashed border-black my-1" />
      {payments.length ? payments.map(p => (
        <div key={p.id} className="flex justify-between">
          <span>{p.method === 'TUNAI' ? 'Tunai' : p.method === 'TRANSFER' ? 'Transfer' : 'QRIS'}{p.bank_name ? ` (${p.bank_name})` : ''}{p.reference_number ? ` #${p.reference_number}` : ''}</span>
          <span>{rupiah(p.amount)}</span>
        </div>
      )) : (
        <div className="flex justify-between"><span>Pembayaran</span><span>{rupiah(tx.paid_amount)}</span></div>
      )}
      <div className="flex justify-between"><span>Uang Diterima</span><span>{rupiah(tx.paid_amount)}</span></div>
      <div className="flex justify-between"><span>Kembalian</span><span>{rupiah(tx.change_amount)}</span></div>
      {tx.notes && <div className="mt-1">Catatan: {tx.notes}</div>}
      <div className="border-t border-dashed border-black my-1" />
      <div className="text-center text-[10px]">Terima kasih atas kunjungan Anda!<br />{s.name}</div>
    </div>
  )

  if (width === 'A4') {
    return (
      <div className={`${wClass} mx-auto bg-white p-8 font-mono`}>
        {header}{meta}{lines}{totals}
      </div>
    )
  }
  return (
    <div className={`${wClass} mx-auto bg-white p-2 font-mono text-black`}>
      {header}{meta}{lines}{totals}
    </div>
  )
}

export function printReceipt(el: HTMLElement) {
  const win = window.open('', '_blank', 'width=400,height=600')
  if (!win) return
  win.document.write(`<!doctype html><html><head><title>Struk</title>
    <style>body{font-family:monospace;margin:0;padding:8px} @page{size:auto;margin:0}</style>
    </head><body>${el.innerHTML}</body></html>`)
  win.document.close()
  win.focus()
  setTimeout(() => { win.print(); win.close() }, 300)
}

export async function receiptToPdf(el: HTMLElement, filename: string) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  // render sederhana: tulis teks per baris
  const text = el.innerText
  const lines = text.split('\n').map(l => l.trimEnd())
  let y = 15
  const pageH = 280
  for (const line of lines) {
    if (y > pageH) { doc.addPage(); y = 15 }
    doc.text(line, 15, y)
    y += 5
  }
  doc.save(filename)
}

export function shareWhatsApp(tx: Transaction, settings: StoreInfo) {
  const items = tx.transaction_items ?? []
  let msg = `*${settings.name}*\nNota Pembelian\n${tx.trx_number}\n${dateTimeId(tx.created_at)}\n\n`
  items.forEach(i => { msg += `${i.product_name} x${qty(i.quantity)} = ${rupiah(i.total)}\n` })
  msg += `\nTotal: ${rupiah(tx.total)}\nTerima kasih!`
  const phone = (tx as any).customer?.whatsapp
  const url = `https://wa.me/${phone ? phone.replace(/\D/g, '') : ''}?text=${encodeURIComponent(msg)}`
  window.open(url, '_blank')
}
