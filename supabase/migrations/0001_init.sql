-- ============================================================
-- SISTEM MANAJEN TOKO KUE LEBARAN — Initial Schema
-- Jalankan di Supabase SQL Editor atau via supabase db push
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- ENUMS ----------
create type user_role as enum ('OWNER', 'ADMIN', 'KASIR');
create type unit_type as enum ('TOPLES', 'KOTAK', 'PCS', 'PACK', 'KG');
create type transaction_status as enum ('COMPLETED', 'CANCELLED');
create type payment_status as enum ('PENDING', 'VERIFIED', 'REJECTED');
create type payment_method as enum ('TUNAI', 'TRANSFER', 'QRIS');
create type order_status as enum ('MENUNGGU_KONFIRMASI','MENUNGGU_DP','DP_DITERIMA','DIPROSES','SIAP_DIAMBIL','SELESAI','DIBATALKAN');
create type purchase_status as enum ('DRAFT','DIPESAN','DITERIMA','DIBATALKAN');
create type stock_movement_type as enum ('IN','OUT','ADJUST','OPNAME','SALE','RETURN','RESERVE','RELEASE');
create type expense_category_type as enum ('BAHAN_BAKU','KEMASAN','TRANSPORTASI','GAJI','LISTRIK','SEWA','LAINNYA');

-- ---------- PROFILES & ROLES ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  role user_role not null default 'KASIR',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  phone text,
  contact_person text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  whatsapp text,
  address text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  barcode text,
  name text not null,
  category_id uuid references categories(id) on delete set null,
  photo_url text,
  description text,
  unit unit_type not null default 'PCS',
  cost_price numeric(15,2) not null default 0 check (cost_price >= 0),
  sell_price numeric(15,2) not null default 0 check (sell_price >= 0),
  stock numeric(12,2) not null default 0 check (stock >= 0),
  min_stock numeric(12,2) not null default 0 check (min_stock >= 0),
  reserved_stock numeric(12,2) not null default 0 check (reserved_stock >= 0),
  is_active boolean not null default true,
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint enough_reserved check (reserved_stock <= stock + 0.0001)
);
create index idx_products_category on products(category_id);
create index idx_products_active on products(is_active) where is_deleted = false;
create index idx_products_low_stock on products(min_stock) where is_active;

create table product_cost_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  cost_price numeric(15,2) not null check (cost_price >= 0),
  effective_from timestamptz not null default now(),
  changed_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_cost_history_product on product_cost_history(product_id, effective_from desc);

-- ---------- STOCK MOVEMENTS ----------
create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id),
  type stock_movement_type not null,
  quantity numeric(12,2) not null, -- positif = masuk, negatif = keluar
  stock_before numeric(12,2) not null,
  stock_after numeric(12,2) not null,
  reason text,
  reference_type text, -- 'purchase','transaction','order','manual','return'
  reference_id uuid,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index idx_stock_movements_product on stock_movements(product_id, created_at desc);
create index idx_stock_movements_ref on stock_movements(reference_type, reference_id);

-- ---------- TRANSACTIONS (penjualan) ----------
create table transactions (
  id uuid primary key default gen_random_uuid(),
  trx_number text not null unique,
  customer_id uuid references customers(id),
  cashier_id uuid references profiles(id),
  status transaction_status not null default 'COMPLETED',
  subtotal numeric(15,2) not null default 0 check (subtotal >= 0),
  discount numeric(15,2) not null default 0 check (discount >= 0),
  additional_fee numeric(15,2) not null default 0 check (additional_fee >= 0),
  total numeric(15,2) not null default 0 check (total >= 0),
  paid_amount numeric(15,2) not null default 0 check (paid_amount >= 0),
  change_amount numeric(15,2) not null default 0 check (change_amount >= 0),
  notes text,
  cancel_reason text,
  cancelled_by uuid references profiles(id),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_total check (total >= 0)
);
create index idx_transactions_created on transactions(created_at desc);
create index idx_transactions_status on transactions(status);
create index idx_transactions_customer on transactions(customer_id);

create table transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  product_id uuid references products(id),
  product_name text not null,
  unit_price numeric(15,2) not null check (unit_price >= 0),
  cost_price numeric(15,2) not null default 0 check (cost_price >= 0), -- snapshot HPP
  quantity numeric(12,2) not null check (quantity > 0),
  discount numeric(15,2) not null default 0 check (discount >= 0),
  notes text,
  subtotal numeric(15,2) not null check (subtotal >= 0),
  total numeric(15,2) not null check (total >= 0),
  created_at timestamptz not null default now()
);
create index idx_tx_items_tx on transaction_items(transaction_id);
create index idx_tx_items_product on transaction_items(product_id);

-- ---------- PAYMENTS ----------
create table payments (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references transactions(id) on delete cascade,
  order_id uuid, -- diisi nanti setelah tabel orders dibuat; gunakan without FK dulu
  customer_id uuid references customers(id),
  method payment_method not null,
  amount numeric(15,2) not null check (amount > 0),
  reference_number text,
  bank_name text,
  proof_url text,
  status payment_status not null default 'PENDING',
  verified_by uuid references profiles(id),
  verified_at timestamptz,
  paid_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now()
);
create index idx_payments_tx on payments(transaction_id);
create index idx_payments_status on payments(status);

-- ---------- ORDERS (pre-order Lebaran) ----------
create table orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid references customers(id),
  customer_name text not null,
  customer_whatsapp text,
  status order_status not null default 'MENUNGGU_KONFIRMASI',
  pickup_date date,
  subtotal numeric(15,2) not null default 0 check (subtotal >= 0),
  discount numeric(15,2) not null default 0 check (discount >= 0),
  total numeric(15,2) not null default 0 check (total >= 0),
  paid_amount numeric(15,2) not null default 0 check (paid_amount >= 0),
  remaining_amount numeric(15,2) not null default 0 check (remaining_amount >= 0),
  notes text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_orders_status on orders(status);
create index idx_orders_created on orders(created_at desc);

alter table payments
  add constraint payments_order_fk foreign key (order_id) references orders(id) on delete set null;
create index idx_payments_order on payments(order_id);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id),
  product_name text not null,
  unit_price numeric(15,2) not null check (unit_price >= 0),
  quantity numeric(12,2) not null check (quantity > 0),
  discount numeric(15,2) not null default 0 check (discount >= 0),
  subtotal numeric(15,2) not null check (subtotal >= 0),
  total numeric(15,2) not null check (total >= 0),
  notes text,
  created_at timestamptz not null default now()
);
create index idx_order_items_order on order_items(order_id);

-- ---------- PURCHASES ----------
create table purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_number text not null unique,
  supplier_id uuid references suppliers(id),
  status purchase_status not null default 'DRAFT',
  purchase_date date not null default current_date,
  subtotal numeric(15,2) not null default 0 check (subtotal >= 0),
  discount numeric(15,2) not null default 0 check (discount >= 0),
  total numeric(15,2) not null default 0 check (total >= 0),
  paid_amount numeric(15,2) not null default 0 check (paid_amount >= 0),
  payment_method payment_method,
  notes text,
  received_by uuid references profiles(id),
  received_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_purchases_date on purchases(purchase_date desc);

create table purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references purchases(id) on delete cascade,
  product_id uuid not null references products(id),
  product_name text not null,
  quantity numeric(12,2) not null check (quantity > 0),
  unit_cost numeric(15,2) not null check (unit_cost >= 0),
  subtotal numeric(15,2) not null check (subtotal >= 0),
  created_at timestamptz not null default now()
);
create index idx_purchase_items_purchase on purchase_items(purchase_id);

-- ---------- EXPENSES ----------
create table expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  type expense_category_type not null default 'LAINNYA',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  expense_number text not null unique,
  category_id uuid references expense_categories(id),
  description text not null,
  amount numeric(15,2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method payment_method,
  proof_url text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_expenses_date on expenses(expense_date desc);

-- ---------- RETURNS ----------
create table returns (
  id uuid primary key default gen_random_uuid(),
  return_number text not null unique,
  transaction_id uuid not null references transactions(id),
  reason text,
  total numeric(15,2) not null default 0 check (total >= 0),
  status transaction_status not null default 'COMPLETED',
  processed_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references returns(id) on delete cascade,
  transaction_item_id uuid references transaction_items(id),
  product_id uuid references products(id),
  product_name text not null,
  quantity numeric(12,2) not null check (quantity > 0),
  unit_price numeric(15,2) not null check (unit_price >= 0),
  condition text not null default 'BAIK', -- 'BAIK' | 'RUSAK' -> stok masuk hanya jika BAIK
  subtotal numeric(15,2) not null check (subtotal >= 0),
  created_at timestamptz not null default now()
);
create index idx_return_items_return on return_items(return_id);

-- ---------- STORE SETTINGS ----------
create table store_settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

-- ---------- AUDIT LOG ----------
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id),
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);
create index idx_audit_logs_created on audit_logs(created_at desc);
create index idx_audit_logs_user on audit_logs(user_id);

-- ---------- TRIGGERS ----------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_profiles_updated before update on profiles for each row execute function set_updated_at();
create trigger trg_products_updated before update on products for each row execute function set_updated_at();
create trigger trg_suppliers_updated before update on suppliers for each row execute function set_updated_at();
create trigger trg_customers_updated before update on customers for each row execute function set_updated_at();
create trigger trg_transactions_updated before update on transactions for each row execute function set_updated_at();
create trigger trg_orders_updated before update on orders for each row execute function set_updated_at();
create trigger trg_purchases_updated before update on purchases for each row execute function set_updated_at();
create trigger trg_expenses_updated before update on expenses for each row execute function set_updated_at();
create trigger trg_store_settings_updated before update on store_settings for each row execute function set_updated_at();

-- Auto-create profile on signup
create or replace function handle_new_user() returns trigger as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), 'KASIR');
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Catat perubahan harga modal ke cost history
create or replace function log_cost_history() returns trigger as $$
begin
  if new.cost_price is distinct from old.cost_price then
    insert into product_cost_history (product_id, cost_price, changed_by)
    values (new.id, new.cost_price, auth.uid());
  end if;
  return new;
end;
$$ language plpgsql security definer;

create trigger trg_product_cost_history
  after update of cost_price on products
  for each row execute function log_cost_history();

-- Seed kategori awal & kategori pengeluaran
insert into categories (name) values
  ('Nastar'),('Kastengel'),('Putri Salju'),('Lidah Kucing'),('Sagu Keju'),
  ('Semprit'),('Kue Kacang'),('Cookies'),('Hampers'),('Lain-lain');

insert into expense_categories (name, type) values
  ('Bahan Baku','BAHAN_BAKU'),('Kemasan','KEMASAN'),('Transportasi','TRANSPORTASI'),
  ('Gaji','GAJI'),('Listrik','LISTRIK'),('Sewa','SEWA'),('Lainnya','LAINNYA');

-- Pelanggan umum default
insert into customers (name, notes) values ('Pelanggan Umum', 'Transaksi tanpa data pelanggan');

-- ---------- HELPER FUNCTIONS ----------
create or replace function user_role() returns user_role as $$
  select role from profiles where id = auth.uid();
$$ language sql stable security definer;

create or replace function is_staff() returns boolean as $$
  select coalesce(user_role() in ('OWNER','ADMIN','KASIR'), false);
$$ language sql stable security definer;

create or replace function is_owner() returns boolean as $$
  select coalesce(user_role() = 'OWNER', false);
$$ language sql stable security definer;

create or replace function is_manager() returns boolean as $$
  select coalesce(user_role() in ('OWNER','ADMIN'), false);
$$ language sql stable security definer;

-- Generate nomor transaksi TRX-YYYYMMDD-000001 (dipakai di dalam RPC)
create or replace function next_trx_number() returns text as $$
declare
  prefix text := 'TRX-' || to_char(now() at time zone 'Asia/Jakarta', 'YYYYMMDD') || '-';
  seq int;
begin
  select coalesce(max((regexp_replace(trx_number, '^.*-', ''))::int), 0) + 1
    into seq
    from transactions
   where trx_number like prefix || '%';
  return prefix || lpad(seq::text, 6, '0');
end;
$$ language plpgsql;

create or replace function next_doc_number(prefix text) returns text as $$
declare
  pfx text := prefix || '-' || to_char(now() at time zone 'Asia/Jakarta', 'YYYYMMDD') || '-';
  seq int;
  tbl text;
begin
  tbl := case prefix
    when 'ORD' then 'orders'
    when 'PO'  then 'purchases'
    when 'RET' then 'returns'
    when 'EXP' then 'expenses'
    else 'transactions' end;
  execute format(
    'select coalesce(max((regexp_replace(%I, %L, ''''))::int),0)+1 from %I where %I like %L',
    case prefix when 'ORD' then 'order_number' when 'PO' then 'purchase_number'
                when 'RET' then 'return_number' when 'EXP' then 'expense_number'
                else 'trx_number' end,
    '^.*-', tbl,
    case prefix when 'ORD' then 'order_number' when 'PO' then 'purchase_number'
                when 'RET' then 'return_number' when 'EXP' then 'expense_number'
                else 'trx_number' end,
    pfx || '%') into seq;
  return pfx || lpad(seq::text, 6, '0');
end;
$$ language plpgsql;

-- ============================================================
-- RPC: create_sale — transaksi penjualan atomik
-- items: jsonb array [{product_id, quantity, unit_price, discount, cost_price, product_name}]
-- payments: jsonb array [{method, amount, reference_number, bank_name}]
-- ============================================================
create or replace function create_sale(
  p_customer_id uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_additional_fee numeric default 0,
  p_notes text default null,
  p_payments jsonb default '[]'::jsonb,
  p_paid_amount numeric default 0,
  p_change_amount numeric default 0
) returns jsonb as $$
declare
  v_trx text;
  v_tx_id uuid;
  v_item jsonb;
  v_subtotal numeric := 0;
  v_total numeric;
  v_stock numeric;
  v_sell numeric;
  v_cost numeric;
  v_qty numeric;
  v_avail numeric;
begin
  if auth.uid() is null then raise exception 'Tidak terautentikasi'; end if;
  if not is_staff() then raise exception 'Akses ditolak'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Keranjang kosong'; end if;

  -- validasi stok & hitung subtotal di server (jangan percaya frontend)
  for v_item in select * from jsonb_array_elements(p_items) loop
    select stock, sell_price, cost_price into v_stock, v_sell, v_cost
      from products where id = (v_item->>'product_id')::uuid and is_active and not is_deleted;
    if not found then raise exception 'Produk tidak ditemukan: %', v_item->>'product_name'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then raise exception 'Kuantitas tidak valid'; end if;
    -- ketersediaan = stok - reservasi
    v_avail := v_stock - coalesce((select reserved_stock from products where id=(v_item->>'product_id')::uuid),0);
    if v_qty > v_avail + 0.0001 then
      raise exception 'Stok tidak mencukupi untuk produk %', v_item->>'product_name';
    end if;
    v_subtotal := v_subtotal + (v_sell * v_qty)
                   - coalesce((v_item->>'discount')::numeric, 0);
  end loop;

  v_total := greatest(v_subtotal - coalesce(p_discount,0) + coalesce(p_additional_fee,0), 0);

  -- idempotency sederhana: tolak trx_number duplikat tidak relevan; kunci unik per-call tidak ada.
  -- Frontend mengirim uuid unik per percobaan via notes? Cukup andalkan disable tombol + unique trx.

  v_trx := next_trx_number();
  insert into transactions (trx_number, customer_id, cashier_id, subtotal, discount,
    additional_fee, total, paid_amount, change_amount, notes)
  values (v_trx, p_customer_id, auth.uid(), v_subtotal, coalesce(p_discount,0),
    coalesce(p_additional_fee,0), v_total, coalesce(p_paid_amount,0),
    coalesce(p_change_amount,0), p_notes)
  returning id into v_tx_id;

  -- items + potong stok atomik
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    select cost_price into v_cost from products where id=(v_item->>'product_id')::uuid;
    select sell_price into v_sell from products where id=(v_item->>'product_id')::uuid;
    insert into transaction_items (transaction_id, product_id, product_name, unit_price,
      cost_price, quantity, discount, subtotal, total)
    values (v_tx_id, (v_item->>'product_id')::uuid, v_item->>'product_name',
      v_sell, coalesce(v_cost,0), v_qty,
      coalesce((v_item->>'discount')::numeric,0),
      v_sell * v_qty,
      v_sell * v_qty - coalesce((v_item->>'discount')::numeric,0));

    update products
       set stock = stock - v_qty
     where id = (v_item->>'product_id')::uuid
     returning stock into v_stock;
    -- catat pergerakan (stock_before = stock_after + qty)
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
      reason, reference_type, reference_id, created_by)
    values ((v_item->>'product_id')::uuid, 'SALE', -v_qty, v_stock + v_qty, v_stock,
      'Penjualan ' || v_trx, 'transaction', v_tx_id, auth.uid());
  end loop;

  -- payments
  for v_item in select * from jsonb_array_elements(coalesce(p_payments,'[]'::jsonb)) loop
    insert into payments (transaction_id, method, amount, reference_number, bank_name, proof_url, status)
    values (v_tx_id, (v_item->>'method')::payment_method, (v_item->>'amount')::numeric,
      v_item->>'reference_number', v_item->>'bank_name', v_item->>'proof_url',
      case when (v_item->>'method')::text = 'TUNAI' then 'VERIFIED'::payment_status
           else 'PENDING'::payment_status end);
  end loop;

  -- update statistik pelanggan
  if p_customer_id is not null then
    update customers set updated_at = now() where id = p_customer_id;
  end if;

  return jsonb_build_object('trx_id', v_tx_id, 'trx_number', v_trx, 'total', v_total);
end;
$$ language plpgsql security definer;

-- ============================================================
-- RPC: cancel_transaction — pembatalan dengan otorisasi ADMIN/OWNER
-- Mengembalikan stok & mencatat audit.
-- ============================================================
create or replace function cancel_transaction(p_tx_id uuid, p_reason text) returns jsonb as $$
declare
  v_tx transactions%rowtype;
  v_item record;
  v_stock numeric;
begin
  if not is_manager() then raise exception 'Hanya ADMIN/OWNER yang dapat membatalkan transaksi'; end if;
  select * into v_tx from transactions where id = p_tx_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_tx.status = 'CANCELLED' then raise exception 'Transaksi sudah dibatalkan'; end if;

  update transactions set status='CANCELLED', cancel_reason=p_reason,
    cancelled_by=auth.uid(), cancelled_at=now() where id=p_tx_id;

  -- kembalikan stok
  for v_item in select * from transaction_items where transaction_id=p_tx_id loop
    if v_item.product_id is not null then
      update products set stock = stock + v_item.quantity
        where id = v_item.product_id returning stock into v_stock;
      insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
        reason, reference_type, reference_id, created_by)
      values (v_item.product_id, 'RETURN', v_item.quantity, v_stock - v_item.quantity,
        v_stock, 'Pembatalan ' || v_tx.trx_number || ': ' || coalesce(p_reason,''),
        'transaction', p_tx_id, auth.uid());
    end if;
  end loop;

  update payments set status='REJECTED' where transaction_id=p_tx_id and status='PENDING';

  insert into audit_logs (user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'CANCEL_TRANSACTION', 'transaction', p_tx_id::text,
    jsonb_build_object('trx_number', v_tx.trx_number, 'reason', p_reason));

  return jsonb_build_object('ok', true);
end;
$$ language plpgsql security definer;

-- ============================================================
-- RPC: process_return — retur barang (stok kembali jika BAIK)
-- ============================================================
create or replace function process_return(
  p_tx_id uuid, p_reason text, p_items jsonb
) returns jsonb as $$
declare
  v_tx transactions%rowtype;
  v_ret_id uuid;
  v_ret_num text;
  v_item jsonb;
  v_stock numeric;
  v_total numeric := 0;
begin
  if not is_staff() then raise exception 'Akses ditolak'; end if;
  select * into v_tx from transactions where id = p_tx_id;
  if not found or v_tx.status <> 'COMPLETED' then raise exception 'Transaksi tidak valid'; end if;

  v_ret_num := next_doc_number('RET');
  insert into returns (return_number, transaction_id, reason, processed_by)
  values (v_ret_num, p_tx_id, p_reason, auth.uid()) returning id into v_ret_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into return_items (return_id, transaction_item_id, product_id, product_name,
      quantity, unit_price, condition, subtotal)
    values (v_ret_id, (v_item->>'transaction_item_id')::uuid,
      (v_item->>'product_id')::uuid, v_item->>'product_name',
      (v_item->>'quantity')::numeric, (v_item->>'unit_price')::numeric,
      coalesce(v_item->>'condition','BAIK'),
      (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric);
    v_total := v_total + (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric;

    if coalesce(v_item->>'condition','BAIK') = 'BAIK' and (v_item->>'product_id') is not null then
      update products set stock = stock + (v_item->>'quantity')::numeric
        where id=(v_item->>'product_id')::uuid returning stock into v_stock;
      insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
        reason, reference_type, reference_id, created_by)
      values ((v_item->>'product_id')::uuid, 'RETURN', (v_item->>'quantity')::numeric,
        v_stock - (v_item->>'quantity')::numeric, v_stock,
        'Retur ' || v_ret_num, 'return', v_ret_id, auth.uid());
    end if;
  end loop;

  update returns set total = v_total where id = v_ret_id;
  insert into audit_logs (user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'PROCESS_RETURN', 'return', v_ret_id::text,
    jsonb_build_object('trx', v_tx.trx_number, 'total', v_total));

  return jsonb_build_object('return_id', v_ret_id, 'return_number', v_ret_num, 'total', v_total);
end;
$$ language plpgsql security definer;

-- ============================================================
-- RPC: receive_purchase — konfirmasi penerimaan barang (stok masuk)
-- ============================================================
create or replace function receive_purchase(p_purchase_id uuid) returns jsonb as $$
declare
  v_po purchases%rowtype;
  v_item record;
  v_stock numeric;
  v_cost numeric;
begin
  if not is_manager() then raise exception 'Hanya ADMIN/OWNER'; end if;
  select * into v_po from purchases where id = p_purchase_id for update;
  if not found then raise exception 'PO tidak ditemukan'; end if;
  if v_po.status = 'DITERIMA' then raise exception 'PO sudah diterima'; end if;
  if v_po.status = 'DIBATALKAN' then raise exception 'PO dibatalkan'; end if;

  for v_item in select * from purchase_items where purchase_id = p_purchase_id loop
    update products set stock = stock + v_item.quantity
      where id = v_item.product_id returning stock into v_stock;
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
      reason, reference_type, reference_id, created_by)
    values (v_item.product_id, 'IN', v_item.quantity, v_stock - v_item.quantity, v_stock,
      'Pembelian ' || v_po.purchase_number, 'purchase', p_purchase_id, auth.uid());
    -- perbarui harga modal bila berubah
    update products set cost_price = v_item.unit_cost where id = v_item.product_id
      and cost_price is distinct from v_item.unit_cost;
  end loop;

  update purchases set status='DITERIMA', received_by=auth.uid(), received_at=now()
    where id=p_purchase_id;

  insert into audit_logs (user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'RECEIVE_PURCHASE', 'purchase', p_purchase_id::text,
    jsonb_build_object('po', v_po.purchase_number));

  return jsonb_build_object('ok', true);
end;
$$ language plpgsql security definer;

-- ============================================================
-- RPC: create_order / order payment (pre-order)
-- ============================================================
create or replace function create_order(
  p_customer_id uuid, p_customer_name text, p_whatsapp text,
  p_pickup_date date, p_items jsonb, p_discount numeric default 0,
  p_notes text default null
) returns jsonb as $$
declare
  v_order_id uuid; v_num text; v_item jsonb; v_sub numeric := 0; v_total numeric;
  v_stock numeric; v_avail numeric; v_qty numeric;
begin
  if not is_staff() then raise exception 'Akses ditolak'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Item kosong'; end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select stock, reserved_stock, sell_price into v_stock, v_avail, v_qty
      from products where id=(v_item->>'product_id')::uuid;
    if not found then raise exception 'Produk tidak ditemukan'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if (v_stock - v_avail) < v_qty - 0.0001 then
      raise exception 'Stok tidak cukup untuk reservasi: %', v_item->>'product_name';
    end if;
    v_sub := v_sub + (v_item->>'unit_price')::numeric * v_qty
             - coalesce((v_item->>'discount')::numeric,0);
  end loop;

  v_total := greatest(v_sub - coalesce(p_discount,0), 0);
  v_num := next_doc_number('ORD');
  insert into orders (order_number, customer_id, customer_name, customer_whatsapp,
    pickup_date, subtotal, discount, total, remaining_amount, notes, created_by)
  values (v_num, p_customer_id, p_customer_name, p_whatsapp, p_pickup_date,
    v_sub, coalesce(p_discount,0), v_total, v_total, p_notes, auth.uid())
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    insert into order_items (order_id, product_id, product_name, unit_price, quantity, discount, subtotal, total)
    values (v_order_id, (v_item->>'product_id')::uuid, v_item->>'product_name',
      (v_item->>'unit_price')::numeric, v_qty,
      coalesce((v_item->>'discount')::numeric,0),
      (v_item->>'unit_price')::numeric*v_qty,
      (v_item->>'unit_price')::numeric*v_qty - coalesce((v_item->>'discount')::numeric,0));
    -- reservasi stok
    update products set reserved_stock = reserved_stock + v_qty
      where id=(v_item->>'product_id')::uuid returning stock into v_stock;
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
      reason, reference_type, reference_id, created_by)
    values ((v_item->>'product_id')::uuid, 'RESERVE', 0, v_stock, v_stock,
      'Reservasi ' || v_num, 'order', v_order_id, auth.uid());
  end loop;

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_num, 'total', v_total);
end;
$$ language plpgsql security definer;

create or replace function add_order_payment(
  p_order_id uuid, p_amount numeric, p_method payment_method,
  p_reference text default null, p_bank text default null, p_proof text default null
) returns jsonb as $$
declare
  v_order orders%rowtype;
  v_new_paid numeric;
begin
  if not is_staff() then raise exception 'Akses ditolak'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'Order tidak ditemukan'; end if;
  if v_order.status = 'DIBATALKAN' then raise exception 'Order dibatalkan'; end if;
  if p_amount <= 0 then raise exception 'Nominal tidak valid'; end if;

  v_new_paid := v_order.paid_amount + p_amount;
  if v_new_paid > v_order.total + 0.01 then
    raise exception 'Pembayaran melebihi sisa tagihan';
  end if;

  insert into payments (order_id, customer_id, method, amount, reference_number, bank_name, proof_url, status)
  values (p_order_id, v_order.customer_id, p_method, p_amount, p_reference, p_bank, p_proof,
    case when p_method='TUNAI' then 'VERIFIED'::payment_status else 'PENDING'::payment_status end);

  update orders set paid_amount = v_new_paid,
    remaining_amount = greatest(v_order.total - v_new_paid, 0),
    status = case
      when v_order.status in ('MENUNGGU_KONFIRMASI','MENUNGGU_DP') and p_method='TUNAI' then 'DP_DITERIMA'
      when v_new_paid >= v_order.total - 0.01 then 'SELESAI'
      else v_order.status end,
    updated_at = now()
  where id = p_order_id;

  return jsonb_build_object('ok', true, 'paid', v_new_paid, 'remaining', greatest(v_order.total - v_new_paid,0));
end;
$$ language plpgsql security definer;

create or replace function cancel_order(p_order_id uuid, p_reason text) returns jsonb as $$
declare
  v_order orders%rowtype; v_item record; v_stock numeric;
begin
  if not is_manager() then raise exception 'Hanya ADMIN/OWNER'; end if;
  select * into v_order from orders where id=p_order_id for update;
  if not found then raise exception 'Order tidak ditemukan'; end if;
  if v_order.status='DIBATALKAN' then raise exception 'Sudah dibatalkan'; end if;

  update orders set status='DIBATALKAN', notes = coalesce(notes,'') || E'\nBatal: '||coalesce(p_reason,'')
    where id=p_order_id;

  -- lepas reservasi
  for v_item in select * from order_items where order_id=p_order_id loop
    if v_item.product_id is not null then
      update products set reserved_stock = greatest(reserved_stock - v_item.quantity, 0)
        where id=v_item.product_id returning stock into v_stock;
      insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
        reason, reference_type, reference_id, created_by)
      values (v_item.product_id, 'RELEASE', 0, v_stock, v_stock,
        'Batal order ' || v_order.order_number || ': ' || coalesce(p_reason,''),
        'order', p_order_id, auth.uid());
    end if;
  end loop;

  update payments set status='REJECTED' where order_id=p_order_id and status='PENDING';

  insert into audit_logs (user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'CANCEL_ORDER', 'order', p_order_id::text,
    jsonb_build_object('order', v_order.order_number, 'reason', p_reason));
  return jsonb_build_object('ok', true);
end;
$$ language plpgsql security definer;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table profiles enable row level security;
alter table categories enable row level security;
alter table suppliers enable row level security;
alter table customers enable row level security;
alter table products enable row level security;
alter table product_cost_history enable row level security;
alter table stock_movements enable row level security;
alter table transactions enable row level security;
alter table transaction_items enable row level security;
alter table payments enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table purchases enable row level security;
alter table purchase_items enable row level security;
alter table expense_categories enable row level security;
alter table expenses enable row level security;
alter table returns enable row level security;
alter table return_items enable row level security;
alter table store_settings enable row level security;
alter table audit_logs enable row level security;

-- Profiles: user bisa lihat profil sendiri; OWNER/ADMIN lihat semua
create policy profiles_select on profiles for select to authenticated
  using (id = auth.uid() or is_manager());
create policy profiles_update on profiles for update to authenticated
  using (id = auth.uid() or is_owner());
create policy profiles_insert on profiles for insert to authenticated
  with check (id = auth.uid());

-- Katalog: semua staf boleh baca; tulis hanya manager
create policy categories_all_staff on categories for select to authenticated using (is_staff());
create policy categories_write on categories for all to authenticated
  using (is_manager()) with check (is_manager());

create policy suppliers_select on suppliers for select to authenticated using (is_staff());
create policy suppliers_write on suppliers for all to authenticated
  using (is_manager()) with check (is_manager());

create policy customers_select on customers for select to authenticated using (is_staff());
create policy customers_write on customers for all to authenticated
  using (is_staff()) with check (is_staff());

create policy products_select on products for select to authenticated using (is_staff());
create policy products_insert on products for insert to authenticated
  with check (is_manager());
create policy products_update on products for update to authenticated
  using (is_manager()) with check (is_manager());
-- hapus = soft delete via update; tidak ada delete policy

create policy cost_history_select on product_cost_history for select to authenticated using (is_manager());

create policy stock_movements_select on stock_movements for select to authenticated using (is_staff());
-- insert/update stock hanya lewat RPC security definer; tidak ada policy tulis

create policy transactions_select on transactions for select to authenticated using (is_staff());
-- insert/update hanya via RPC security definer

create policy tx_items_select on transaction_items for select to authenticated using (is_staff());

create policy payments_select on payments for select to authenticated using (is_staff());
create policy payments_write on payments for insert to authenticated with check (is_staff());
create policy payments_verify on payments for update to authenticated
  using (is_manager()) with check (is_manager());

create policy orders_select on orders for select to authenticated using (is_staff());
-- tulis via RPC

create policy order_items_select on order_items for select to authenticated using (is_staff());

create policy purchases_select on purchases for select to authenticated using (is_staff());
create policy purchases_write on purchases for all to authenticated
  using (is_manager()) with check (is_manager());

create policy purchase_items_select on purchase_items for select to authenticated using (is_staff());
create policy purchase_items_write on purchase_items for all to authenticated
  using (is_manager()) with check (is_manager());

create policy expense_cat_all on expense_categories for select to authenticated using (is_staff());
create policy expense_cat_write on expense_categories for all to authenticated
  using (is_manager()) with check (is_manager());

create policy expenses_select on expenses for select to authenticated using (is_staff());
create policy expenses_write on expenses for all to authenticated
  using (is_staff()) with check (is_staff());

create policy returns_select on returns for select to authenticated using (is_staff());
create policy returns_write on returns for insert to authenticated with check (is_staff());

create policy return_items_select on return_items for select to authenticated using (is_staff());

create policy settings_select on store_settings for select to authenticated using (is_staff());
create policy settings_write on store_settings for all to authenticated
  using (is_owner()) with check (is_owner());

create policy audit_select on audit_logs for select to authenticated using (is_owner());
-- insert audit hanya via security definer functions

-- ============================================================
-- RPC: adjust_stock — stok masuk/keluar/penyesuaian/opname manual
-- p_quantity: delta (positif=masuk, negatif=keluar). Untuk OPNAME kirim delta = target - stock.
-- ============================================================
create or replace function adjust_stock(
  p_product_id uuid, p_quantity numeric, p_type stock_movement_type,
  p_reason text default null
) returns jsonb as $$
declare
  v_prod products%rowtype;
  v_new numeric;
begin
  if not is_manager() then raise exception 'Hanya ADMIN/OWNER'; end if;
  if p_type not in ('IN','OUT','ADJUST','OPNAME') then raise exception 'Tipe tidak valid'; end if;
  select * into v_prod from products where id = p_product_id for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;

  v_new := v_prod.stock + p_quantity;
  if v_new < 0 then raise exception 'Stok tidak boleh negatif (sisa %)', v_new; end if;
  if v_new < v_prod.reserved_stock then raise exception 'Stok baru di bawah reservasi order'; end if;

  update products set stock = v_new where id = p_product_id;
  insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
    reason, reference_type, created_by)
  values (p_product_id, p_type, p_quantity, v_prod.stock, v_new,
    coalesce(p_reason, 'Penyesuaian manual'), 'manual', auth.uid());

  return jsonb_build_object('ok', true, 'stock_before', v_prod.stock, 'stock_after', v_new);
end;
$$ language plpgsql security definer;

-- RPC: verify_payment — admin verifikasi bukti transfer/QRIS
grant execute on function create_sale(uuid,jsonb,numeric,numeric,text,jsonb,numeric,numeric) to authenticated;
grant execute on function cancel_transaction(uuid,text) to authenticated;
grant execute on function process_return(uuid,text,jsonb) to authenticated;
grant execute on function receive_purchase(uuid) to authenticated;
grant execute on function create_order(uuid,text,text,date,jsonb,numeric,text) to authenticated;
grant execute on function add_order_payment(uuid,numeric,payment_method,text,text,text) to authenticated;
grant execute on function cancel_order(uuid,text) to authenticated;
grant execute on function adjust_stock(uuid,numeric,stock_movement_type,text) to authenticated;

create or replace function verify_payment(p_payment_id uuid, p_approve boolean) returns jsonb as $$
begin
  if not is_manager() then raise exception 'Hanya ADMIN/OWNER'; end if;
  update payments set status = case when p_approve then 'VERIFIED' else 'REJECTED' end,
    verified_by = auth.uid(), verified_at = now()
  where id = p_payment_id;
  return jsonb_build_object('ok', true);
end;
$$ language plpgsql security definer;
grant execute on function verify_payment(uuid,boolean) to authenticated;

-- Storage bucket untuk bukti pembayaran & foto produk
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', true),
       ('product-photos', 'product-photos', true)
on conflict (id) do nothing;

create policy "staff upload proofs" on storage.objects for insert to authenticated
  with check (bucket_id in ('payment-proofs','product-photos') and is_staff());
create policy "staff read proofs" on storage.objects for select to authenticated
  using (bucket_id in ('payment-proofs','product-photos'));

-- Grants untuk role Supabase (wajib setelah tabel dibuat via SQL Editor)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to authenticated, anon;
grant execute on all functions in schema public to authenticated;

-- Kebijakan hapus (delete) untuk owner/admin
create policy products_delete on products for delete to authenticated using (is_manager());
create policy orders_delete on orders for delete to authenticated using (is_manager());
create policy returns_delete on returns for delete to authenticated using (is_manager());

-- ============================================================
-- Ubah categories.id menjadi text (ID bebas diisi manual)
-- Jalankan jika ingin ID kategori custom (bukan UUID)
-- ============================================================
alter table products drop constraint if exists products_category_id_fkey;
alter table categories drop constraint if exists categories_pkey;
alter table categories alter column id type text using id::text;
alter table categories add primary key (id);
alter table products alter column category_id type text using category_id::text;
alter table products add constraint products_category_id_fkey
  foreign key (category_id) references categories(id) on delete set null;

-- ============================================================
-- Ubah products.id menjadi text (ID produk bebas diisi manual)
-- Jalankan jika ingin ID produk custom (bukan UUID)
-- ============================================================
alter table product_cost_history drop constraint if exists product_cost_history_product_id_fkey;
alter table stock_movements drop constraint if exists stock_movements_product_id_fkey;
alter table transaction_items drop constraint if exists transaction_items_product_id_fkey;
alter table order_items drop constraint if exists order_items_product_id_fkey;
alter table purchase_items drop constraint if exists purchase_items_product_id_fkey;
alter table return_items drop constraint if exists return_items_product_id_fkey;

alter table products drop constraint if exists products_pkey;
alter table products alter column id type text using id::text;
alter table products add primary key (id);

alter table product_cost_history add constraint product_cost_history_product_id_fkey
  foreign key (product_id) references products(id) on delete cascade;
alter table stock_movements add constraint stock_movements_product_id_fkey
  foreign key (product_id) references products(id);
alter table transaction_items add constraint transaction_items_product_id_fkey
  foreign key (product_id) references products(id);
alter table order_items add constraint order_items_product_id_fkey
  foreign key (product_id) references products(id);
alter table purchase_items add constraint purchase_items_product_id_fkey
  foreign key (product_id) references products(id);
alter table return_items add constraint return_items_product_id_fkey
  foreign key (product_id) references products(id);

-- Perbaiki default id text (uuid -> text cast)
alter table categories alter column id set default gen_random_uuid()::text;
alter table products alter column id set default gen_random_uuid()::text;

-- ============================================================
-- RPC: update_order — edit pesanan (item, pelanggan, tgl, diskon)
-- Melepas reservasi lama lalu reservasi baru secara atomik.
-- ============================================================
create or replace function update_order(
  p_order_id uuid, p_customer_name text, p_whatsapp text,
  p_pickup_date date, p_discount numeric, p_notes text, p_items jsonb
) returns jsonb as $$
declare
  v_order orders%rowtype;
  v_item jsonb;
  v_old record;
  v_sub numeric := 0;
  v_total numeric;
  v_stock numeric;
  v_avail numeric;
  v_qty numeric;
begin
  if not is_staff() then raise exception 'Akses ditolak'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'Order tidak ditemukan'; end if;
  if v_order.status in ('SELESAI','DIBATALKAN') then
    raise exception 'Order selesai/dibatalkan tidak bisa diedit';
  end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Item kosong'; end if;

  -- lepas reservasi lama
  for v_old in select * from order_items where order_id = p_order_id loop
    if v_old.product_id is not null then
      update products set reserved_stock = greatest(reserved_stock - v_old.quantity, 0)
        where id = v_old.product_id returning stock into v_stock;
      insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
        reason, reference_type, reference_id, created_by)
      values (v_old.product_id, 'RELEASE', 0, v_stock, v_stock,
        'Edit order ' || v_order.order_number, 'order', p_order_id, auth.uid());
    end if;
  end loop;
  delete from order_items where order_id = p_order_id;

  -- validasi & hitung subtotal baru
  for v_item in select * from jsonb_array_elements(p_items) loop
    select stock, reserved_stock into v_stock, v_avail
      from products where id = (v_item->>'product_id')::uuid;
    if not found then raise exception 'Produk tidak ditemukan'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if (v_stock - v_avail) < v_qty - 0.0001 then
      raise exception 'Stok tidak cukup untuk reservasi: %', v_item->>'product_name';
    end if;
    v_sub := v_sub + (v_item->>'unit_price')::numeric * v_qty
             - coalesce((v_item->>'discount')::numeric, 0);
  end loop;

  v_total := greatest(v_sub - coalesce(p_discount,0), 0);

  -- insert item baru + reservasi
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    insert into order_items (order_id, product_id, product_name, unit_price, quantity, discount, subtotal, total)
    values (p_order_id, (v_item->>'product_id')::uuid, v_item->>'product_name',
      (v_item->>'unit_price')::numeric, v_qty,
      coalesce((v_item->>'discount')::numeric,0),
      (v_item->>'unit_price')::numeric*v_qty,
      (v_item->>'unit_price')::numeric*v_qty - coalesce((v_item->>'discount')::numeric,0));
    update products set reserved_stock = reserved_stock + v_qty
      where id = (v_item->>'product_id')::uuid returning stock into v_stock;
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after,
      reason, reference_type, reference_id, created_by)
    values ((v_item->>'product_id')::uuid, 'RESERVE', 0, v_stock, v_stock,
      'Reservasi ' || v_order.order_number || ' (edit)', 'order', p_order_id, auth.uid());
  end loop;

  update orders set
    customer_name = p_customer_name,
    customer_whatsapp = p_whatsapp,
    pickup_date = p_pickup_date,
    subtotal = v_sub,
    discount = coalesce(p_discount,0),
    total = v_total,
    remaining_amount = greatest(v_total - v_order.paid_amount, 0),
    notes = p_notes,
    updated_at = now()
  where id = p_order_id;

  insert into audit_logs (user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'UPDATE_ORDER', 'order', p_order_id::text,
    jsonb_build_object('order', v_order.order_number, 'new_total', v_total));

  return jsonb_build_object('ok', true, 'total', v_total);
end;
$$ language plpgsql security definer;
grant execute on function update_order(uuid,text,text,date,numeric,text,jsonb) to authenticated;
