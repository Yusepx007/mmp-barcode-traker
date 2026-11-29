-- MMP Barcode Tracker initial schema.
-- Customers can read the published data for a barcode. Admin writes require
-- a Supabase Auth JWT with app_metadata.role = 'admin'.

create table public.items (
  id uuid primary key default gen_random_uuid(),
  barcode_prefix text not null unique default (
    'MMP' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
  ),
  part_no text not null,
  part_name text not null,
  plan text not null default '',
  qty_per_box integer not null check (qty_per_box > 0),
  box_count integer not null check (box_count > 0),
  lot_no text not null default '',
  slip_no text not null default '',
  delivery_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.barcodes (
  code text primary key,
  item_id uuid not null references public.items(id) on delete restrict,
  part_no text not null,
  part_name text not null,
  plan text not null default '',
  destination text not null,
  qty integer not null check (qty > 0),
  total_qty integer not null check (total_qty > 0),
  total_box integer not null check (total_box > 0),
  box_number integer not null check (box_number > 0),
  lot_no text not null default '',
  slip_no text not null default '',
  delivery_at timestamptz,
  status text not null default 'in_warehouse'
    check (status in ('in_warehouse', 'outgoing')),
  scanned_out_at timestamptz,
  created_at timestamptz not null default now(),
  constraint barcodes_box_in_range check (box_number <= total_box),
  constraint barcodes_item_box_unique unique (item_id, box_number),
  constraint barcodes_status_timestamp check (
    (status = 'in_warehouse' and scanned_out_at is null)
    or (status = 'outgoing' and scanned_out_at is not null)
  )
);

create index barcodes_status_idx on public.barcodes(status);
create index barcodes_item_id_idx on public.barcodes(item_id);

create table public.outgoing_scans (
  id uuid primary key default gen_random_uuid(),
  barcode_code text not null unique references public.barcodes(code) on delete restrict,
  scanned_by uuid not null references auth.users(id) on delete restrict,
  scanned_at timestamptz not null default now()
);

create index outgoing_scans_scanned_at_idx on public.outgoing_scans(scanned_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger items_set_updated_at
before update on public.items
for each row execute function public.set_updated_at();

alter table public.items enable row level security;
alter table public.barcodes enable row level security;
alter table public.outgoing_scans enable row level security;

revoke all on table public.items, public.barcodes, public.outgoing_scans from anon, authenticated;
grant select, insert, update, delete on table public.items to authenticated;
grant select, insert, delete on table public.barcodes to authenticated;
grant select on table public.barcodes to anon;
grant select on table public.outgoing_scans to authenticated;

create policy "admins manage items"
on public.items for all to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "customers read barcode details"
on public.barcodes for select to anon, authenticated
using (true);

create policy "admins create barcodes"
on public.barcodes for insert to authenticated
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "admins delete barcodes"
on public.barcodes for delete to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "admins read outgoing scans"
on public.outgoing_scans for select to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Let public tracking pages receive a box status change while they are open.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'barcodes'
    ) then
    alter publication supabase_realtime add table public.barcodes;
  end if;
end;
$$;

-- Create or return the box barcode rows for the selected print range.
-- Reprinting the same range and destination is safe; changing a destination
-- after QR labels exist is rejected so old printed labels stay truthful.
create or replace function public.prepare_barcodes(
  p_item_id uuid,
  p_destination text,
  p_start_box integer,
  p_box_count integer
)
returns setof public.barcodes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items;
  v_conflicts integer;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_destination is null or length(trim(p_destination)) = 0 then
    raise exception 'Destination is required' using errcode = '22023';
  end if;
  if p_start_box < 1 or p_box_count < 1 then
    raise exception 'Box range must be positive' using errcode = '22023';
  end if;

  select * into v_item from public.items where id = p_item_id;
  if not found then
    raise exception 'Item not found' using errcode = 'P0002';
  end if;
  if p_start_box + p_box_count - 1 > v_item.box_count then
    raise exception 'Box range exceeds the item box count' using errcode = '22023';
  end if;

  select count(*) into v_conflicts
  from public.barcodes
  where item_id = p_item_id
    and box_number between p_start_box and p_start_box + p_box_count - 1
    and destination <> trim(p_destination);
  if v_conflicts > 0 then
    raise exception 'Existing barcode range has a different destination' using errcode = '23514';
  end if;

  insert into public.barcodes (
    code, item_id, part_no, part_name, plan, destination, qty, total_qty,
    total_box, box_number, lot_no, slip_no, delivery_at
  )
  select
    v_item.barcode_prefix || lpad(box_no::text, 4, '0'),
    v_item.id,
    v_item.part_no,
    v_item.part_name,
    v_item.plan,
    trim(p_destination),
    v_item.qty_per_box,
    v_item.qty_per_box * v_item.box_count,
    v_item.box_count,
    box_no,
    v_item.lot_no,
    v_item.slip_no,
    v_item.delivery_at
  from generate_series(p_start_box, p_start_box + p_box_count - 1) as boxes(box_no)
  on conflict (item_id, box_number) do nothing;

  return query
  select * from public.barcodes
  where item_id = p_item_id
    and box_number between p_start_box and p_start_box + p_box_count - 1
  order by box_number;
end;
$$;

-- Atomically mark a box as outgoing and record who scanned it.
create or replace function public.scan_outgoing(p_barcode_code text)
returns public.barcodes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barcode public.barcodes;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_barcode
  from public.barcodes
  where code = p_barcode_code
  for update;

  if not found then
    raise exception 'Barcode not found' using errcode = 'P0002';
  end if;
  if v_barcode.status <> 'in_warehouse' then
    raise exception 'Barcode has already been scanned out' using errcode = '23505';
  end if;

  update public.barcodes
  set status = 'outgoing', scanned_out_at = now()
  where code = p_barcode_code
  returning * into v_barcode;

  insert into public.outgoing_scans (barcode_code, scanned_by)
  values (p_barcode_code, (select auth.uid()));

  return v_barcode;
end;
$$;

revoke all on function public.prepare_barcodes(uuid, text, integer, integer) from public, anon;
grant execute on function public.prepare_barcodes(uuid, text, integer, integer) to authenticated;
revoke all on function public.scan_outgoing(text) from public, anon;
grant execute on function public.scan_outgoing(text) to authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
