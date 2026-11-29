import { createClient } from "./supabase/client";

export interface OutgoingRecord {
  id: string;
  code: string;
  partNo: string;
  partName: string;
  destination: string;
  qty: number;
  boxNumber: number;
  scannedAt: string;
}

type OutgoingRow = {
  barcode_code: string;
  scanned_at: string;
  barcodes: {
    part_no: string;
    part_name: string;
    destination: string;
    qty: number;
    box_number: number;
  };
};

const EMPTY_RECORDS: OutgoingRecord[] = [];
let records = EMPTY_RECORDS;
let loaded = false;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();

export async function refreshOutgoing() {
  if (loading) return loading;
  loading = (async () => {
    try {
      const { data, error } = await createClient()
        .from("outgoing_scans")
        .select("id, barcode_code, scanned_at, barcodes!inner(part_no, part_name, destination, qty, box_number)")
        .order("scanned_at", { ascending: false });
      if (error) throw error;
      records = ((data ?? []) as unknown as (OutgoingRow & { id: string })[]).map((row) => ({
        id: row.id,
        code: row.barcode_code,
        partNo: row.barcodes.part_no,
        partName: row.barcodes.part_name,
        destination: row.barcodes.destination,
        qty: row.barcodes.qty,
        boxNumber: row.barcodes.box_number,
        scannedAt: row.scanned_at,
      }));
      loaded = true;
    } catch {
      records = EMPTY_RECORDS;
    } finally {
      loading = undefined;
      listeners.forEach((listener) => listener());
    }
  })();
  return loading;
}

export function subscribeOutgoing(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined" && !loaded) void refreshOutgoing();
  return () => listeners.delete(listener);
}

export function getOutgoingSnapshot() {
  return records;
}

export function getServerOutgoingSnapshot() {
  return EMPTY_RECORDS;
}

export async function recordOutgoing(code: string) {
  const { data, error } = await createClient().rpc("scan_outgoing", { p_barcode_code: code });
  if (error) return { ok: false as const, error: error.message };
  loaded = false;
  await refreshOutgoing();
  return { ok: true as const, barcode: data };
}
