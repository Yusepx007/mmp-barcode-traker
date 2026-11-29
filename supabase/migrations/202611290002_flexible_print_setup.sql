-- Keep item records focused on product and piece quantity. Box count and
-- delivery schedule are selected when a barcode batch is printed.
alter table public.items add column if not exists total_qty integer;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items' and column_name = 'qty_per_box'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'items' and column_name = 'box_count'
  ) then
    update public.items
    set total_qty = qty_per_box * box_count
    where total_qty is null;
  end if;
end;
$$;

alter table public.items alter column total_qty set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'items_total_qty_positive'
      and conrelid = 'public.items'::regclass
  ) then
    alter table public.items
      add constraint items_total_qty_positive check (total_qty > 0);
  end if;
end;
$$;

drop function if exists public.prepare_barcodes(uuid, text, integer, integer);

alter table public.items
  drop column if exists qty_per_box,
  drop column if exists box_count,
  drop column if exists delivery_at;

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
  if p_total_boxes > v_item.total_qty then
    raise exception 'Box count cannot exceed total pieces' using errcode = '22023';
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
    (v_item.total_qty / p_total_boxes)
      + case when box_no = p_total_boxes then v_item.total_qty % p_total_boxes else 0 end,
    v_item.total_qty,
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

revoke all on function public.prepare_barcodes(uuid, text, integer, timestamptz) from public, anon;
grant execute on function public.prepare_barcodes(uuid, text, integer, timestamptz) to authenticated;
