-- Drop Shift & Cash Movement (Kas Kecil) feature and all stored data
-- Also update checkout, Midtrans finalization, and delete RPCs to stop referencing shifts.

alter table if exists transactions drop column if exists shift_id;

drop table if exists cash_movements cascade;
drop table if exists shifts cascade;

create or replace function process_pos_checkout(
  p_outlet_id uuid,
  p_shift_id uuid default null,
  p_cashier_id uuid default null,
  p_cashier_name text default 'Kasir',
  p_customer_id uuid default null,
  p_customer_name text default 'Umum',
  p_invoice_no text default '',
  p_client_tx_id uuid default gen_random_uuid(),
  p_subtotal_idr bigint default 0,
  p_discount_idr bigint default 0,
  p_tax_idr bigint default 0,
  p_total_idr bigint default 0,
  p_payment_method text default 'cash',
  p_status text default 'paid',
  p_notes text default '',
  p_items jsonb default '[]'::jsonb,
  p_payments jsonb default '[]'::jsonb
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
begin
  if not is_outlet_member(p_outlet_id) then
    raise exception 'Unauthorized outlet access';
  end if;

  select id into v_existing_id from transactions where client_tx_id = p_client_tx_id;
  if v_existing_id is not null then
    return jsonb_build_object(
      'transaction_id', v_existing_id,
      'idempotent', true,
      'low_stock_products', '[]'::jsonb
    );
  end if;

  insert into transactions (
    outlet_id, cashier_id, cashier_name, customer_id, customer_name,
    invoice_no, status, subtotal_idr, discount_idr, tax_idr, total_idr,
    payment_method, client_tx_id, notes
  ) values (
    p_outlet_id, p_cashier_id, coalesce(p_cashier_name, 'Kasir'),
    p_customer_id, coalesce(p_customer_name, 'Umum'),
    p_invoice_no, p_status, p_subtotal_idr, p_discount_idr, p_tax_idr, p_total_idr,
    p_payment_method, p_client_tx_id, coalesce(p_notes, '')
  ) returning id into v_tx_id;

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
  end loop;

  if p_status = 'paid' and p_customer_id is not null then
    update customers
    set total_spent_idr = total_spent_idr + p_total_idr,
        points = points + floor(p_total_idr / 10000)::integer,
        updated_at = now()
    where id = p_customer_id and outlet_id = p_outlet_id;
  end if;

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'idempotent', false,
    'low_stock_products', v_low_stocks
  );
end;
$$;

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
  end if;

  return jsonb_build_object(
    'ok', true,
    'transaction_id', v_tx.id,
    'outlet_id', v_tx.outlet_id,
    'invoice_no', v_tx.invoice_no,
    'total_idr', v_tx.total_idr
  );
end;
$$;

create or replace function delete_pos_transaction(
  p_outlet_id uuid,
  p_transaction_id uuid,
  p_client_tx_id uuid,
  p_deleted_by text
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_tx transactions%rowtype;
  v_item record;
  v_stock_before numeric(14,3);
  v_stock_after numeric(14,3);
  v_restored boolean := false;
begin
  if not is_outlet_member(p_outlet_id) then
    raise exception 'Unauthorized outlet access';
  end if;

  select * into v_tx
  from transactions
  where outlet_id = p_outlet_id
    and (id = p_transaction_id or (p_client_tx_id is not null and client_tx_id = p_client_tx_id))
  for update;

  if not found then
    return jsonb_build_object('ok', true, 'already_deleted', true, 'stock_restored', false);
  end if;

  if v_tx.status in ('paid', 'void_requested') then
    v_restored := true;

    for v_item in
      select product_id, coalesce(nullif(base_qty_deducted, 0), qty * coalesce(nullif(conversion_qty, 0), 1)) as restore_qty
      from transaction_items
      where transaction_id = v_tx.id
    loop
      if v_item.product_id is not null and v_item.restore_qty > 0 then
        select stock_qty into v_stock_before
        from products
        where id = v_item.product_id and outlet_id = p_outlet_id
        for update;

        if found then
          v_stock_after := round((v_stock_before + v_item.restore_qty)::numeric, 3);
          update products
          set stock_qty = v_stock_after,
              updated_at = now()
          where id = v_item.product_id;

          insert into stock_movements (
            outlet_id, product_id, ref_type, ref_id, qty_delta, stock_before, stock_after, note, created_by
          ) values (
            p_outlet_id, v_item.product_id, 'void', v_tx.id, v_item.restore_qty,
            v_stock_before, v_stock_after, 'Hapus transaksi ' || v_tx.invoice_no, coalesce(nullif(p_deleted_by, ''), 'Staf')
          );
        end if;
      end if;
    end loop;

    if v_tx.customer_id is not null then
      update customers
      set total_spent_idr = greatest(0, total_spent_idr - v_tx.total_idr),
          points = greatest(0, points - floor(v_tx.total_idr / 10000)::integer),
          updated_at = now()
      where id = v_tx.customer_id and outlet_id = p_outlet_id;
    end if;
  end if;

  delete from transactions where id = v_tx.id and outlet_id = p_outlet_id;

  return jsonb_build_object(
    'ok', true,
    'deleted_id', v_tx.id,
    'invoice_no', v_tx.invoice_no,
    'stock_restored', v_restored
  );
end;
$$;

revoke all on function delete_pos_transaction(uuid, uuid, uuid, text) from public, anon;
grant execute on function delete_pos_transaction(uuid, uuid, uuid, text) to authenticated, service_role;
