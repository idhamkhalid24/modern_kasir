-- Seed data contoh untuk Toko Retail / Minimarket (jalankan setelah user mendaftar & membuat outlet pertama, atau sesuaikan outlet_id)
-- Contoh cara pakai: ganti UUID outlet pada blok DO $$ berikut atau jalankan seed bawaan di bawah.

do $$
declare
  v_outlet_id uuid;
  v_cat_minuman uuid := gen_random_uuid();
  v_cat_sembako uuid := gen_random_uuid();
  v_cat_snack uuid := gen_random_uuid();
  v_prod_aqua uuid := gen_random_uuid();
  v_prod_indomie uuid := gen_random_uuid();
  v_prod_beras uuid := gen_random_uuid();
  v_prod_minyak uuid := gen_random_uuid();
  v_prod_kopi uuid := gen_random_uuid();
begin
  select id into v_outlet_id from outlets limit 1;
  if v_outlet_id is null then
    insert into outlets (name, code, address, phone, city, tax_rate_bps)
    values ('Toko Utama Demo', 'OUTLET-01', 'Jl. Merdeka No. 10', '081234567890', 'Jakarta', 0)
    returning id into v_outlet_id;
  end if;

  insert into categories (id, outlet_id, name, color, sort_order) values
    (v_cat_minuman, v_outlet_id, 'Minuman', '#0284c7', 1),
    (v_cat_sembako, v_outlet_id, 'Sembako', '#0f766e', 2),
    (v_cat_snack, v_outlet_id, 'Makanan & Snack', '#d97706', 3)
  on conflict do nothing;

  insert into products (id, outlet_id, category_id, sku, barcode, name, base_unit, cost_price_idr, sell_price_idr, stock_qty, min_stock) values
    (v_prod_aqua, v_outlet_id, v_cat_minuman, 'MIN-001', '8992775001015', 'Air Mineral Botol 600ml', 'Pcs', 2100, 3500, 120, 24),
    (v_prod_indomie, v_outlet_id, v_cat_snack, 'SNK-001', '8998866200578', 'Mie Instan Goreng 85g', 'Pcs', 2650, 3500, 200, 40),
    (v_prod_beras, v_outlet_id, v_cat_sembako, 'SMB-001', '8991002100011', 'Beras Premium 5kg', 'Sak', 66000, 74500, 35, 8),
    (v_prod_minyak, v_outlet_id, v_cat_sembako, 'SMB-002', '8993175530019', 'Minyak Goreng Pouch 2L', 'Pouch', 32500, 37000, 48, 10),
    (v_prod_kopi, v_outlet_id, v_cat_minuman, 'MIN-002', '8996001301012', 'Kopi Susu Kaleng 240ml', 'Kaleng', 5200, 7500, 60, 12)
  on conflict (outlet_id, sku) do nothing;

  insert into product_units (product_id, outlet_id, unit_name, conversion_qty, barcode, sell_price_idr, is_default) values
    (v_prod_aqua, v_outlet_id, 'Dus (24 Pcs)', 24, '8992775001024', 76000, false),
    (v_prod_indomie, v_outlet_id, 'Dus (40 Pcs)', 40, '8998866200540', 124000, false),
    (v_prod_minyak, v_outlet_id, 'Karton (6 Pouch)', 6, '8993175530064', 216000, false);

  insert into wholesale_tiers (product_id, outlet_id, min_qty, unit_price_idr, label) values
    (v_prod_aqua, v_outlet_id, 6, 3200, 'Grosir 6+'),
    (v_prod_aqua, v_outlet_id, 12, 3000, 'Grosir 12+'),
    (v_prod_indomie, v_outlet_id, 5, 3300, 'Grosir 5+'),
    (v_prod_indomie, v_outlet_id, 20, 3100, 'Grosir 20+');

  insert into promos (outlet_id, code, name, discount_type, discount_value, min_purchase_idr, active) values
    (v_outlet_id, 'HEMAT10', 'Diskon Belanja 10%', 'percent', 10, 100000, true),
    (v_outlet_id, 'POTONG5K', 'Potongan Rp 5.000', 'fixed', 5000, 50000, true);

  insert into app_config (key, value) values
    ('mobile_release', '{"latestAndroidVersionCode":1,"minAndroidVersionCode":1,"latestAndroidVersionName":"1.0.0","forceUpdate":false,"apkDownloadUrl":"https://github.com/idhamkhalid24/modern_kasir/releases/latest/download/app-release.apk","changelog":"Rilis awal KasirKU"}'::jsonb)
  on conflict (key) do nothing;
end $$;
