-- Rename quantity columns to explicit set units without changing stored values.
begin;

alter table public.items rename column total_qty to total_set;
alter table public.barcodes rename column qty to set_count;
alter table public.barcodes rename column total_qty to total_set;

do $$
begin
  if exists (select 1 from pg_constraint where conrelid = 'public.items'::regclass and conname = 'items_total_qty_positive') then
    alter table public.items rename constraint items_total_qty_positive to items_total_set_positive;
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'public.items'::regclass and conname = 'items_total_qty_check') then
    alter table public.items rename constraint items_total_qty_check to items_total_set_check;
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'public.barcodes'::regclass and conname = 'barcodes_qty_check') then
    alter table public.barcodes rename constraint barcodes_qty_check to barcodes_set_count_check;
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'public.barcodes'::regclass and conname = 'barcodes_total_qty_check') then
    alter table public.barcodes rename constraint barcodes_total_qty_check to barcodes_total_set_check;
  end if;
end;
$$;

create or replace function public.prepare_barcodes(
  p_item_id uuid,
  p_destination text,
  p_total_boxes integer,
  p_delivery_at timestamptz
)
returns setof public.barcodes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_destination is null or length(trim(p_destination)) = 0 then
    raise exception 'Destination is required' using errcode = '22023';
  end if;
  if p_total_boxes is null or p_total_boxes < 1 then
    raise exception 'Box count must be positive' using errcode = '22023';
  end if;

  select * into v_item
  from public.items
  where id = p_item_id
  for update;
  if not found then
    raise exception 'Item not found' using errcode = 'P0002';
  end if;
  if p_total_boxes > v_item.total_set then
    raise exception 'Box count cannot exceed total sets' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.barcodes
    where item_id = p_item_id and total_box <> p_total_boxes
  ) then
    raise exception 'Box count is locked by the existing barcode batch' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.barcodes
    where item_id = p_item_id and destination <> trim(p_destination)
  ) then
    raise exception 'Destination is locked by the existing barcode batch' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.barcodes
    where item_id = p_item_id
      and delivery_at is not null
      and delivery_at is distinct from p_delivery_at
  ) then
    raise exception 'Delivery schedule is locked by the existing barcode batch' using errcode = '23514';
  end if;

  update public.barcodes
  set delivery_at = p_delivery_at
  where item_id = p_item_id and delivery_at is null;

  insert into public.barcodes (
    code, item_id, part_no, part_name, plan, destination, set_count, total_set,
    total_box, box_number, lot_no, slip_no, delivery_at
  )
  select
    v_item.barcode_prefix || lpad(box_no::text, 4, '0'),
    v_item.id,
    v_item.part_no,
    v_item.part_name,
    v_item.plan,
    trim(p_destination),
    (v_item.total_set / p_total_boxes)
      + case when box_no = p_total_boxes then v_item.total_set % p_total_boxes else 0 end,
    v_item.total_set,
    p_total_boxes,
    box_no,
    v_item.lot_no,
    v_item.slip_no,
    p_delivery_at
  from generate_series(1, p_total_boxes) as boxes(box_no)
  on conflict (item_id, box_number) do nothing;

  return query
  select * from public.barcodes
  where item_id = p_item_id
    and box_number between 1 and p_total_boxes
  order by box_number;
end;
$$;

-- Remove an item and its unused box barcodes atomically. Preserve outgoing scan history.
create or replace function public.delete_item(p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.items where id = p_item_id) then
    raise exception 'Item tidak ditemukan.' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from public.barcodes b
    join public.outgoing_scans s on s.barcode_code = b.code
    where b.item_id = p_item_id
  ) then
    raise exception 'Item memiliki riwayat barang keluar dan tidak bisa dihapus agar riwayat tetap tersimpan.' using errcode = '23503';
  end if;

  delete from public.barcodes where item_id = p_item_id;
  delete from public.items where id = p_item_id;
end;
$$;

revoke all on function public.delete_item(uuid) from public, anon;
grant execute on function public.delete_item(uuid) to authenticated;

commit;
