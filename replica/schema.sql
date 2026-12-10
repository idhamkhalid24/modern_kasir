-- Retail POS Database Schema (Supabase PostgreSQL + RLS + Atomic RPCs)
-- Jalankan file ini di Supabase SQL Editor atau via `supabase db push`

create extension if not exists "pgcrypto";

-- 1. Outlets (Toko / Cabang)
create table if not exists outlets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  name text not null,
  code text not null default 'OUTLET-01',
  address text not null default '',
  phone text not null default '',
  city text not null default '',
  tax_rate_bps integer not null default 0 check (tax_rate_bps >= 0 and tax_rate_bps <= 5000),
  receipt_header text not null default 'Terima kasih telah berbelanja',
  receipt_footer text not null default 'Barang yang sudah dibeli tidak dapat ditukar kecuali cacat produksi',
  telegram_chat_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_outlets_owner on outlets(owner_id);

-- 2. Profiles & Employees (Karyawan & Hak Akses)
create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  outlet_id uuid not null references outlets(id) on delete cascade,
  full_name text not null,
  email text not null default '',
  phone text not null default '',
  role text not null default 'cashier' check (role in ('owner', 'manager', 'cashier', 'warehouse')),
  pin_code text not null default '1234',
  commission_bps integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_profiles_outlet on profiles(outlet_id);
create index if not exists idx_profiles_user on profiles(user_id);

-- Helper RLS: pastikan user adalah pemilik atau anggota outlet aktif
create or replace function is_outlet_member(p_outlet_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from outlets o
    where o.id = p_outlet_id and o.owner_id = auth.uid()
  ) or exists (
    select 1 from profiles p
    where p.outlet_id = p_outlet_id and p.user_id = auth.uid() and p.is_active = true
  );
$$;

-- Helper RLS: pastikan user adalah Owner atau Manager aktif outlet
create or replace function is_outlet_admin(p_outlet_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from outlets o
    where o.id = p_outlet_id and o.owner_id = auth.uid()
  ) or exists (
    select 1 from profiles p
    where p.outlet_id = p_outlet_id
      and p.user_id = auth.uid()
      and p.role in ('owner', 'manager')
      and p.is_active = true
  );
$$;

-- 3. Categories
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  name text not null,
  color text not null default '#0f766e',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_categories_outlet on categories(outlet_id);

-- 4. Products (Katalog Retail + Barcode + Stok Dasar)
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  category_id uuid references categories(id) on delete set null,
  sku text not null,
  barcode text not null default '',
  name text not null,
  base_unit text not null default 'Pcs',
  cost_price_idr bigint not null default 0 check (cost_price_idr >= 0),
  sell_price_idr bigint not null default 0 check (sell_price_idr >= 0),
  stock_qty numeric(14,3) not null default 0,
  min_stock numeric(14,3) not null default 5,
  image_url text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (outlet_id, sku)
);
create index if not exists idx_products_outlet_barcode on products(outlet_id, barcode);
create index if not exists idx_products_outlet_cat on products(outlet_id, category_id);

-- 5. Product Multi-Units (Satuan Pack / Lusin / Dus)
create table if not exists product_units (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  outlet_id uuid not null references outlets(id) on delete cascade,
  unit_name text not null,
  conversion_qty numeric(14,3) not null check (conversion_qty > 0),
  barcode text not null default '',
  sell_price_idr bigint not null check (sell_price_idr >= 0),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_product_units_product on product_units(product_id);
create index if not exists idx_product_units_barcode on product_units(outlet_id, barcode);

-- 6. Wholesale Tiers (Harga Grosir Bertingkat)
create table if not exists wholesale_tiers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  outlet_id uuid not null references outlets(id) on delete cascade,
  min_qty integer not null check (min_qty >= 2),
  unit_price_idr bigint not null check (unit_price_idr >= 0),
  label text not null default 'Grosir',
  created_at timestamptz not null default now()
);
create index if not exists idx_wholesale_tiers_product on wholesale_tiers(product_id, min_qty);

-- 7. Customers (CRM & Member Poin)
create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  name text not null,
  phone text not null default '',
  email text not null default '',
  member_tier text not null default 'regular' check (member_tier in ('regular', 'silver', 'gold')),
  points integer not null default 0,
  total_spent_idr bigint not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_customers_outlet on customers(outlet_id);

-- 8. Promos & Vouchers
create table if not exists promos (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  code text not null,
  name text not null,
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value integer not null check (discount_value > 0),
  min_purchase_idr bigint not null default 0,
  active boolean not null default true,
  valid_until timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_promos_outlet on promos(outlet_id, code);

-- 9. Shifts (Buka / Tutup Kasir)
create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  cashier_id uuid references profiles(id) on delete set null,
  cashier_name text not null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opening_cash_idr bigint not null default 0,
  expected_cash_idr bigint not null default 0,
  actual_cash_idr bigint,
  cash_sales_idr bigint not null default 0,
  non_cash_sales_idr bigint not null default 0,
  petty_cash_in_idr bigint not null default 0,
  petty_cash_out_idr bigint not null default 0,
  discrepancy_idr bigint not null default 0,
  status text not null default 'open' check (status in ('open', 'closed')),
  notes text not null default ''
);
create index if not exists idx_shifts_outlet_status on shifts(outlet_id, status, opened_at desc);

-- 10. Cash Movements (Kas Kecil / Petty Cash)
create table if not exists cash_movements (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  shift_id uuid not null references shifts(id) on delete cascade,
  created_by text not null default 'Kasir',
  movement_type text not null check (movement_type in ('in', 'out')),
  amount_idr bigint not null check (amount_idr > 0),
  category text not null default 'Operasional',
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_cash_movements_shift on cash_movements(shift_id);

-- 11. Transactions
create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  shift_id uuid references shifts(id) on delete set null,
  cashier_id uuid references profiles(id) on delete set null,
  cashier_name text not null default 'Kasir',
  customer_id uuid references customers(id) on delete set null,
  customer_name text not null default 'Umum',
  invoice_no text not null,
  status text not null default 'paid' check (status in ('paid', 'pending_payment', 'void_requested', 'voided', 'refunded')),
  subtotal_idr bigint not null default 0,
  discount_idr bigint not null default 0,
  tax_idr bigint not null default 0,
  total_idr bigint not null default 0,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'midtrans_qris', 'midtrans_snap', 'transfer', 'split')),
  client_tx_id uuid not null unique,
  notes text not null default '',
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now()
);
create index if not exists idx_transactions_outlet_date on transactions(outlet_id, created_at desc);
create index if not exists idx_transactions_invoice on transactions(outlet_id, invoice_no);

-- 12. Transaction Items
create table if not exists transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  outlet_id uuid not null references outlets(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  product_name text not null,
  sku text not null default '',
  unit_name text not null default 'Pcs',
  conversion_qty numeric(14,3) not null default 1,
  qty numeric(14,3) not null check (qty > 0),
  base_qty_deducted numeric(14,3) not null default 0,
  unit_price_idr bigint not null default 0,
  cost_price_idr bigint not null default 0,
  discount_idr bigint not null default 0,
  subtotal_idr bigint not null default 0,
  is_custom_price boolean not null default false
);
create index if not exists idx_tx_items_tx on transaction_items(transaction_id);

-- 13. Payments (Cash & Midtrans)
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  outlet_id uuid not null references outlets(id) on delete cascade,
  provider text not null check (provider in ('cash', 'midtrans_qris', 'midtrans_snap', 'transfer')),
  amount_idr bigint not null check (amount_idr >= 0),
  paid_idr bigint not null default 0,
  change_idr bigint not null default 0,
  midtrans_order_id text unique,
  midtrans_snap_token text,
  midtrans_redirect_url text,
  midtrans_qris_url text,
  status text not null default 'settled' check (status in ('pending', 'settled', 'failed', 'expired', 'refunded')),
  raw_webhook jsonb,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists idx_payments_tx on payments(transaction_id);
create index if not exists idx_payments_midtrans on payments(midtrans_order_id);

-- 14. Stock Movements (Kartu Stok)
create table if not exists stock_movements (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  ref_type text not null check (ref_type in ('sale', 'void', 'purchase', 'opname', 'manual')),
  ref_id uuid,
  qty_delta numeric(14,3) not null,
  stock_before numeric(14,3) not null,
  stock_after numeric(14,3) not null,
  unit_cost_idr bigint not null default 0,
  note text not null default '',
  created_by text not null default 'Sistem',
  created_at timestamptz not null default now()
);
create index if not exists idx_stock_movements_prod on stock_movements(product_id, created_at desc);

-- 15. Suppliers & Purchases (Barang Masuk Gudang)
create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  name text not null,
  phone text not null default '',
  address text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_suppliers_outlet on suppliers(outlet_id);

create table if not exists purchases (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  supplier_id uuid references suppliers(id) on delete set null,
  supplier_name text not null default 'Supplier Umum',
  invoice_no text not null,
  total_idr bigint not null default 0,
  note text not null default '',
  created_by text not null default 'Admin',
  created_at timestamptz not null default now()
);
create index if not exists idx_purchases_outlet on purchases(outlet_id, created_at desc);

create table if not exists purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references purchases(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  unit_name text not null default 'Pcs',
  conversion_qty numeric(14,3) not null default 1,
  qty numeric(14,3) not null check (qty > 0),
  unit_cost_idr bigint not null default 0,
  subtotal_idr bigint not null default 0
);

-- 16. Stock Opnames
create table if not exists stock_opnames (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  system_qty numeric(14,3) not null,
  physical_qty numeric(14,3) not null,
  diff_qty numeric(14,3) not null,
  note text not null default '',
  created_by text not null default 'Admin',
  created_at timestamptz not null default now()
);
create index if not exists idx_stock_opnames_outlet on stock_opnames(outlet_id, created_at desc);

-- 17. Attendances (Absensi Foto & GPS)
create table if not exists attendances (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  employee_id uuid references profiles(id) on delete set null,
  employee_name text not null,
  clock_type text not null check (clock_type in ('in', 'out')),
  photo_url text not null default '',
  latitude double precision,
  longitude double precision,
  location_label text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_attendances_outlet on attendances(outlet_id, created_at desc);

-- 18. Void / Refund Requests (Approval via Telegram Bot)
create table if not exists void_requests (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  transaction_id uuid not null references transactions(id) on delete cascade,
  invoice_no text not null,
  requested_by_name text not null,
  reason text not null,
  request_type text not null default 'void' check (request_type in ('void', 'refund')),
  amount_idr bigint not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  telegram_chat_id text not null default '',
  telegram_message_id bigint,
  decided_by text not null default '',
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_void_requests_outlet on void_requests(outlet_id, created_at desc);

-- 19. Firebase Cloud Messaging Tokens
create table if not exists fcm_tokens (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  device_label text not null default 'Android Device',
  platform text not null default 'android' check (platform in ('android', 'web')),
  token text not null unique,
  updated_at timestamptz not null default now()
);
create index if not exists idx_fcm_tokens_outlet on fcm_tokens(outlet_id);

-- 20. App Config (Remote version / APK / Brand overrides optional)
create table if not exists app_config (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- ============================================================
-- SCHEMA & TABLE GRANTS (WAJIB untuk Supabase PostgREST + RLS)
-- ============================================================
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant select on table app_config to anon;

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
alter table outlets enable row level security;
alter table profiles enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table product_units enable row level security;
alter table wholesale_tiers enable row level security;
alter table customers enable row level security;
alter table promos enable row level security;
alter table shifts enable row level security;
alter table cash_movements enable row level security;
alter table transactions enable row level security;
alter table transaction_items enable row level security;
alter table payments enable row level security;
alter table stock_movements enable row level security;
alter table suppliers enable row level security;
alter table purchases enable row level security;
alter table purchase_items enable row level security;
alter table stock_opnames enable row level security;
alter table attendances enable row level security;
alter table void_requests enable row level security;
alter table fcm_tokens enable row level security;
alter table app_config enable row level security;

create policy "outlets_access" on outlets for all using (owner_id = auth.uid() or is_outlet_member(id)) with check (owner_id = auth.uid());
create policy "profiles_read" on profiles for select using (is_outlet_member(outlet_id));
create policy "profiles_admin_insert" on profiles for insert with check (is_outlet_admin(outlet_id));
create policy "profiles_admin_update" on profiles for update using (is_outlet_admin(outlet_id)) with check (is_outlet_admin(outlet_id));
create policy "profiles_admin_delete" on profiles for delete using (is_outlet_admin(outlet_id));
create policy "categories_access" on categories for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "products_access" on products for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "product_units_access" on product_units for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "wholesale_tiers_access" on wholesale_tiers for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "customers_access" on customers for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "promos_access" on promos for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "shifts_access" on shifts for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "cash_movements_access" on cash_movements for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "transactions_access" on transactions for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "tx_items_access" on transaction_items for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "payments_access" on payments for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "stock_movements_access" on stock_movements for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "suppliers_access" on suppliers for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "purchases_access" on purchases for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "purchase_items_access" on purchase_items for all using (
  exists (select 1 from purchases p where p.id = purchase_id and is_outlet_member(p.outlet_id))
);
create policy "stock_opnames_access" on stock_opnames for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "attendances_access" on attendances for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "void_requests_access" on void_requests for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "fcm_tokens_access" on fcm_tokens for all using (is_outlet_member(outlet_id)) with check (is_outlet_member(outlet_id));
create policy "app_config_read" on app_config for select using (true);

-- ============================================================
-- ATOMIC RPC FUNCTIONS
-- ============================================================

-- Checkout kasir idempoten (untuk sinkron offline & online)
create or replace function process_pos_checkout(
  p_outlet_id uuid,
  p_shift_id uuid,
  p_cashier_id uuid,
  p_cashier_name text,
  p_customer_id uuid,
  p_customer_name text,
  p_invoice_no text,
  p_client_tx_id uuid,
  p_subtotal_idr bigint,
  p_discount_idr bigint,
  p_tax_idr bigint,
  p_total_idr bigint,
  p_payment_method text,
  p_status text,
  p_notes text,
  p_items jsonb,
  p_payments jsonb
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_existing_id uuid;
  v_tx_id uuid;
  v_item jsonb;
  v_pay jsonb;
  v_prod_id uuid;
  v_base_deduct numeric(14,3);
  v_stock_before numeric(14,3);
  v_stock_after numeric(14,3);
  v_min_stock numeric(14,3);
  v_prod_name text;
  v_low_stocks jsonb := '[]'::jsonb;
  v_cash_add bigint := 0;
  v_noncash_add bigint := 0;
begin
  -- Cek otorisasi outlet
  if not is_outlet_member(p_outlet_id) then
    raise exception 'Unauthorized outlet access';
  end if;

  -- Idempotency check
  select id into v_existing_id from transactions where client_tx_id = p_client_tx_id;
  if v_existing_id is not null then
    return jsonb_build_object(
      'transaction_id', v_existing_id,
      'idempotent', true,
      'low_stock_products', '[]'::jsonb
    );
  end if;

  insert into transactions (
    outlet_id, shift_id, cashier_id, cashier_name, customer_id, customer_name,
    invoice_no, status, subtotal_idr, discount_idr, tax_idr, total_idr,
    payment_method, client_tx_id, notes
  ) values (
    p_outlet_id, p_shift_id, p_cashier_id, coalesce(p_cashier_name, 'Kasir'),
    p_customer_id, coalesce(p_customer_name, 'Umum'),
    p_invoice_no, p_status, p_subtotal_idr, p_discount_idr, p_tax_idr, p_total_idr,
    p_payment_method, p_client_tx_id, coalesce(p_notes, '')
  ) returning id into v_tx_id;

  -- Insert items & potong stok bila status paid
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_prod_id := nullif(v_item->>'product_id', '')::uuid;
    v_base_deduct := coalesce((v_item->>'base_qty_deducted')::numeric, 0);

    insert into transaction_items (
      transaction_id, outlet_id, product_id, product_name, sku, unit_name,
      conversion_qty, qty, base_qty_deducted, unit_price_idr, cost_price_idr,
      discount_idr, subtotal_idr, is_custom_price
    ) values (
      v_tx_id, p_outlet_id, v_prod_id,
      v_item->>'product_name',
      coalesce(v_item->>'sku', ''),
      coalesce(v_item->>'unit_name', 'Pcs'),
      coalesce((v_item->>'conversion_qty')::numeric, 1),
      (v_item->>'qty')::numeric,
      v_base_deduct,
      (v_item->>'unit_price_idr')::bigint,
      coalesce((v_item->>'cost_price_idr')::bigint, 0),
      coalesce((v_item->>'discount_idr')::bigint, 0),
      (v_item->>'subtotal_idr')::bigint,
      coalesce((v_item->>'is_custom_price')::boolean, false)
    );

    if p_status = 'paid' and v_prod_id is not null and v_base_deduct > 0 then
      select stock_qty, min_stock, name
      into v_stock_before, v_min_stock, v_prod_name
      from products
      where id = v_prod_id and outlet_id = p_outlet_id
      for update;

      if found then
        v_stock_after := v_stock_before - v_base_deduct;
        update products set stock_qty = v_stock_after, updated_at = now() where id = v_prod_id;

        insert into stock_movements (
          outlet_id, product_id, ref_type, ref_id, qty_delta, stock_before, stock_after, note, created_by
        ) values (
          p_outlet_id, v_prod_id, 'sale', v_tx_id, -v_base_deduct, v_stock_before, v_stock_after,
          'Penjualan ' || p_invoice_no, coalesce(p_cashier_name, 'Kasir')
        );

        if v_stock_after <= v_min_stock then
          v_low_stocks := v_low_stocks || jsonb_build_array(
            jsonb_build_object('product_id', v_prod_id, 'name', v_prod_name, 'stock_qty', v_stock_after, 'min_stock', v_min_stock)
          );
        end if;
      end if;
    end if;
  end loop;

  -- Insert payments
  for v_pay in select * from jsonb_array_elements(p_payments)
  loop
    insert into payments (
      transaction_id, outlet_id, provider, amount_idr, paid_idr, change_idr,
      midtrans_order_id, status, settled_at
    ) values (
      v_tx_id, p_outlet_id,
      v_pay->>'provider',
      (v_pay->>'amount_idr')::bigint,
      coalesce((v_pay->>'paid_idr')::bigint, (v_pay->>'amount_idr')::bigint),
      coalesce((v_pay->>'change_idr')::bigint, 0),
      nullif(v_pay->>'midtrans_order_id', ''),
      coalesce(v_pay->>'status', case when p_status = 'paid' then 'settled' else 'pending' end),
      case when p_status = 'paid' then now() else null end
    );

    if p_status = 'paid' then
      if (v_pay->>'provider') = 'cash' then
        v_cash_add := v_cash_add + (v_pay->>'amount_idr')::bigint;
      else
        v_noncash_add := v_noncash_add + (v_pay->>'amount_idr')::bigint;
      end if;
    end if;
  end loop;

  -- Update shift & customer points bila paid
  if p_status = 'paid' then
    if p_shift_id is not null then
      update shifts
      set cash_sales_idr = cash_sales_idr + v_cash_add,
          non_cash_sales_idr = non_cash_sales_idr + v_noncash_add,
          expected_cash_idr = expected_cash_idr + v_cash_add
      where id = p_shift_id and outlet_id = p_outlet_id;
    end if;

    if p_customer_id is not null then
      update customers
      set total_spent_idr = total_spent_idr + p_total_idr,
          points = points + floor(p_total_idr / 10000)::integer,
          updated_at = now()
      where id = p_customer_id and outlet_id = p_outlet_id;
    end if;
  end if;

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'idempotent', false,
    'low_stock_products', v_low_stocks
  );
end;
$$;

-- Finalisasi pembayaran Midtrans saat webhook settlement masuk (dipanggil service role)
create or replace function finalize_midtrans_payment(
  p_midtrans_order_id text,
  p_new_status text,
  p_raw_webhook jsonb
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_pay payments%rowtype;
  v_tx transactions%rowtype;
  v_item record;
  v_stock_before numeric(14,3);
  v_stock_after numeric(14,3);
begin
  select * into v_pay from payments where midtrans_order_id = p_midtrans_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'payment_not_found');
  end if;

  if v_pay.status = 'settled' and p_new_status = 'settled' then
    return jsonb_build_object('ok', true, 'already_settled', true, 'transaction_id', v_pay.transaction_id);
  end if;

  update payments
  set status = p_new_status,
      raw_webhook = p_raw_webhook,
      settled_at = case when p_new_status = 'settled' then now() else settled_at end
  where id = v_pay.id;

  select * into v_tx from transactions where id = v_pay.transaction_id for update;

  if p_new_status = 'settled' and v_tx.status <> 'paid' then
    update transactions set status = 'paid' where id = v_tx.id;

    for v_item in select * from transaction_items where transaction_id = v_tx.id
    loop
      if v_item.product_id is not null and v_item.base_qty_deducted > 0 then
        select stock_qty into v_stock_before from products where id = v_item.product_id for update;
        if found then
          v_stock_after := v_stock_before - v_item.base_qty_deducted;
          update products set stock_qty = v_stock_after, updated_at = now() where id = v_item.product_id;
          insert into stock_movements (
            outlet_id, product_id, ref_type, ref_id, qty_delta, stock_before, stock_after, note, created_by
          ) values (
            v_tx.outlet_id, v_item.product_id, 'sale', v_tx.id, -v_item.base_qty_deducted,
            v_stock_before, v_stock_after, 'Midtrans Lunas ' || v_tx.invoice_no, v_tx.cashier_name
          );
        end if;
      end if;
    end loop;

    if v_tx.shift_id is not null then
      update shifts
      set non_cash_sales_idr = non_cash_sales_idr + v_pay.amount_idr
      where id = v_tx.shift_id;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'transaction_id', v_tx.id,
    'outlet_id', v_tx.outlet_id,
    'invoice_no', v_tx.invoice_no,
    'total_idr', v_tx.total_idr,
    'status', p_new_status
  );
end;
$$;

-- Approve/Reject Void dari Telegram Bot
create or replace function decide_void_request(
  p_void_request_id uuid,
  p_decision text,
  p_decided_by text
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_req void_requests%rowtype;
  v_tx transactions%rowtype;
  v_item record;
  v_stock_before numeric(14,3);
  v_stock_after numeric(14,3);
begin
  select * into v_req from void_requests where id = p_void_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if coalesce(auth.role(), '') <> 'service_role' and not is_outlet_member(v_req.outlet_id) then
    raise exception 'Unauthorized void approval';
  end if;

  if v_req.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'already_decided', 'status', v_req.status);
  end if;

  update void_requests
  set status = p_decision,
      decided_by = p_decided_by,
      decided_at = now()
  where id = v_req.id;

  select * into v_tx from transactions where id = v_req.transaction_id for update;

  if p_decision = 'approved' then
    update transactions
    set status = case when v_req.request_type = 'refund' then 'refunded' else 'voided' end
    where id = v_tx.id;

    -- Kembalikan stok barang
    for v_item in select * from transaction_items where transaction_id = v_tx.id
    loop
      if v_item.product_id is not null and v_item.base_qty_deducted > 0 then
        select stock_qty into v_stock_before from products where id = v_item.product_id for update;
        if found then
          v_stock_after := v_stock_before + v_item.base_qty_deducted;
          update products set stock_qty = v_stock_after, updated_at = now() where id = v_item.product_id;
          insert into stock_movements (
            outlet_id, product_id, ref_type, ref_id, qty_delta, stock_before, stock_after, note, created_by
          ) values (
            v_tx.outlet_id, v_item.product_id, 'void', v_tx.id, v_item.base_qty_deducted,
            v_stock_before, v_stock_after, 'Pengembalian stok ' || v_tx.invoice_no, p_decided_by
          );
        end if;
      end if;
    end loop;
  else
    update transactions set status = 'paid' where id = v_tx.id and status = 'void_requested';
  end if;

  return jsonb_build_object(
    'ok', true,
    'void_request_id', v_req.id,
    'outlet_id', v_req.outlet_id,
    'invoice_no', v_req.invoice_no,
    'decision', p_decision
  );
end;
$$;

-- Hubungkan akun karyawan yang login via email dengan profil staf yang sudah didaftarkan Owner
create or replace function link_my_staff_profile()
returns jsonb
language plpgsql
security definer
as $$
declare
  v_email text;
  v_count integer := 0;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'linked', 0);
  end if;

  v_email := lower(coalesce(auth.jwt()->>'email', ''));
  if v_email = '' then
    return jsonb_build_object('ok', true, 'linked', 0);
  end if;

  update profiles
  set user_id = auth.uid(),
      updated_at = now()
  where lower(email) = v_email
    and user_id is null
    and is_active = true;

  get diagnostics v_count = row_count;
  return jsonb_build_object('ok', true, 'linked', v_count);
end;
$$;

revoke all on function link_my_staff_profile() from public, anon;
grant execute on function link_my_staff_profile() to authenticated, service_role;

-- Batasi hak eksekusi RPC agar anon key publik tidak bisa memanggil fungsi internal/webhook
revoke all on function finalize_midtrans_payment(text, text, jsonb) from public, anon, authenticated;
grant execute on function finalize_midtrans_payment(text, text, jsonb) to service_role;

revoke all on function decide_void_request(uuid, text, text) from public, anon;
grant execute on function decide_void_request(uuid, text, text) to authenticated, service_role;

revoke all on function process_pos_checkout(uuid, uuid, uuid, text, uuid, text, text, uuid, bigint, bigint, bigint, bigint, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function process_pos_checkout(uuid, uuid, uuid, text, uuid, text, text, uuid, bigint, bigint, bigint, bigint, text, text, text, jsonb, jsonb) to authenticated, service_role;

-- Aktifkan Supabase Realtime pada tabel-tabel operasional penting
alter publication supabase_realtime add table transactions;
alter publication supabase_realtime add table payments;
alter publication supabase_realtime add table void_requests;
alter publication supabase_realtime add table products;
alter publication supabase_realtime add table categories;
alter publication supabase_realtime add table shifts;
alter publication supabase_realtime add table customers;
alter publication supabase_realtime add table promos;
alter publication supabase_realtime add table profiles;
