-- Run after 202612080001_sets_unit_and_delete_item.sql.
-- Based on three clearly readable rows from the supplied delivery sheet.
-- Destination, number of boxes, and shipping schedule are entered in Cetak Barcode.
insert into public.items (part_no, part_name, plan, total_set, lot_no, slip_no)
select sample.part_no, sample.part_name, sample.plan, sample.total_set, sample.lot_no, sample.slip_no
from (values
  ('64302TG4 T000H1', 'PLATE R,RR SEAT STRKR', 'HPM 024WE', 60, '', '264210009485'),
  ('67212SAA 3002', 'PATCH R FR DOOR HINGE UP', 'HPM 024WE', 60, '', '264210009467'),
  ('67213TG1 T000H1', 'PATCH,R FR DOOR HINGE LWR', 'HPM 024WE', 60, '', '264210009511')
) as sample(part_no, part_name, plan, total_set, lot_no, slip_no)
where not exists (
  select 1 from public.items existing
  where existing.part_no = sample.part_no and existing.slip_no = sample.slip_no
);
