import { createClient } from "./supabase/client";

export interface Item {
  id: string;
  barcodePrefix: string;
  partNo: string;
  partName: string;
  plan: string;
  qtyPerBox: number;
  boxCount: number;
  lot: string;
  slipNo: string;
  deliveryDate: string;
}

export type ItemInput = Omit<Item, "id" | "barcodePrefix">;

type ItemRow = {
  id: string;
  barcode_prefix: string;
  part_no: string;
  part_name: string;
  plan: string;
  qty_per_box: number;
  box_count: number;
  lot_no: string;
  slip_no: string;
  delivery_at: string | null;
};

const EMPTY_ITEMS: Item[] = [];
let currentItems: Item[] = EMPTY_ITEMS;
let loaded = false;
let loading: Promise<void> | undefined;
let loadError = "";
const listeners = new Set<() => void>();

function fromRow(row: ItemRow): Item {
  const deliveryDate = row.delivery_at ? new Date(row.delivery_at) : null;
  return {
    id: row.id,
    barcodePrefix: row.barcode_prefix,
    partNo: row.part_no,
    partName: row.part_name,
    plan: row.plan,
    qtyPerBox: row.qty_per_box,
    boxCount: row.box_count,
    lot: row.lot_no,
    slipNo: row.slip_no,
    deliveryDate: deliveryDate
      ? new Date(deliveryDate.getTime() - deliveryDate.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
      : "",
  };
}

function toRow(item: ItemInput) {
  return {
    part_no: item.partNo.trim(),
    part_name: item.partName.trim(),
    plan: item.plan.trim(),
    qty_per_box: item.qtyPerBox,
    box_count: item.boxCount,
    lot_no: item.lot.trim(),
    slip_no: item.slipNo.trim(),
    delivery_at: item.deliveryDate ? new Date(item.deliveryDate).toISOString() : null,
  };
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
      const { data, error } = await createClient()
        .from("items")
        .select("id, barcode_prefix, part_no, part_name, plan, qty_per_box, box_count, lot_no, slip_no, delivery_at")
        .order("created_at", { ascending: false });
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
    const { error } = await createClient().from("items").insert(toRow(item));
    if (error) throw error;
    loaded = false;
    await refreshItems();
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Gagal menyimpan item." };
  }
}

export async function updateItem(id: string, item: ItemInput) {
  try {
    const { error } = await createClient().from("items").update(toRow(item)).eq("id", id);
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
    const { error } = await createClient().from("items").delete().eq("id", id);
    if (error) throw error;
    loaded = false;
    await refreshItems();
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Gagal menghapus item." };
  }
}
