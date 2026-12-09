import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, ShoppingCart, Package, Users, Truck, Warehouse,
  ClipboardList, ShoppingBag, ReceiptText, BarChart3, Settings, LogOut, Store, ClipboardCheck, Menu, X
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useStoreSettings } from '@/hooks/useStoreSettings'
import { cn } from '@/lib/utils'
import type { Role } from '@/lib/types'

interface MenuItem { to: string; label: string; icon: React.ElementType; roles: Role[] }

const ALL: Role[] = ['OWNER', 'ADMIN', 'KASIR']
const MANAGER: Role[] = ['OWNER', 'ADMIN']
const OWNER_ONLY: Role[] = ['OWNER']

const MENU: MenuItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ALL },
  { to: '/kasir', label: 'Kasir', icon: ShoppingCart, roles: ALL },
  { to: '/transaksi', label: 'Transaksi', icon: ReceiptText, roles: ALL },
  { to: '/pre-order', label: 'Pre-Order', icon: ClipboardList, roles: ALL },
  { to: '/produk', label: 'Produk', icon: Package, roles: ALL },
  { to: '/pelanggan', label: 'Pelanggan', icon: Users, roles: ALL },
  { to: '/supplier', label: 'Supplier', icon: Truck, roles: ALL },
  { to: '/stok', label: 'Stok', icon: Warehouse, roles: ALL },
  { to: '/pembelian', label: 'Pembelian', icon: ShoppingBag, roles: MANAGER },
  { to: '/pengeluaran', label: 'Pengeluaran', icon: ClipboardCheck, roles: ALL },
  { to: '/laporan', label: 'Laporan', icon: BarChart3, roles: MANAGER },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings, roles: ALL },
  { to: '/audit', label: 'Audit Log', icon: ClipboardCheck, roles: OWNER_ONLY },
]

const MOBILE_MENU = MENU.filter(m => ['/', '/kasir', '/transaksi', '/pre-order', '/produk', '/stok'].includes(m.to))

export default function AppLayout() {
  const { profile, role, signOut } = useAuth()
  const { settings } = useStoreSettings()
  const storeName = settings.name || 'Toko Kue'
  const navigate = useNavigate()
  const [moreOpen, setMoreOpen] = useState(false)
  const visible = MENU.filter(m => role && m.roles.includes(role))

  const handleLogout = async () => { await signOut(); navigate('/login') }

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex w-64 flex-col fixed inset-y-0 bg-primary-800 text-white z-30">
        <div className="flex items-center gap-2 px-5 h-16 border-b border-primary-700">
          <Store className="h-6 w-6 text-gold-400" />
          <span className="font-bold text-lg truncate">{storeName}</span>
        </div>
        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
          {visible.map(m => (
            <NavLink key={m.to} to={m.to} end={m.to === '/'}
              className={({ isActive }) => cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                isActive ? 'bg-primary-600 text-white' : 'text-primary-100 hover:bg-primary-700 hover:text-white'
              )}>
              <m.icon className="h-5 w-5 shrink-0" />
              {m.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 border-t border-primary-700">
          <div className="text-sm font-medium truncate">{profile?.full_name || 'Pengguna'}</div>
          <div className="text-xs text-primary-200 mb-2">{role}</div>
          <button onClick={handleLogout}
            className="flex items-center gap-2 text-sm text-primary-100 hover:text-white w-full">
            <LogOut className="h-4 w-4" /> Keluar
          </button>
        </div>
      </aside>

      {/* Konten */}
      <div className="flex-1 lg:ml-64 flex flex-col min-h-screen">
        {/* Header mobile */}
        <header className="lg:hidden sticky top-0 z-20 bg-primary-700 text-white px-4 h-14 flex items-center justify-between shadow">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-gold-400" />
            <span className="font-bold truncate max-w-[140px]">{storeName}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs">{profile?.full_name}</span>
            <button onClick={handleLogout} aria-label="Keluar"><LogOut className="h-5 w-5" /></button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>

        {/* Bottom nav mobile */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-gray-200 flex justify-around pb-[env(safe-area-inset-bottom)]">
          {MOBILE_MENU.filter(m => role && m.roles.includes(role)).map(m => (
            <NavLink key={m.to} to={m.to} end={m.to === '/'}
              className={({ isActive }) => cn(
                'flex flex-col items-center gap-0.5 py-2 px-2 text-[10px] font-medium flex-1',
                isActive ? 'text-primary-600' : 'text-gray-500'
              )}>
              <m.icon className="h-5 w-5" />
              {m.label}
            </NavLink>
          ))}
          <button onClick={() => setMoreOpen(true)}
            className="flex flex-col items-center gap-0.5 py-2 px-2 text-[10px] font-medium flex-1 text-gray-500">
            <Menu className="h-5 w-5" />
            Menu
          </button>
        </nav>

        {/* Sheet menu tambahan HP */}
        {moreOpen && (
          <div className="lg:hidden fixed inset-0 z-50 bg-black/50" onClick={() => setMoreOpen(false)}>
            <div className="absolute bottom-0 inset-x-0 bg-white rounded-t-2xl p-4 pb-8 max-h-[70vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-gray-900">Menu Lainnya</h3>
                <button onClick={() => setMoreOpen(false)} className="p-1"><X className="h-5 w-5 text-gray-500" /></button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {visible.filter(m => !MOBILE_MENU.some(c => c.to === m.to)).map(m => (
                  <NavLink key={m.to} to={m.to}
                    onClick={() => setMoreOpen(false)}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-gray-200 p-3 text-xs font-medium text-gray-700 active:bg-primary-50">
                    <m.icon className="h-6 w-6 text-primary-600" />
                    {m.label}
                  </NavLink>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
