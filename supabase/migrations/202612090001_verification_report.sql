-- Store each verification result with operator, shift and set count for dashboard reports.
begin;

create table if not exists public.verification_scans (
  id uuid primary key default gen_random_uuid(),
  expected_item_id uuid references public.items(id) on delete set null,
  expected_part_no text not null,
  expected_part_name text not null,
  expected_destination text not null,
  scanned_part_no text not null default '',
  scanned_part_name text,
  scanned_destination text not null default '',
  barcode_code text not null,
  scan_result text not null check (scan_result in ('match', 'mismatch', 'unregistered')),
  operator_name text not null default 'Belum dicatat',
  shift_no smallint not null,
  set_count integer check (set_count is null or set_count > 0),
  box_number integer,
  total_box integer,
  scanned_by uuid references auth.users(id) on delete set null default auth.uid(),
  scanned_at timestamptz not null default now()
);

-- Also upgrade the earlier draft verification_scans table if it was installed.
alter table public.verification_scans add column if not exists operator_name text not null default 'Belum dicatat';
alter table public.verification_scans add column if not exists shift_no smallint;
alter table public.verification_scans add column if not exists set_count integer;
alter table public.verification_scans add column if not exists box_number integer;
alter table public.verification_scans add column if not exists total_box integer;

alter table public.verification_scans drop constraint if exists verification_scans_scan_result_check;
alter table public.verification_scans
  add constraint verification_scans_scan_result_check check (scan_result in ('match', 'mismatch', 'unregistered'));
alter table public.verification_scans drop constraint if exists verification_scans_shift_no_check;
alter table public.verification_scans
  add constraint verification_scans_shift_no_check check (shift_no is null or shift_no between 1 and 3);
alter table public.verification_scans drop constraint if exists verification_scans_operator_name_check;
alter table public.verification_scans
  add constraint verification_scans_operator_name_check check (length(trim(operator_name)) > 0);

create index if not exists verification_scans_scanned_at_idx
  on public.verification_scans (scanned_at desc);
create index if not exists verification_scans_report_idx
  on public.verification_scans (expected_item_id, scanned_at desc);

alter table public.verification_scans enable row level security;
revoke all on table public.verification_scans from anon, authenticated;
grant select, insert on table public.verification_scans to authenticated;

drop policy if exists "admins read verification scans" on public.verification_scans;
create policy "admins read verification scans"
on public.verification_scans for select to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "admins record verification scans" on public.verification_scans;
create policy "admins record verification scans"
on public.verification_scans for insert to authenticated
with check (
  (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  and scanned_by = (select auth.uid())
);

create or replace function public.admin_verification_report(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  scan_date date,
  operator_name text,
  shift_no smallint,
  item_id uuid,
  part_no text,
  part_name text,
  destination text,
  scan_count bigint,
  matching_count bigint,
  mismatch_count bigint,
  unregistered_count bigint,
  set_total bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from >= p_to then
    raise exception 'Invalid report date range' using errcode = '22023';
  end if;

  return query
  select
    (v.scanned_at at time zone 'Asia/Jakarta')::date,
    v.operator_name,
    v.shift_no,
    v.expected_item_id,
    v.expected_part_no,
    v.expected_part_name,
    v.expected_destination,
    count(*)::bigint,
    count(*) filter (where v.scan_result = 'match')::bigint,
    count(*) filter (where v.scan_result = 'mismatch')::bigint,
    count(*) filter (where v.scan_result = 'unregistered')::bigint,
    coalesce(sum(v.set_count), 0)::bigint
  from public.verification_scans v
  where v.scanned_at >= p_from and v.scanned_at < p_to
  group by (v.scanned_at at time zone 'Asia/Jakarta')::date,
    v.operator_name, v.shift_no, v.expected_item_id,
    v.expected_part_no, v.expected_part_name, v.expected_destination
  order by (v.scanned_at at time zone 'Asia/Jakarta')::date desc,
    v.operator_name, v.shift_no, v.expected_part_no;
end;
$$;

create or replace function public.admin_verification_report_details(
  p_from timestamptz,
  p_to timestamptz,
  p_scan_date date,
  p_item_id uuid,
  p_part_no text,
  p_operator_name text,
  p_shift_no smallint,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  scanned_at timestamptz,
  operator_name text,
  shift_no smallint,
  expected_part_no text,
  scanned_part_no text,
  barcode_code text,
  destination text,
  scan_result text,
  set_count integer,
  box_number integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from >= p_to or p_scan_date is null
      or p_part_no is null or p_operator_name is null
      or (p_shift_no is not null and p_shift_no not between 1 and 3) then
    raise exception 'Invalid report detail request' using errcode = '22023';
  end if;

  return query
  select v.scanned_at, v.operator_name, v.shift_no,
    v.expected_part_no, nullif(v.scanned_part_no, ''), v.barcode_code,
    v.expected_destination, v.scan_result, v.set_count, v.box_number
  from public.verification_scans v
  where v.scanned_at >= p_from and v.scanned_at < p_to
    and (v.scanned_at at time zone 'Asia/Jakarta')::date = p_scan_date
    and v.expected_item_id is not distinct from p_item_id
    and v.expected_part_no = p_part_no
    and v.operator_name = p_operator_name
    and v.shift_no is not distinct from p_shift_no
  order by v.scanned_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_verification_report(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_verification_report(timestamptz, timestamptz) to authenticated;
revoke all on function public.admin_verification_report_details(timestamptz, timestamptz, date, uuid, text, text, smallint, integer, integer) from public, anon;
grant execute on function public.admin_verification_report_details(timestamptz, timestamptz, date, uuid, text, text, smallint, integer, integer) to authenticated;

commit;
