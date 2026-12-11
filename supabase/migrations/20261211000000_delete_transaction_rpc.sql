-- Atomic delete transaction RPC with automatic stock, shift & customer rollback
-- Allows any active outlet member (Owner, Manager, Kasir) to delete a transaction safely.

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
  v_pay record;
  v_stock_before numeric(14,3);
  v_stock_after numeric(14,3);
  v_cash_sub bigint := 0;
  v_noncash_sub bigint := 0;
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

    for v_pay in
      select provider, amount_idr from payments where transaction_id = v_tx.id
    loop
      if v_pay.provider = 'cash' then
        v_cash_sub := v_cash_sub + coalesce(v_pay.amount_idr, 0);
      else
        v_noncash_sub := v_noncash_sub + coalesce(v_pay.amount_idr, 0);
      end if;
    end loop;

    if v_cash_sub = 0 and v_noncash_sub = 0 then
      if v_tx.payment_method = 'cash' then
        v_cash_sub := v_tx.total_idr;
      else
        v_noncash_sub := v_tx.total_idr;
      end if;
    end if;

    if v_tx.shift_id is not null then
      update shifts
      set cash_sales_idr = greatest(0, cash_sales_idr - v_cash_sub),
          non_cash_sales_idr = greatest(0, non_cash_sales_idr - v_noncash_sub),
          expected_cash_idr = greatest(0, expected_cash_idr - v_cash_sub)
      where id = v_tx.shift_id and outlet_id = p_outlet_id;
    end if;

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
