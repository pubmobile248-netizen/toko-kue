import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Card, Spinner, EmptyState, Table, THead, TBody, TR, TH, TD, Badge } from '@/components/ui'
import { dateTimeId } from '@/lib/format'
import type { AuditLog } from '@/lib/types'
import { useAuth } from '@/hooks/useAuth'

export default function AuditLog() {
  const { role } = useAuth()
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (role !== 'OWNER') { setLoading(false); return }
    supabase.from('audit_logs')
      .select('*, profile:profiles!audit_logs_user_id_fkey(full_name)')
      .order('created_at', { ascending: false }).limit(300)
      .then(({ data }) => { setLogs((data ?? []) as AuditLog[]); setLoading(false) })
  }, [role])

  if (role !== 'OWNER') {
    return <Card className="p-8 text-center text-gray-500">Halaman ini hanya untuk OWNER.</Card>
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Audit Log</h1>
      <Card>
        {loading ? <div className="p-8 flex justify-center"><Spinner /></div> :
          logs.length ? (
            <Table>
              <THead><TR><TH>Waktu</TH><TH>Pengguna</TH><TH>Aksi</TH><TH>Entitas</TH><TH>Detail</TH></TR></THead>
              <TBody>
                {logs.map(l => (
                  <TR key={l.id}>
                    <TD className="text-xs whitespace-nowrap">{dateTimeId(l.created_at)}</TD>
                    <TD className="text-sm">{(l as any).profile?.full_name ?? l.user_id?.slice(0, 8)}</TD>
                    <TD><Badge tone="blue">{l.action}</Badge></TD>
                    <TD className="text-xs text-gray-500">{l.entity_type} {l.entity_id?.slice(0, 8)}</TD>
                    <TD className="text-xs text-gray-500 max-w-[240px] truncate">{l.details ? JSON.stringify(l.details) : '-'}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Belum ada log" />}
      </Card>
    </div>
  )
}
