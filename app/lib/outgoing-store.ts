export interface OutgoingRecord {
  code: string;
  partNo: string;
  partName: string;
  destination: string;
  qty: number;
  boxNumber: number;
  scannedAt: string;
}

export const OUTGOING_STORAGE_KEY = "mmp-barcode-outgoing";

let records: OutgoingRecord[] = [];
let initialized = false;
const listeners = new Set<() => void>();
const emptyRecords: OutgoingRecord[] = [];

function readStorage() {
  if (initialized) return;
  initialized = true;
  if (typeof window === "undefined") return;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(OUTGOING_STORAGE_KEY) ?? "[]");
    if (Array.isArray(parsed)) records = parsed as OutgoingRecord[];
  } catch {
    records = [];
  }
}

function handleStorage(event: StorageEvent) {
  if (event.key !== OUTGOING_STORAGE_KEY) return;
  try {
    records = event.newValue ? JSON.parse(event.newValue) as OutgoingRecord[] : [];
  } catch {
    records = [];
  }
  listeners.forEach((listener) => listener());
}

export function subscribeOutgoing(listener: () => void) {
  readStorage();
  listeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", handleStorage);
  };
}

export function getOutgoingSnapshot() {
  readStorage();
  return records;
}

export function getServerOutgoingSnapshot() {
  return emptyRecords;
}

export function addOutgoing(record: OutgoingRecord) {
  readStorage();
  if (records.some((item) => item.code.replace(/\s/g, "").toUpperCase() === record.code.replace(/\s/g, "").toUpperCase())) return false;
  records = [record, ...records];
  if (typeof window !== "undefined") window.localStorage.setItem(OUTGOING_STORAGE_KEY, JSON.stringify(records));
  listeners.forEach((listener) => listener());
  return true;
}

export function recordOutgoing(record: OutgoingRecord) {
  const saved = addOutgoing(record);
  if (saved && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("mmp-barcode-outgoing", { detail: record }));
    const channel = new BroadcastChannel("mmp-barcode-outgoing");
    channel.postMessage(record);
    channel.close();
  }
  return saved;
}

export function removeOutgoing(code: string) {
  readStorage();
  records = records.filter((item) => item.code !== code);
  if (typeof window !== "undefined") window.localStorage.setItem(OUTGOING_STORAGE_KEY, JSON.stringify(records));
  listeners.forEach((listener) => listener());
}
