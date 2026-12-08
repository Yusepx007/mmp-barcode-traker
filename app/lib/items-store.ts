import { createClient } from "./supabase/client";

export interface Item {
  id: string;
  barcodePrefix: string;
  partNo: string;
  productBarcode: string;
  partName: string;
  plan: string;
  totalSet: number;
  lot: string;
  slipNo: string;
}

export type ItemInput = Omit<Item, "id" | "barcodePrefix">;

type ItemRow = {
  id: string;
  barcode_prefix: string;
  part_no: string;
  product_barcode?: string;
  part_name: string;
  plan: string;
  total_set?: number;
  total_qty?: number;
  lot_no: string;
  slip_no: string;
};

const EMPTY_ITEMS: Item[] = [];
let currentItems: Item[] = EMPTY_ITEMS;
let loaded = false;
let loading: Promise<void> | undefined;
let loadError = "";
const listeners = new Set<() => void>();

function fromRow(row: ItemRow): Item {
  return {
    id: row.id,
    barcodePrefix: row.barcode_prefix,
    partNo: row.part_no,
    productBarcode: row.product_barcode ?? "",
    partName: row.part_name,
    plan: row.plan,
    totalSet: row.total_set ?? row.total_qty ?? 0,
    lot: row.lot_no,
    slipNo: row.slip_no,
  };
}

function toRow(item: ItemInput) {
  return {
    part_no: item.partNo.trim(),
    product_barcode: item.productBarcode.trim(),
    part_name: item.partName.trim(),
    plan: item.plan.trim(),
    total_set: item.totalSet,
    lot_no: item.lot.trim(),
    slip_no: item.slipNo.trim(),
  };
}

function toLegacyRow(item: ItemInput) {
  const { total_set, ...rest } = toRow(item);
  return { ...rest, total_qty: total_set };
}

function toLegacyRowWithoutProductBarcode(item: ItemInput) {
  const { total_set, product_barcode: _productBarcode, ...rest } = toRow(item);
  void _productBarcode;
  return { ...rest, total_qty: total_set };
}

function toRowWithoutProductBarcode(item: ItemInput) {
  const { product_barcode: _productBarcode, ...row } = toRow(item);
  void _productBarcode;
  return row;
}

function isMissingProductBarcodeColumn(error: { code?: string; message?: string }) {
  return error.message?.toLowerCase().includes("product_barcode") ?? false;
}

function isMissingSetColumn(error: { code?: string; message?: string }) {
  const message = error.message?.toLowerCase() ?? "";
  return message.includes("total_set")
    || ((error.code === "42703" || error.code === "PGRST204") && !message.includes("product_barcode"));
}

function notify() {
  listeners.forEach((listener) => listener());
}

export function getItemsError() {
  return loadError;
}

export async function refreshItems() {
  if (loading) return loading;
  loading = (async () => {
    try {
      const initial = await createClient()
        .from("items")
        .select("id, barcode_prefix, part_no, product_barcode, part_name, plan, total_set, lot_no, slip_no")
        .order("created_at", { ascending: false });
      let data = initial.data as unknown as ItemRow[] | null;
      let error = initial.error;
      if (error && isMissingProductBarcodeColumn(error)) {
        const withoutProductBarcode = await createClient()
          .from("items")
          .select("id, barcode_prefix, part_no, part_name, plan, total_set, lot_no, slip_no")
          .order("created_at", { ascending: false });
        data = withoutProductBarcode.data as unknown as ItemRow[] | null;
        error = withoutProductBarcode.error;
      }
      if (error && isMissingSetColumn(error)) {
        const legacy = await createClient()
          .from("items")
          .select("id, barcode_prefix, part_no, part_name, plan, total_qty, lot_no, slip_no")
          .order("created_at", { ascending: false });
        data = legacy.data as unknown as ItemRow[] | null;
        error = legacy.error;
      }
      if (error) throw error;
      currentItems = (data as ItemRow[]).map(fromRow);
      loadError = "";
      loaded = true;
    } catch (error) {
      loadError = error instanceof Error ? error.message : "Gagal memuat data item dari Supabase.";
    } finally {
      loading = undefined;
      notify();
    }
  })();
  return loading;
}

export function subscribeItems(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined" && !loaded) void refreshItems();
  return () => listeners.delete(listener);
}

export function getItemsSnapshot() {
  return currentItems;
}

export function getServerItemsSnapshot() {
  return EMPTY_ITEMS;
}

export async function createItem(item: ItemInput) {
  try {
    let { error } = await createClient().from("items").insert(toRow(item));
    const productBarcodeColumnMissing = Boolean(error && isMissingProductBarcodeColumn(error));
    if (error && productBarcodeColumnMissing && !item.productBarcode.trim()) {
      ({ error } = await createClient().from("items").insert(toRowWithoutProductBarcode(item)));
    }
    if (error && isMissingSetColumn(error)) {
      const legacyRow = productBarcodeColumnMissing ? toLegacyRowWithoutProductBarcode(item) : toLegacyRow(item);
      ({ error } = await createClient().from("items").insert(legacyRow));
    }
    if (error && isMissingProductBarcodeColumn(error) && item.productBarcode.trim()) {
      return { ok: false as const, error: "Jalankan migrasi barcode produk di Supabase sebelum menyimpan barcode item." };
    }
    if (error) throw error;
    loaded = false;
    await refreshItems();
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Gagal menyimpan item." };
  }
}

export async function createItems(items: ItemInput[]) {
  try {
    let { error } = await createClient().from("items").insert(items.map(toRow));
    const productBarcodeColumnMissing = Boolean(error && isMissingProductBarcodeColumn(error));
    if (error && productBarcodeColumnMissing && items.every((item) => !item.productBarcode.trim())) {
      ({ error } = await createClient().from("items").insert(items.map(toRowWithoutProductBarcode)));
    }
    if (error && isMissingSetColumn(error)) {
      const legacyRows = productBarcodeColumnMissing
        ? items.map(toLegacyRowWithoutProductBarcode)
        : items.map(toLegacyRow);
      ({ error } = await createClient().from("items").insert(legacyRows));
    }
    if (error && isMissingProductBarcodeColumn(error)) {
      return { ok: false as const, error: "Jalankan migrasi barcode produk di Supabase sebelum mengimpor barcode item." };
    }
    if (error) throw error;
    loaded = false;
    await refreshItems();
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Gagal mengimpor item." };
  }
}

export async function updateItem(id: string, item: ItemInput) {
  try {
    let { error } = await createClient().from("items").update(toRow(item)).eq("id", id);
    const productBarcodeColumnMissing = Boolean(error && isMissingProductBarcodeColumn(error));
    if (error && productBarcodeColumnMissing && !item.productBarcode.trim()) {
      ({ error } = await createClient().from("items").update(toRowWithoutProductBarcode(item)).eq("id", id));
    }
    if (error && isMissingSetColumn(error)) {
      const legacyRow = productBarcodeColumnMissing ? toLegacyRowWithoutProductBarcode(item) : toLegacyRow(item);
      ({ error } = await createClient().from("items").update(legacyRow).eq("id", id));
    }
    if (error && isMissingProductBarcodeColumn(error) && item.productBarcode.trim()) {
      return { ok: false as const, error: "Jalankan migrasi barcode produk di Supabase sebelum menyimpan barcode item." };
    }
    if (error) throw error;
    loaded = false;
    await refreshItems();
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Gagal memperbarui item." };
  }
}

export async function deleteItem(id: string) {
  try {
    const { error } = await createClient().rpc("delete_item", { p_item_id: id });
    if (error) {
      if (error.code === "PGRST202" || error.message.toLowerCase().includes("delete_item")) {
        return { ok: false as const, error: "Migrasi Supabase untuk satuan set dan hapus item belum dijalankan." };
      }
      throw error;
    }
    loaded = false;
    await refreshItems();
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Gagal menghapus item." };
  }
}
