-- Add store-wide pricing_mode ('negotiable' = Harga Tawar, 'fixed' = Harga Pas) to outlets
alter table outlets
  add column if not exists pricing_mode text not null default 'negotiable'
  check (pricing_mode in ('negotiable', 'fixed'));

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'outlets'
  ) then
    alter publication supabase_realtime add table outlets;
  end if;
end
$$;
