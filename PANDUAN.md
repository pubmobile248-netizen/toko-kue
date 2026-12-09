# Panduan Lengkap Menjalankan Aplikasi Toko Kue

Aplikasi ini adalah **web app** — tidak perlu instalasi khusus. Cukup buka lewat browser di HP/laptop, atau install seperti aplikasi biasa (PWA).

---

## BAGIAN 1 — PERSIAPAN AWAL (hanya sekali)

Bagian ini sudah Anda lakukan. Disimpan di sini untuk referensi / jika install ulang.

### 1.1 Project Supabase
- Buka https://supabase.com → **New project** → region **Singapore**.
- Catat **Project URL** dan **anon public key** (Project Settings → API).

### 1.2 Database
- Buka **SQL Editor** → paste seluruh isi file `supabase/migrations/0001_init.sql` → **Run**.
- Jalankan juga blok GRANT di akhir file yang sama jika belum:

```sql
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to authenticated, anon;
grant execute on all functions in schema public to authenticated;
```

### 1.3 File `.env`
Di folder project, file `.env`:

```
VITE_SUPABASE_URL=https://namaproject.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
```

> ⚠️ Jangan pernah menaruh **service_role key** di file ini atau di kode frontend.

### 1.4 User pertama (OWNER)
1. Supabase Dashboard → **Authentication → Users → Add user → Create new user**
2. Isi email + password → centang **Auto Confirm User** → Create.
3. **Table Editor → `profiles`** → ubah `role` menjadi `OWNER`.
   (Atau SQL: `update profiles set role='OWNER';`)

---

## BAGIAN 2 — MENJALANKAN DI LAPTOP / PC (Development)

Prasyarat: **Node.js** terinstall (download di https://nodejs.org, versi LTS).

```bash
cd "D:\toko kue"
npm install        # hanya pertama kali
npm run dev
```

Buka browser → **http://localhost:5173** → login dengan email/password OWNER.

> `npm run dev` harus tetap berjalan selama aplikasi dipakai. Cocok untuk development, **bukan** untuk produksi.

---

## BAGIAN 3 — MENJALANKAN DI HP

### Opsi A — Mode development (HP & laptop satu WiFi)

1. Di laptop, jalankan:
   ```bash
   npm run dev -- --host
   ```
2. Cari IP laptop: buka Command Prompt → `ipconfig` → lihat **IPv4 Address** (contoh `192.168.1.5`).
3. Di HP (wifi yang sama), buka browser → `http://192.168.1.5:5173`
4. Login seperti biasa.

> Laptop harus tetap menyala & `npm run dev` tetap jalan.

### Opsi B — Mode produksi (HP & laptop, tanpa laptop menyala)

Ikuti **Bagian 4 (Deploy Hosting)** → dapat URL `https://...` → buka di HP kapan saja.

### Install sebagai aplikasi di HP (PWA)

Setelah buka URL aplikasi di HP:

- **Android / Chrome**: menu **⋮** → **"Add to Home screen"** atau **"Install app"** → Install.
- **iPhone / Safari**: tombol **Share (⊞)** → **"Add to Home Screen"**.

Ikon aplikasi akan muncul di layar utama dan terbuka **fullscreen** seperti aplikasi native. Bisa dipakai offline untuk melihat halaman yang sudah dibuka (transaksi tetap butuh internet).

---

## BAGIAN 4 — DEPLOY KE HOSTING (GRATIS, REKOMENDASI)

Dua pilihan paling mudah: **Vercel** atau **Netlify**. Keduanya gratis untuk pemakaian toko.

### 4.1 Deploy ke Vercel

1. Push project ke GitHub (kalau belum):
   ```bash
   git init
   git add .
   git commit -m "Aplikasi toko kue"
   # buat repo di github.com lalu:
   git remote add origin https://github.com/USERNAME/toko-kue.git
   git push -u origin main
   ```
   > Alternatif tanpa GitHub: di Vercel pilih **"Deploy"** → drag folder project.

2. Buka https://vercel.com → login GitHub → **Add New → Project** → pilih repo `toko-kue`.

3. Atur pengaturan build (biasanya otomatis terdeteksi Vite):
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`

4. **Environment Variables** → tambahkan:
   ```
   VITE_SUPABASE_URL = https://namaproject.supabase.co
   VITE_SUPABASE_ANON_KEY = eyJhbGciOi...
   ```

5. Klik **Deploy** → tunggu ±1 menit → dapat URL `https://tokokuemasuk.vercel.app`.

6. Buka URL itu di HP/laptop → login → **Add to Home Screen** untuk install PWA.

### 4.2 Deploy ke Netlify

1. Build lokal dulu: `npm run build`
2. Buka https://app.netlify.com → **Add new site → Deploy manually** → drag folder **`dist`**.
3. Atau hubungkan GitHub seperti Vercel dengan pengaturan:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Environment variables: sama seperti di atas.

### 4.3 Catatan deploy

- Setiap kali ada perubahan kode: `git push` → hosting otomatis rebuild (jika pakai Git integration).
- **Env var hosting harus diisi manual** — nilai `.env` lokal tidak ikut ter-upload.
- Service worker PWA akan aktif setelah kunjungan pertama.

---

## BAGIAN 5 — BACKUP & PEMULIHAN DATA

Data tersimpan di PostgreSQL Supabase (aman di cloud). Tambahan:

- **Backup otomatis**: Supabase free tier menyimpan backup harian; Pro punya PITR.
- **Export manual berkala** (disarankan mingguan):
  - Dashboard → **Table Editor** → pilih tabel → **Export** → CSV.
  - Atau jalankan `pg_dump` dengan connection string dari Project Settings → Database.
- File bukti pembayaran & foto produk ada di **Storage** — backup juga bucket `payment-proofs` dan `product-photos` bila diperlukan.

---

## BAGIAN 6 — PEMAKAIAN SEHARI-HARI (RINGKAS)

| Kegiatan | Menu | Keterangan |
|---|---|---|
| Transaksi jual | **Kasir** | Tap produk → atur qty/diskon → Bayar (bisa campuran Tunai+Transfer+QRIS) → struk otomatis |
| Pre-order Lebaran | **Pre-Order** | Buat pesanan → stok otomatis direservasi → catat DP/pelunasan |
| Stok masuk manual | **Stok → Mutasi Stok** | Stok masuk/keluar/penyesuaian selalu tercatat |
| Belanja bahan | **Pembelian** | Buat PO → supplier kirim → klik **Terima** → stok & HPP otomatis update |
| Pengeluaran | **Pengeluaran** | Gaji, listrik, transportasi, dll → masuk laporan laba rugi |
| Cek uang | **Dashboard / Laporan** | Omzet, laba kotor, laba bersih, per metode bayar |
| Struk | Setelah transaksi / **Transaksi → Detail** | Cetak 58/80mm/A4, PDF, kirim WhatsApp |
| Ubah harga modal | **Produk → Edit** | Riwayat biaya tercatat; HPP transaksi lama tidak berubah |

### Role pengguna
- **OWNER**: semua menu + audit log + atur role user.
- **ADMIN**: produk, stok, pembelian, pengeluaran, laporan, verifikasi pembayaran.
- **KASIR**: kasir, transaksi, pre-order, pelanggan, cetak struk.

---

## TROUBLESHOOTING

| Masalah | Solusi |
|---|---|
| Login gagal | Pastikan user dibuat di Authentication dan email/password benar |
| Menu kosong / hanya Dashboard | Role belum terbaca → cek tabel `profiles`, pastikan `role` terisi; logout-login ulang |
| Error "permission denied" | Jalankan ulang blok GRANT di SQL Editor |
| Transaksi gagal "stok tidak cukup" | Stok di produk kurang / sudah direservasi pre-order |
| Struk tidak mau cetak | Pastikan popup tidak diblokir browser; izinkan popup untuk situs |
| HP tidak bisa buka `localhost` | Pakai `--host` + IP laptop (Opsi A), atau deploy hosting (Opsi B) |
| Perubahan tidak muncul | Hard refresh: Ctrl+Shift+R (PC) / clear cache browser (HP) |
