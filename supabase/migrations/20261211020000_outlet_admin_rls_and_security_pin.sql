-- Allow Owner & Manager (is_outlet_admin) to update outlet settings, and add action_pin (default '123')

alter table outlets
  add column if not exists action_pin text not null default '123';

drop policy if exists "outlets_access" on outlets;
drop policy if exists "outlets_select" on outlets;
drop policy if exists "outlets_insert" on outlets;
drop policy if exists "outlets_update" on outlets;
drop policy if exists "outlets_delete" on outlets;

create policy "outlets_select" on outlets
  for select using (owner_id = auth.uid() or is_outlet_member(id));

create policy "outlets_insert" on outlets
  for insert with check (owner_id = auth.uid());

create policy "outlets_update" on outlets
  for update
  using (owner_id = auth.uid() or is_outlet_admin(id))
  with check (owner_id = auth.uid() or is_outlet_admin(id));

create policy "outlets_delete" on outlets
  for delete using (owner_id = auth.uid());
