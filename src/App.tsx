import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/hooks/useAuth'
import AppLayout from '@/components/layout/AppLayout'
import Login from '@/pages/Login'
import Dashboard from '@/pages/Dashboard'
import Cashier from '@/pages/Cashier'
import Transactions from '@/pages/Transactions'
import Orders from '@/pages/Orders'
import Products from '@/pages/Products'
import Customers from '@/pages/Customers'
import Suppliers from '@/pages/Suppliers'
import Stock from '@/pages/Stock'
import Purchases from '@/pages/Purchases'
import Expenses from '@/pages/Expenses'
import Reports from '@/pages/Reports'
import Settings from '@/pages/Settings'
import AuditLog from '@/pages/AuditLog'
import { Spinner } from '@/components/ui'
import type { Role } from '@/lib/types'

function Protected({ children, roles }: { children: React.ReactNode; roles?: Role[] }) {
  const { session, profile, loading } = useAuth()
  if (loading) return <div className="min-h-screen flex items-center justify-center"><Spinner className="h-8 w-8" /></div>
  if (!session) return <Navigate to="/login" replace />
  if (roles && profile && !roles.includes(profile.role)) return <Navigate to="/" replace />
  return <>{children}</>
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected><AppLayout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="kasir" element={<Cashier />} />
        <Route path="transaksi" element={<Transactions />} />
        <Route path="pre-order" element={<Orders />} />
        <Route path="produk" element={<Products />} />
        <Route path="pelanggan" element={<Customers />} />
        <Route path="supplier" element={<Suppliers />} />
        <Route path="stok" element={<Stock />} />
        <Route path="pembelian" element={<Protected roles={['OWNER', 'ADMIN']}><Purchases /></Protected>} />
        <Route path="pengeluaran" element={<Expenses />} />
        <Route path="laporan" element={<Protected roles={['OWNER', 'ADMIN']}><Reports /></Protected>} />
        <Route path="pengaturan" element={<Settings />} />
        <Route path="audit" element={<Protected roles={['OWNER']}><AuditLog /></Protected>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}
