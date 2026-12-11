-- Attendance GPS point/radius, missed-day unlock requests (libur kemarin), and Admin daily closing (global / per-staff)

alter table outlets
  add column if not exists office_lat double precision not null default -6.786168,
  add column if not exists office_lng double precision not null default 106.780918,
  add column if not exists attendance_radius_m integer not null default 200 check (attendance_radius_m >= 20 and attendance_radius_m <= 5000);

-- Permohonan buka fitur ketika karyawan tidak absen di hari sebelumnya (libur)
create table if not exists attendance_unlock_requests (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  employee_id uuid references profiles(id) on delete set null,
  employee_name text not null,
  missed_date text not null,
  target_date text not null,
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by text not null default '',
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_unlock_requests_outlet on attendance_unlock_requests(outlet_id, target_date desc, created_at desc);

-- Penutupan transaksi harian oleh Admin (global atau per staf/shift)
create table if not exists daily_closings (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets(id) on delete cascade,
  date_key text not null,
  scope text not null default 'global' check (scope in ('global', 'user')),
  target_employee_id uuid references profiles(id) on delete set null,
  target_employee_name text not null default '',
  is_closed boolean not null default true,
  canceled_employee_ids jsonb not null default '[]'::jsonb,
  closed_by_name text not null default 'Admin',
  note text not null default '',
  closed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_daily_closings_outlet_date on daily_closings(outlet_id, date_key desc);

alter table attendance_unlock_requests enable row level security;
alter table daily_closings enable row level security;

drop policy if exists "unlock_requests_select" on attendance_unlock_requests;
drop policy if exists "unlock_requests_insert" on attendance_unlock_requests;
drop policy if exists "unlock_requests_admin_update" on attendance_unlock_requests;
drop policy if exists "unlock_requests_admin_delete" on attendance_unlock_requests;

create policy "unlock_requests_select" on attendance_unlock_requests
  for select using (is_outlet_member(outlet_id));

create policy "unlock_requests_insert" on attendance_unlock_requests
  for insert with check (is_outlet_member(outlet_id));

create policy "unlock_requests_admin_update" on attendance_unlock_requests
  for update using (is_outlet_admin(outlet_id)) with check (is_outlet_admin(outlet_id));

create policy "unlock_requests_admin_delete" on attendance_unlock_requests
  for delete using (is_outlet_admin(outlet_id));

drop policy if exists "daily_closings_select" on daily_closings;
drop policy if exists "daily_closings_admin_write" on daily_closings;

create policy "daily_closings_select" on daily_closings
  for select using (is_outlet_member(outlet_id));

create policy "daily_closings_admin_write" on daily_closings
  for all using (is_outlet_admin(outlet_id)) with check (is_outlet_admin(outlet_id));

grant select, insert, update, delete on table attendance_unlock_requests to authenticated, service_role;
grant select, insert, update, delete on table daily_closings to authenticated, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendances'
  ) then
    alter publication supabase_realtime add table attendances;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_unlock_requests'
  ) then
    alter publication supabase_realtime add table attendance_unlock_requests;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_closings'
  ) then
    alter publication supabase_realtime add table daily_closings;
  end if;
end
$$;
