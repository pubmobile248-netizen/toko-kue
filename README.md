# Sistem Manajemen Toko Kue Lebaran

Aplikasi internal (owner/admin/kasir) untuk operasional toko kue: kasir/POS, stok, pre-order, pembelian, pengeluaran, dan laporan keuangan.

## Stack
React + TypeScript + Vite · Tailwind CSS · Supabase (Auth, Postgres, Storage, RLS) · Recharts · jsPDF · PWA

## Setup

1. **Supabase project** — buat project di https://supabase.com (region Singapore).
2. **Jalankan migration** — buka Supabase Dashboard → SQL Editor → paste seluruh isi `supabase/migrations/0001_init.sql` → Run.
3. **Isi `.env`** (jangan commit):
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
   (Anon key ada di Project Settings → API.)
4. **Buat user OWNER pertama** — Authentication → Users → Add user (centang auto-confirm). Lalu di Table Editor → `profiles`, ubah `role` user tsb menjadi `OWNER`.
5. **Jalankan dev**: `npm install && npm run dev`
6. **Build produksi**: `npm run build` → `npm run preview` atau deploy `dist/` ke Vercel/Netlify.

## Arsitektur penting

- **Semua mutasi data finansial lewat RPC `security definer`** (`create_sale`, `cancel_transaction`, `process_return`, `receive_purchase`, `create_order`, `add_order_payment`, `cancel_order`, `adjust_stock`, `verify_payment`) — perhitungan harga & stok divalidasi ulang di server, semuanya atomik dalam satu transaksi Postgres.
- **RLS aktif di semua tabel**; role dibaca dari `profiles.role` via fungsi `user_role()`/`is_manager()`.
- **HPP historis**: `transaction_items.cost_price` adalah snapshot saat transaksi; `product_cost_history` mencatat tiap perubahan harga modal.
- **Reservasi stok pre-order**: `products.reserved_stock`; order batal melepas reservasi via `cancel_order`.
- **Nomor dokumen** digenerate di server: `TRX-YYYYMMDD-000001`, `ORD-`, `PO-`, `RET-`, `EXP-`.
- **Audit log** untuk pembatalan transaksi/order, retur, dan penerimaan PO.
- **PWA**: `public/manifest.webmanifest` + `public/sw.js` (online-first; transaksi tidak di-cache).

## Catatan

- Pembayaran Transfer/QRIS **tidak otomatis terverifikasi** — admin memverifikasi di halaman Transaksi.
- Tidak ada integrasi payment gateway otomatis; QRIS hanya menampilkan gambar yang diunggah di Pengaturan.
