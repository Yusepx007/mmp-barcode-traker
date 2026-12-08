"use client";

import { useState, useSyncExternalStore } from "react";
import { createItem, createItems, deleteItem as deleteItemFromDb, getItemsSnapshot, getServerItemsSnapshot, subscribeItems, updateItem, type Item, type ItemInput } from "../../lib/items-store";
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  Save,
  Package,
  Hash,
  CheckCircle,
  AlertCircle,
  ChevronUp,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";

const EXCEL_HEADERS = ["Part No", "Nama Part", "Barcode Produk", "Plan", "Total Set", "No. Slip"];

type ImportProblem = { row: number; message: string };

function normalizedHeader(value: unknown) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function prepareImportedItems(rows: unknown[][], existing: Item[]) {
  const columns = {
    partNo: ["partno", "partnumber", "partnum", "itemno", "itemnumber", "kodepart", "nomorpart"],
    partName: ["namapart", "partname", "partdescription", "partdesc", "itemdescription", "description"],
    productBarcode: ["barcodeproduk", "barcodepart", "productbarcode", "itembarcode", "scanbarcode", "kodebarcode"],
    plan: ["plan", "plancode"],
    set: ["totalset", "totalsets", "set", "totalqtyset", "quantityset", "totalqtypcs", "totalqty", "totalquantity", "quantitypcs", "shipmentqty", "shippedqty", "shippingqty", "qtyshipped", "deliveryqty", "deliveryquantity", "totalshipmentqty", "qtypcs", "quantity", "qty", "pcs"],
    lot: ["lot", "lotno", "lotnumber", "kdlotnumber"],
    slip: ["slip", "slipno", "slipnumber", "slipnum"],
  };
  const headerIndex = rows.slice(0, 10).findIndex((row) => {
    const candidateHeader = row.map(normalizedHeader);
    return columns.partNo.some((name) => candidateHeader.includes(name))
      && columns.partName.some((name) => candidateHeader.includes(name))
      && columns.set.some((name) => candidateHeader.includes(name));
  });
  if (headerIndex < 0) {
    throw new Error("Kolom wajib belum dikenali. Gunakan template atau pastikan ada kolom Part No, Nama Part, dan Total Set.");
  }
  const header = rows[headerIndex].map(normalizedHeader);
  const findColumn = (names: string[]) => header.findIndex((value) => names.includes(value));
  const indices = {
    partNo: findColumn(columns.partNo), partName: findColumn(columns.partName),
    productBarcode: findColumn(columns.productBarcode), plan: findColumn(columns.plan), set: findColumn(columns.set),
    lot: findColumn(columns.lot), slip: findColumn(columns.slip),
  };
  if (indices.partNo < 0 || indices.partName < 0 || indices.set < 0) {
    throw new Error("Kolom wajib belum dikenali. Gunakan template atau pastikan ada kolom Part No, Nama Part, dan Total Set.");
  }

  const seen = new Set(existing.map((item) => item.partNo.replace(/\s/g, "").toUpperCase()));
  const seenProductBarcodes = new Set(existing.map((item) => item.productBarcode?.replace(/\s/g, "").toUpperCase()).filter(Boolean));
  const imported: ItemInput[] = [];
  const problems: ImportProblem[] = [];
  let duplicateCount = 0;
  rows.slice(headerIndex + 1).forEach((row, index) => {
    const rowNumber = headerIndex + index + 2;
    if (!row.some((cell) => String(cell ?? "").trim())) return;
    const partNo = String(row[indices.partNo] ?? "").trim();
    const partName = String(row[indices.partName] ?? "").trim();
    if (/^contoh\b/i.test(partNo)) return;
    if (!partNo && !partName) return;
    const setText = String(row[indices.set] ?? "").trim().replace(/,/g, "");
    const totalSet = Number(setText);
    if (!partNo || !partName || !Number.isInteger(totalSet) || totalSet < 1) {
      problems.push({ row: rowNumber, message: "Part No, Nama Part, dan jumlah set positif wajib diisi." });
      return;
    }
    const normalizedPartNo = partNo.replace(/\s/g, "").toUpperCase();
    const productBarcode = String(row[indices.productBarcode] ?? "").trim();
    const normalizedProductBarcode = productBarcode.replace(/\s/g, "").toUpperCase();
    if (seen.has(normalizedPartNo)) {
      duplicateCount++;
      return;
    }
    if (normalizedProductBarcode && seenProductBarcodes.has(normalizedProductBarcode)) {
      problems.push({ row: rowNumber, message: "Barcode Produk sudah terdaftar pada item lain." });
      return;
    }
    seen.add(normalizedPartNo);
    if (normalizedProductBarcode) seenProductBarcodes.add(normalizedProductBarcode);
    imported.push({
      partNo,
      partName,
      productBarcode,
      plan: String(row[indices.plan] ?? "").trim(),
      totalSet,
      lot: String(row[indices.lot] ?? "").trim(),
      slipNo: String(row[indices.slip] ?? "").trim(),
    });
  });
  if (imported.length > 1000) throw new Error("Maksimal impor 1.000 item per file. Bagi file menjadi beberapa bagian.");
  return { imported, problems, duplicateCount };
}

function ItemImportModal({
  existingItems,
  onClose,
  onImported,
}: {
  existingItems: Item[];
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const [fileName, setFileName] = useState("");
  const [prepared, setPrepared] = useState<ItemInput[]>([]);
  const [problems, setProblems] = useState<ImportProblem[]>([]);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const downloadTemplate = async () => {
    const XLSX = await import("xlsx");
    const workbook = XLSX.utils.book_new();
    const blankRows = Array.from({ length: 20 }, () => EXCEL_HEADERS.map(() => ""));
    const sheet = XLSX.utils.aoa_to_sheet([
      ["TEMPLATE DATA ITEM MMP"],
      ["Isi satu part per baris. Barcode Produk opsional; isi kode di bawah nomor part, bukan barcode jumlah. Atur kolom Barcode Produk ke format Text agar nol awal aman. Baris contoh akan dilewati saat impor."],
      [],
      EXCEL_HEADERS,
      ["CONTOH — HAPUS BARIS INI SEBELUM IMPOR", "PATCH R FR DOOR HINGE UP", "", "HPM 024WE", 60, "264210009467"],
      ...blankRows,
    ]);
    sheet["!merges"] = [
      XLSX.utils.decode_range("A1:F1"),
      XLSX.utils.decode_range("A2:F2"),
    ];
    sheet["!cols"] = [
      { wch: 24 },
      { wch: 34 },
      { wch: 25 },
      { wch: 18 },
      { wch: 14 },
      { wch: 20 },
    ];
    sheet["!rows"] = [{ hpt: 26 }, { hpt: 42 }, { hpt: 10 }, { hpt: 22 }];
    sheet["!autofilter"] = { ref: "A4:F25" };
    XLSX.utils.book_append_sheet(workbook, sheet, "Data Item");
    XLSX.writeFile(workbook, "template-data-item-mmp.xlsx");
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    setError("");
    setPrepared([]);
    setProblems([]);
    setDuplicateCount(0);
    if (file.size > 10 * 1024 * 1024) {
      setError("Ukuran file maksimal 10 MB.");
      return;
    }
    setBusy(true);
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error("File Excel tidak memiliki sheet yang bisa dibaca.");
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "", raw: true }) as unknown[][];
      const result = prepareImportedItems(rows, existingItems);
      setFileName(file.name);
      setPrepared(result.imported);
      setProblems(result.problems);
      setDuplicateCount(result.duplicateCount);
      if (!result.imported.length && !result.problems.length) setError("Tidak ada baris item baru untuk diimpor.");
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "File Excel gagal dibaca.");
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!prepared.length || busy) return;
    setBusy(true);
    setError("");
    const result = await createItems(prepared);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Item gagal diimpor.");
      return;
    }
    onImported(prepared.length);
  };

  return (
    <div role="presentation" onClick={(event) => event.target === event.currentTarget && !busy && onClose()} style={{ position: "fixed", inset: 0, zIndex: 210, background: "rgba(15,23,42,.5)", display: "grid", placeItems: "center", padding: 16 }}>
      <section role="dialog" aria-modal="true" aria-labelledby="import-title" style={{ width: "100%", maxWidth: 680, maxHeight: "90vh", overflowY: "auto", background: "white", borderRadius: 16, boxShadow: "0 24px 64px rgba(0,0,0,.25)", padding: 22 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16 }}>
          <div><h2 id="import-title" style={{ fontSize: 18, fontWeight: 800, color: "#0f172a" }}>Impor Data Item dari Excel</h2><p style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>Pilih file .xlsx atau .xls. Data dibaca di browser dan ditampilkan dulu sebelum disimpan.</p></div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Tutup" style={{ border: 0, borderRadius: 8, padding: 8, background: "#f1f5f9", color: "#64748b", cursor: "pointer" }}><X size={17} /></button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 14 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 13px", border: "1px solid #cbd5e1", borderRadius: 9, color: "#0E3B8F", fontSize: 13, fontWeight: 700, cursor: busy ? "wait" : "pointer" }}>
            <Upload size={15} /> Pilih Excel
            <input type="file" accept=".xlsx,.xls" disabled={busy} onChange={(event) => void handleFile(event.target.files?.[0])} style={{ display: "none" }} />
          </label>
          <button type="button" onClick={() => void downloadTemplate()} disabled={busy} style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 13px", border: "1px solid #cbd5e1", borderRadius: 9, color: "#475569", background: "white", fontSize: 13, fontWeight: 600, cursor: "pointer" }}><Download size={15} /> Download template</button>
          {fileName && <span style={{ color: "#64748b", fontSize: 12 }}>{fileName}</span>}
        </div>
        <div style={{ color: "#64748b", background: "#f8fafc", borderRadius: 9, padding: 12, fontSize: 12, lineHeight: 1.6, marginBottom: 14 }}>
          Kolom wajib: <b>Part No</b>, <b>Nama Part</b>, dan <b>Total Set</b>. Barcode Produk, Plan, dan No. Slip opsional. Isi barcode yang ada di bawah nomor part, bukan barcode jumlah pada label.
        </div>
        {(prepared.length > 0 || duplicateCount > 0 || problems.length > 0) && <div style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, color: "#334155", fontSize: 13, marginBottom: 8 }}><span><b>{prepared.length}</b> siap diimpor</span><span><b>{duplicateCount}</b> duplikat dilewati</span><span><b>{problems.length}</b> baris perlu diperbaiki</span></div>
          {prepared.length > 0 && <div style={{ maxHeight: 180, overflow: "auto", border: "1px solid #e2e8f0", borderRadius: 8 }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}><thead style={{ position: "sticky", top: 0, background: "#f8fafc" }}><tr>{["Part No", "Nama Part", "Barcode Produk", "Plan", "Set"].map((header) => <th key={header} style={{ textAlign: "left", padding: 8, color: "#64748b" }}>{header}</th>)}</tr></thead><tbody>{prepared.slice(0, 8).map((item, index) => <tr key={`${item.partNo}-${index}`} style={{ borderTop: "1px solid #f1f5f9" }}><td style={{ padding: 8 }}>{item.partNo}</td><td style={{ padding: 8 }}>{item.partName}</td><td style={{ padding: 8, fontFamily: "monospace" }}>{item.productBarcode || "—"}</td><td style={{ padding: 8 }}>{item.plan || "—"}</td><td style={{ padding: 8 }}>{item.totalSet}</td></tr>)}</tbody></table>{prepared.length > 8 && <div style={{ padding: 8, color: "#94a3b8", fontSize: 11 }}>dan {prepared.length - 8} item lainnya</div>}</div>}
          {problems.length > 0 && <div style={{ color: "#b91c1c", fontSize: 11, marginTop: 8 }}>{problems.slice(0, 5).map((problem) => <div key={problem.row}>Baris {problem.row}: {problem.message}</div>)}{problems.length > 5 && <div>dan {problems.length - 5} baris lainnya bermasalah</div>}</div>}
        </div>}
        {error && <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 10, fontSize: 12, marginBottom: 12 }}>{error}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" onClick={onClose} disabled={busy} style={{ padding: "10px 16px", border: "1px solid #cbd5e1", borderRadius: 8, background: "white", color: "#64748b", fontWeight: 600, cursor: "pointer" }}>Batal</button>
          <button type="button" onClick={() => void handleImport()} disabled={busy || prepared.length === 0} style={{ padding: "10px 16px", border: 0, borderRadius: 8, background: busy || !prepared.length ? "#94a3b8" : "#F28C00", color: "white", fontWeight: 700, cursor: busy || !prepared.length ? "not-allowed" : "pointer" }}>{busy ? "Memproses..." : `Impor ${prepared.length} Item`}</button>
        </div>
      </section>
    </div>
  );
}

const EMPTY_FORM: ItemInput = {
  partNo: "", partName: "", plan: "",
  productBarcode: "", totalSet: 30, lot: "", slipNo: "",
};

/* ------------------------------------------------------------------ */
/*  Form Modal                                                           */
/* ------------------------------------------------------------------ */
function ItemModal({
  item,
  onClose,
  onSave,
}: {
  item: ItemInput & Partial<Pick<Item, "id" | "barcodePrefix">>;
  onClose: () => void;
  onSave: (data: Omit<Item, "id" | "barcodePrefix">) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [form, setForm] = useState({ ...item });
  const [saveError, setSaveError] = useState("");
  const isEdit = !!item.id;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { id: _id, barcodePrefix: _prefix, ...rest } = form as Item;
    void _id;
    void _prefix;
    void onSave(rest).then((result) => setSaveError(result.ok ? "" : result.error ?? "Item gagal disimpan."));
  };

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 200,
        background: "rgba(0,0,0,0.45)", display: "flex",
        alignItems: "center", justifyContent: "center", padding: "20px",
      }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        style={{
          background: "white", borderRadius: "16px", width: "100%", maxWidth: "560px",
          boxShadow: "0 24px 64px rgba(0,0,0,0.25)", animation: "fadeIn 0.2s ease-out",
          maxHeight: "90vh", display: "flex", flexDirection: "column",
        }}
      >
        {/* Modal header */}
        <div style={{ padding: "20px 24px", borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <div>
            <h2 style={{ fontSize: "17px", fontWeight: 800, color: "#0f172a" }}>
              {isEdit ? "Edit Item" : "Tambah Item Baru"}
            </h2>
            <p style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
              {isEdit ? `Mengedit part ${item.partNo}` : "Data item disimpan untuk dipilih di halaman cetak barcode"}
            </p>
          </div>
          <button onClick={onClose} style={{ background: "#f1f5f9", border: "none", borderRadius: "8px", padding: "8px", cursor: "pointer", display: "flex" }}>
            <X size={18} color="#64748b" />
          </button>
        </div>

        {/* Modal body */}
        <form onSubmit={handleSubmit} style={{ padding: "24px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
            {/* Part No */}
            <div>
              <label>Part No. <span style={{ color: "#ef4444" }}>*</span></label>
              <div style={{ position: "relative" }}>
                <Hash size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                <input type="text" required value={form.partNo} onChange={e => setForm({ ...form, partNo: e.target.value })} placeholder="cth: HPM 034WE" style={{ paddingLeft: "32px" }} />
              </div>
            </div>

            {/* Plan */}
            <div>
              <label>Plan</label>
              <input type="text" value={form.plan} onChange={e => setForm({ ...form, plan: e.target.value })} placeholder="cth: HPM 034WE" />
            </div>

            {/* Part Name — full width */}
            <div style={{ gridColumn: "1 / -1" }}>
              <label>Nama Part <span style={{ color: "#ef4444" }}>*</span></label>
              <div style={{ position: "relative" }}>
                <Package size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                <input type="text" required value={form.partName} onChange={e => setForm({ ...form, partName: e.target.value })} placeholder="cth: PATCH R FR DOOR HINGE UP" style={{ paddingLeft: "32px" }} />
              </div>
            </div>

            <div style={{ gridColumn: "1 / -1" }}>
              <label>Barcode Produk</label>
              <input type="text" value={form.productBarcode ?? ""} onChange={e => setForm({ ...form, productBarcode: e.target.value })} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Scan atau isi kode di bawah nomor part" />
              <p style={{ color: "#64748b", fontSize: 11, lineHeight: 1.5, margin: "5px 0 0" }}>Pakai scanner fisik saat kolom ini aktif, atau masukkan hasil scan barcode part. Jangan masukkan barcode kecil di bawah angka jumlah. Jika memakai Excel, ubah kolom ini ke format Text agar nol di awal tidak hilang.</p>
            </div>

            {/* Total quantity */}
            <div>
              <label>Jumlah Set <span style={{ color: "#ef4444" }}>*</span></label>
              <input type="number" min={1} required value={form.totalSet} onChange={e => setForm({ ...form, totalSet: +e.target.value })} />
            </div>

            {/* Slip */}
            <div>
              <label>No. Slip</label>
              <input type="text" value={form.slipNo} onChange={e => setForm({ ...form, slipNo: e.target.value })} placeholder="cth: 264210009467" />
            </div>
            {/* Lot */}
            <div>
              <label>Lot No.</label>
              <input type="text" value={form.lot} onChange={e => setForm({ ...form, lot: e.target.value })} placeholder="cth: HPM 0220161300..." />
            </div>
          </div>

          {/* Summary */}
          {form.partNo && form.totalSet > 0 && (
            <div style={{ background: "#eff6ff", borderRadius: "10px", padding: "12px 14px", border: "1px solid #bfdbfe", display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle size={15} color="#0E3B8F" />
              <span style={{ fontSize: "13px", color: "#0E3B8F" }}>
                Total <strong>{form.totalSet} set</strong> untuk <strong>{form.partNo}</strong>. Jumlah box dipilih saat cetak barcode.
              </span>
            </div>
          )}

          {/* Actions */}
          {saveError && <p role="alert" style={{ color: "#dc2626", fontSize: "13px", margin: 0 }}>{saveError}</p>}
          <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", paddingTop: "4px" }}>
            <button type="button" onClick={onClose}
              style={{ background: "white", color: "#64748b", border: "1.5px solid #e2e8f0", borderRadius: "9px", padding: "10px 20px", fontSize: "14px", fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: "7px" }}>
              Batal
            </button>
            <button type="submit"
              style={{ background: "linear-gradient(135deg, #F28C00, #d97700)", color: "white", border: "none", borderRadius: "9px", padding: "10px 24px", fontSize: "14px", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "7px", boxShadow: "0 4px 14px rgba(242,140,0,0.3)" }}>
              <Save size={15} />
              {isEdit ? "Simpan Perubahan" : "Simpan Item"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Delete Confirm Modal                                                 */
/* ------------------------------------------------------------------ */
function DeleteModal({ item, onClose, onConfirm }: { item: Item; onClose: () => void; onConfirm: () => void }) {
  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: "white", borderRadius: "16px", width: "100%", maxWidth: "400px", padding: "28px", boxShadow: "0 24px 64px rgba(0,0,0,0.25)", animation: "fadeIn 0.2s ease-out" }}>
        <div style={{ width: "52px", height: "52px", borderRadius: "50%", background: "#fee2e2", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
          <AlertCircle size={26} color="#dc2626" />
        </div>
        <h2 style={{ fontSize: "17px", fontWeight: 800, color: "#0f172a", textAlign: "center", marginBottom: "8px" }}>Hapus Item?</h2>
        <p style={{ color: "#64748b", fontSize: "13px", textAlign: "center", marginBottom: "24px", lineHeight: 1.5 }}>
          Part <strong style={{ color: "#0f172a" }}>{item.partNo}</strong> ({item.partName}) akan dihapus beserta semua QR code-nya. Tindakan ini tidak dapat dibatalkan.
        </p>
        <div style={{ display: "flex", gap: "10px" }}>
          <button onClick={onClose} style={{ flex: 1, background: "white", color: "#64748b", border: "1.5px solid #e2e8f0", borderRadius: "9px", padding: "11px", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>Batal</button>
          <button onClick={onConfirm} style={{ flex: 1, background: "#dc2626", color: "white", border: "none", borderRadius: "9px", padding: "11px", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}>Ya, Hapus</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Page                                                            */
/* ------------------------------------------------------------------ */
export default function ItemsPage() {
  const items = useSyncExternalStore(subscribeItems, getItemsSnapshot, getServerItemsSnapshot);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editItem, setEditItem] = useState<Item | null>(null);
  const [deleteItem, setDeleteItem] = useState<Item | null>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [sortField, setSortField] = useState<keyof Item | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  /* Filtering + sorting */
  const filtered = items
    .filter(item =>
      item.partNo.toLowerCase().includes(search.toLowerCase()) ||
      item.productBarcode.toLowerCase().includes(search.toLowerCase()) ||
      item.partName.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      if (!sortField) return 0;
      const av = String(a[sortField]); const bv = String(b[sortField]);
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });

  const handleSort = (field: keyof Item) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 2500);
  };

  const handleSave = async (data: Omit<Item, "id" | "barcodePrefix">) => {
    const normalizedPartNo = data.partNo.replace(/\s/g, "").toUpperCase();
    const duplicate = items.some((item) => item.id !== editItem?.id && item.partNo.replace(/\s/g, "").toUpperCase() === normalizedPartNo);
    if (duplicate) return { ok: false, error: "Part No sudah terdaftar. Gunakan Part No yang berbeda agar barcode tidak tertukar." };
    const normalizedBarcode = data.productBarcode.replace(/\s/g, "").toUpperCase();
    const duplicateBarcode = normalizedBarcode && items.some((item) => item.id !== editItem?.id && item.productBarcode?.replace(/\s/g, "").toUpperCase() === normalizedBarcode);
    if (duplicateBarcode) return { ok: false, error: "Barcode Produk sudah terdaftar pada item lain." };
    const result = editItem ? await updateItem(editItem.id, data) : await createItem(data);
    if (!result.ok) return { ok: false, error: result.error };
    if (editItem) {
      showToast("Item berhasil diperbarui!");
    } else {
      showToast("Item berhasil ditambahkan ke daftar cetak.");
    }
    setModalOpen(false);
    setEditItem(null);
    return { ok: true };
  };

  const handleDelete = () => {
    if (!deleteItem) return;
    void deleteItemFromDb(deleteItem.id).then((result) => {
      if (!result.ok) {
        showToast(result.error ?? "Item gagal dihapus.", "error");
        return;
      }
      showToast(`Part ${deleteItem.partNo} berhasil dihapus.`);
      setDeleteItem(null);
    });
  };

  const SortIcon = ({ field }: { field: keyof Item }) => (
    sortField === field
      ? (sortDir === "asc" ? <ChevronUp size={12} /> : <ChevronDown size={12} />)
      : <ChevronUp size={12} style={{ opacity: 0.3 }} />
  );

  /* Summary stats */
  const totalSet = items.reduce((s, i) => s + i.totalSet, 0);

  return (
    <div style={{ padding: "24px", maxWidth: "1200px", animation: "fadeIn 0.3s ease-out" }}>
      {/* Toast */}
      {toast && (
        <div role={toast.type === "error" ? "alert" : "status"} style={{ position: "fixed", top: "20px", right: "20px", background: toast.type === "success" ? "#dcfce7" : "#fef2f2", border: `1.5px solid ${toast.type === "success" ? "#86efac" : "#fecaca"}`, borderRadius: "12px", padding: "12px 18px", display: "flex", alignItems: "center", gap: "8px", boxShadow: "0 8px 24px rgba(0,0,0,0.12)", zIndex: 1000, animation: "fadeIn 0.3s ease-out" }}>
          {toast.type === "success" ? <CheckCircle size={18} color="#16a34a" /> : <AlertCircle size={18} color="#dc2626" />}
          <span style={{ color: toast.type === "success" ? "#15803d" : "#b91c1c", fontWeight: 600, fontSize: "13px" }}>{toast.message}</span>
        </div>
      )}

      {/* Modals */}
      {modalOpen && (
        <ItemModal
          item={editItem ?? EMPTY_FORM}
          onClose={() => { setModalOpen(false); setEditItem(null); }}
          onSave={handleSave}
        />
      )}
      {importOpen && (
        <ItemImportModal
          existingItems={items}
          onClose={() => setImportOpen(false)}
          onImported={(count) => { setImportOpen(false); showToast(`${count} item berhasil diimpor.`); }}
        />
      )}
      {deleteItem && (
        <DeleteModal item={deleteItem} onClose={() => setDeleteItem(null)} onConfirm={handleDelete} />
      )}

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "20px" }}>
        <div>
          <h1 style={{ fontSize: "22px", fontWeight: 800, color: "#0f172a" }}>Data Item</h1>
          <p style={{ color: "#94a3b8", fontSize: "13px", marginTop: "2px" }}>
            Simpan data part dan total set. Jumlah box serta jadwal kirim diatur saat cetak barcode.
          </p>
        </div>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button type="button" onClick={() => setImportOpen(true)} style={{ background: "white", color: "#0E3B8F", border: "1px solid #cbd5e1", borderRadius: "10px", padding: "11px 14px", fontSize: "13px", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <FileSpreadsheet size={16} /> Impor Excel
          </button>
          <button type="button" onClick={() => { setEditItem(null); setModalOpen(true); }} style={{ background: "linear-gradient(135deg, #F28C00, #d97700)", color: "white", border: "none", borderRadius: "10px", padding: "11px 20px", fontSize: "14px", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "8px", boxShadow: "0 4px 14px rgba(242,140,0,0.3)", flexShrink: 0 }}>
            <Plus size={17} /> Tambah Item
          </button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px", marginBottom: "20px" }}>
        {[
          { label: "Total Item", value: String(items.length), color: "#0E3B8F" },
          { label: "Total Set", value: String(totalSet) + " set", color: "#a855f7" },
        ].map((s, i) => (
          <div key={i} style={{ background: "white", borderRadius: "12px", padding: "14px 16px", boxShadow: "0 1px 4px rgba(0,0,0,0.07)" }}>
            <div style={{ fontSize: "22px", fontWeight: 800, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Table card */}
      <div style={{ background: "white", borderRadius: "14px", boxShadow: "0 1px 4px rgba(0,0,0,0.07)", overflow: "hidden" }}>
        {/* Toolbar */}
        <div style={{ padding: "14px 20px", borderBottom: "1px solid #f1f5f9", display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ position: "relative", flex: "1 1 200px", minWidth: "200px" }}>
            <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input type="text" placeholder="Cari part no atau nama part..." value={search} onChange={e => setSearch(e.target.value)}
              style={{ paddingLeft: "32px", fontSize: "13px", background: "#f8fafc" }} />
          </div>
          <div style={{ marginLeft: "auto", color: "#94a3b8", fontSize: "12px" }}>
            {filtered.length} dari {items.length} item
          </div>
        </div>

        {/* Table */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "#f8fafc" }}>
                {[
                  { key: "partNo",    label: "Part No" },
                  { key: "partName",  label: "Nama Part" },
                  { key: "plan",      label: "Plan" },
                  { key: "totalSet", label: "Total Set" },
                ].map(col => (
                  <th
                    key={col.key}
                    onClick={() => handleSort(col.key as keyof Item)}
                    style={{ padding: "10px 14px", textAlign: "left", fontSize: "11px", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.4px", whiteSpace: "nowrap", cursor: "pointer", userSelect: "none" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      {col.label}
                      <SortIcon field={col.key as keyof Item} />
                    </div>
                  </th>
                ))}
                <th style={{ padding: "10px 14px", textAlign: "right", fontSize: "11px", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.4px" }}>
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: "48px", textAlign: "center", color: "#94a3b8" }}>
                    <Package size={36} color="#e2e8f0" style={{ margin: "0 auto 10px", display: "block" }} />
                    Tidak ada item ditemukan
                  </td>
                </tr>
              ) : filtered.map((item) => (
                <tr
                  key={item.id}
                  style={{ borderTop: "1px solid #f1f5f9", transition: "background 0.1s" }}
                  onMouseOver={e => (e.currentTarget.style.background = "#fafbff")}
                  onMouseOut={e => (e.currentTarget.style.background = "transparent")}
                >
                  {/* Part No */}
                  <td style={{ padding: "12px 14px" }}>
                    <span style={{ fontWeight: 800, fontSize: "13px", color: "#0E3B8F", fontFamily: "monospace" }}>
                      {item.partNo}
                    </span>
                    <div title={item.productBarcode || "Barcode produk belum didaftarkan"} style={{ marginTop: 4, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 10, color: item.productBarcode ? "#64748b" : "#b45309", fontFamily: item.productBarcode ? "monospace" : "inherit" }}>
                      {item.productBarcode ? `Barcode: ${item.productBarcode}` : "Barcode produk belum didaftarkan"}
                    </div>
                  </td>

                  {/* Part Name */}
                  <td style={{ padding: "12px 14px", maxWidth: "200px" }}>
                    <div style={{ fontSize: "13px", color: "#1e293b", fontWeight: 500, lineHeight: 1.3 }}>
                      {item.partName}
                    </div>
                  </td>

                  {/* Plan */}
                  <td style={{ padding: "12px 14px", fontSize: "13px", color: "#64748b", fontFamily: "monospace" }}>
                    {item.plan || "—"}
                  </td>

                  {/* Total quantity */}
                  <td style={{ padding: "12px 14px", fontSize: "13px", color: "#1e293b", fontWeight: 600 }}>
                    {item.totalSet} set
                  </td>

                  {/* Actions */}
                  <td style={{ padding: "12px 14px" }}>
                    <div style={{ display: "flex", gap: "6px", justifyContent: "flex-end" }}>
                      <button
                        onClick={() => { setEditItem(item); setModalOpen(true); }}
                        title="Edit"
                        style={{ width: "32px", height: "32px", borderRadius: "8px", background: "#eff6ff", border: "1px solid #bfdbfe", color: "#0E3B8F", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.15s" }}
                        onMouseOver={e => { (e.currentTarget as HTMLButtonElement).style.background = "#dbeafe"; }}
                        onMouseOut={e => { (e.currentTarget as HTMLButtonElement).style.background = "#eff6ff"; }}
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        onClick={() => setDeleteItem(item)}
                        title="Hapus"
                        style={{ width: "32px", height: "32px", borderRadius: "8px", background: "#fff1f2", border: "1px solid #fecdd3", color: "#dc2626", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.15s" }}
                        onMouseOver={e => { (e.currentTarget as HTMLButtonElement).style.background = "#fee2e2"; }}
                        onMouseOut={e => { (e.currentTarget as HTMLButtonElement).style.background = "#fff1f2"; }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Table footer */}
        <div style={{ padding: "12px 20px", borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fafbff" }}>
          <span style={{ fontSize: "12px", color: "#94a3b8" }}>
            Menampilkan {filtered.length} item · Total {totalSet} set
          </span>
          <button
            onClick={() => { setEditItem(null); setModalOpen(true); }}
            style={{ background: "white", color: "#0E3B8F", border: "1.5px solid #0E3B8F", borderRadius: "8px", padding: "7px 14px", fontSize: "13px", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "6px" }}
          >
            <Plus size={14} /> Tambah Item
          </button>
        </div>
      </div>
    </div>
  );
}
