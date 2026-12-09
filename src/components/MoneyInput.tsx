import { useEffect, useState } from 'react'
import { Input } from '@/components/ui'
import { cn } from '@/lib/utils'

interface Props extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number
  onChange: (n: number) => void
}

const formatID = (n: number) => (n ? n.toLocaleString('id-ID', { maximumFractionDigits: 0 }) : '')

/** Input nominal Rupiah — tampil "1.000.000" real-time, simpan angka murni. */
export function MoneyInput({ value, onChange, className, placeholder = '0', ...props }: Props) {
  const [text, setText] = useState(formatID(value))

  useEffect(() => { setText(formatID(value)) }, [value])

  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400 pointer-events-none">Rp</span>
      <Input
        inputMode="numeric"
        className={cn('pl-9', className)}
        placeholder={placeholder}
        value={text}
        onChange={e => {
          const digits = e.target.value.replace(/\D/g, '')
          const n = digits ? Number(digits) : 0
          onChange(n)
          setText(formatID(n))
        }}
        {...props}
      />
    </div>
  )
}
