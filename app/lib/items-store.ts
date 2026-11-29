export interface Item {
  id: string;
  partNo: string;
  partName: string;
  plan: string;
  qtyPerBox: number;
  boxCount: number;
  lot: string;
  slipNo: string;
  deliveryDate: string;
}

export const ITEM_STORAGE_KEY = "mmp-barcode-items";

export const INITIAL_ITEMS: Item[] = [
  { id: "1", partNo: "HPM 034WE", partName: "PATCH R FR DOOR HINGE UP", plan: "HPM 034WE", qtyPerBox: 30, boxCount: 180, lot: "HPM 022016130009570", slipNo: "", deliveryDate: "" },
  { id: "2", partNo: "HPM 035WE", partName: "PATCH L FR DOOR HINGE UP", plan: "HPM 035WE", qtyPerBox: 30, boxCount: 120, lot: "HPM 022016130009571", slipNo: "", deliveryDate: "" },
  { id: "3", partNo: "HPM 102", partName: "INNER RR DOOR PANEL RH", plan: "HPM 102", qtyPerBox: 20, boxCount: 60, lot: "HPM 022016130009572", slipNo: "", deliveryDate: "" },
  { id: "4", partNo: "HPM 203", partName: "OUTER SIDE PANEL LH", plan: "HPM 203", qtyPerBox: 24, boxCount: 90, lot: "HPM 022016130009573", slipNo: "", deliveryDate: "" },
  { id: "5", partNo: "HPM 304", partName: "REINF SIDE SILL OUTER RH", plan: "HPM 304", qtyPerBox: 15, boxCount: 45, lot: "HPM 022016130009569", slipNo: "", deliveryDate: "" },
];

let currentItems = INITIAL_ITEMS;
let initialized = false;
const listeners = new Set<() => void>();

function readItemsFromStorage() {
  if (initialized) return;
  initialized = true;
  if (typeof window === "undefined") return;

  try {
    const stored = window.localStorage.getItem(ITEM_STORAGE_KEY);
    if (!stored) return;
    const parsed: unknown = JSON.parse(stored);
    if (Array.isArray(parsed) && parsed.every((item) =>
      item && typeof item.id === "string" && typeof item.partNo === "string" &&
      typeof item.partName === "string" &&
      Number.isFinite(item.qtyPerBox) && Number.isFinite(item.boxCount)
    )) {
      currentItems = (parsed as Array<Item & { destination?: string }>).map((item) => ({ id: item.id, partNo: item.partNo, partName: item.partName, plan: item.plan, qtyPerBox: item.qtyPerBox, boxCount: item.boxCount, lot: item.lot, slipNo: item.slipNo ?? "", deliveryDate: item.deliveryDate ?? "" }));
    }
  } catch {
    window.localStorage.removeItem(ITEM_STORAGE_KEY);
  }
}

function handleStorage(event: StorageEvent) {
  if (event.key !== ITEM_STORAGE_KEY) return;
  try {
    const parsed: unknown = event.newValue ? JSON.parse(event.newValue) : INITIAL_ITEMS;
    if (Array.isArray(parsed)) currentItems = (parsed as Array<Item & { destination?: string }>).map((item) => ({ id: item.id, partNo: item.partNo, partName: item.partName, plan: item.plan, qtyPerBox: item.qtyPerBox, boxCount: item.boxCount, lot: item.lot, slipNo: item.slipNo ?? "", deliveryDate: item.deliveryDate ?? "" }));
  } catch {
    currentItems = INITIAL_ITEMS;
  }
  listeners.forEach((listener) => listener());
}

export function subscribeItems(listener: () => void) {
  readItemsFromStorage();
  listeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", handleStorage);
  };
}

export function getItemsSnapshot() {
  readItemsFromStorage();
  return currentItems;
}

export function getServerItemsSnapshot() {
  return INITIAL_ITEMS;
}

export function updateItems(next: Item[] | ((previous: Item[]) => Item[])) {
  readItemsFromStorage();
  currentItems = typeof next === "function" ? next(currentItems) : next;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(ITEM_STORAGE_KEY, JSON.stringify(currentItems));
  }
  listeners.forEach((listener) => listener());
}
