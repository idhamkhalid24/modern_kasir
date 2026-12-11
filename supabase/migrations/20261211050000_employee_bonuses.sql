-- Employee Bonuses (Bonus Transaksi & Bonus Manual / Ambil Bonus matching Rocky_Hijab)

alter table if exists outlets
  add column if not exists transaction_bonus_percent numeric(6,3) not null default 1.5
  check (transaction_bonus_percent >= 0 and transaction_bonus_percent <= 100);

alter table if exists transactions
  add column if not exists bonus_rate numeric(7,5),
  add column if not exists bonus_exempt boolean not null default false;

create table if not exists manual_bonuses (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  employee_id uuid references profiles(id) on delete set null,
  employee_name text not null,
  employee_email text not null default '',
  kind text not null check (kind in ('add', 'subtract', 'withdraw')),
  amount_idr bigint not null check (amount_idr > 0),
  note text not null default '',
  date_key text not null,
  month_key text not null,
  created_by text not null default 'Admin',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_manual_bonuses_outlet_month
  on manual_bonuses(outlet_id, month_key desc, created_at desc);

alter table manual_bonuses enable row level security;

drop policy if exists "manual_bonuses_select" on manual_bonuses;
create policy "manual_bonuses_select" on manual_bonuses
  for select using (is_outlet_member(outlet_id));

drop policy if exists "manual_bonuses_admin_write" on manual_bonuses;
create policy "manual_bonuses_admin_write" on manual_bonuses
  for all using (is_outlet_admin(outlet_id))
  with check (is_outlet_admin(outlet_id));

grant select, insert, update, delete on manual_bonuses to authenticated, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'manual_bonuses'
  ) then
    alter publication supabase_realtime add table manual_bonuses;
  end if;
end $$;
