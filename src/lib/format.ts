const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const fmt2 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function rupiah(n: number | null | undefined): string {
  return 'Rp ' + fmt.format(Math.round(Number(n ?? 0)))
}

export function rupiah2(n: number | null | undefined): string {
  return 'Rp ' + fmt2.format(Number(n ?? 0))
}

export function numberId(n: number | null | undefined): string {
  return fmt.format(Math.round(Number(n ?? 0)))
}

export function qty(n: number | null | undefined): string {
  const v = Number(n ?? 0)
  return Number.isInteger(v) ? fmt.format(v) : v.toLocaleString('id-ID', { maximumFractionDigits: 2 })
}

export function dateId(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}-${mm}-${d.getFullYear()}`
}

export function dateTimeId(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  const p = (x: number) => String(x).padStart(2, '0')
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
