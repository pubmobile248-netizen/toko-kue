export type Role = 'OWNER' | 'ADMIN' | 'KASIR'

export interface Profile {
  id: string
  full_name: string
  phone: string | null
  role: Role
  is_active: boolean
}

export interface Category { id: string; name: string; description?: string; is_active: boolean }
export interface Customer { id: string; name: string; whatsapp?: string; address?: string; notes?: string; is_active?: boolean }
export interface Supplier { id: string; name: string; address?: string; phone?: string; contact_person?: string; notes?: string }

export interface Product {
  id: string; sku: string; barcode?: string; name: string
  category_id?: string | null; photo_url?: string; description?: string
  unit: 'TOPLES' | 'KOTAK' | 'PCS' | 'PACK' | 'KG'
  cost_price: number; sell_price: number; stock: number; min_stock: number
  reserved_stock: number; is_active: boolean
  category?: Category | null
}

export interface Transaction {
  id: string; trx_number: string; customer_id?: string | null
  cashier_id?: string | null; status: 'COMPLETED' | 'CANCELLED'
  subtotal: number; discount: number; additional_fee: number; total: number
  paid_amount: number; change_amount: number; notes?: string
  cancel_reason?: string; cancelled_at?: string; created_at: string
  cashier?: { full_name: string } | null
  customer?: { name: string; whatsapp?: string } | null
  transaction_items?: TransactionItem[]
  payments?: Payment[]
}

export interface TransactionItem {
  id: string; transaction_id: string; product_id?: string | null
  product_name: string; unit_price: number; cost_price: number
  quantity: number; discount: number; notes?: string
  subtotal: number; total: number
}

export interface Payment {
  id: string; transaction_id?: string | null; order_id?: string | null
  customer_id?: string | null; method: 'TUNAI' | 'TRANSFER' | 'QRIS'
  amount: number; reference_number?: string; bank_name?: string
  proof_url?: string; status: 'PENDING' | 'VERIFIED' | 'REJECTED'
  paid_at: string; notes?: string
}

export interface Order {
  id: string; order_number: string; customer_id?: string | null
  customer_name: string; customer_whatsapp?: string
  status: 'MENUNGGU_KONFIRMASI'|'MENUNGGU_DP'|'DP_DITERIMA'|'DIPROSES'|'SIAP_DIAMBIL'|'SELESAI'|'DIBATALKAN'
  pickup_date?: string; subtotal: number; discount: number; total: number
  paid_amount: number; remaining_amount: number; notes?: string; created_at: string
  order_items?: OrderItem[]
  payments?: Payment[]
}

export interface OrderItem {
  id: string; order_id: string; product_id?: string | null
  product_name: string; unit_price: number; quantity: number
  discount: number; subtotal: number; total: number; notes?: string
}

export interface Purchase {
  id: string; purchase_number: string; supplier_id?: string | null
  status: 'DRAFT'|'DIPESAN'|'DITERIMA'|'DIBATALKAN'
  purchase_date: string; subtotal: number; discount: number; total: number
  paid_amount: number; payment_method?: string; notes?: string
  purchase_items?: PurchaseItem[]
  supplier?: { name: string } | null
}

export interface PurchaseItem {
  id: string; purchase_id: string; product_id: string; product_name: string
  quantity: number; unit_cost: number; subtotal: number
}

export interface Expense {
  id: string; expense_number: string; category_id?: string | null
  description: string; amount: number; expense_date: string
  payment_method?: string; proof_url?: string; created_at: string
  category?: { name: string; type: string } | null
}

export interface ExpenseCategory { id: string; name: string; type: string }

export interface StockMovement {
  id: string; product_id: string; type: string; quantity: number
  stock_before: number; stock_after: number; reason?: string
  reference_type?: string; created_at: string
  product?: { name: string; sku: string } | null
  creator?: { full_name: string } | null
}

export interface StoreSetting { key: string; value: Record<string, unknown> }

export interface AuditLog {
  id: string; user_id?: string; action: string; entity_type?: string
  entity_id?: string; details?: Record<string, unknown>; created_at: string
  profile?: { full_name: string } | null
}
