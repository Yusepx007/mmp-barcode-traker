-- Store the barcode printed near the product/part number on the manufacturer's label.
-- The short barcode under the package quantity is intentionally not used as a product key.
begin;

alter table public.items
  add column if not exists product_barcode text not null default '';

create unique index if not exists items_product_barcode_unique
  on public.items (
    upper(regexp_replace(btrim(product_barcode), '[[:space:]]+', '', 'g'))
  )
  where btrim(product_barcode) <> '';

comment on column public.items.product_barcode is
  'Manufacturer product barcode value read from the barcode adjacent to the part number.';

commit;
