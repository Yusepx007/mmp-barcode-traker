"use client";

import { useState, useSyncExternalStore } from "react";
import { createItem, deleteItem as deleteItemFromDb, getItemsSnapshot, getServerItemsSnapshot, subscribeItems, updateItem, type Item, type ItemInput } from "../../lib/items-store";
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  Save,
  Package,
  Hash,
  Layers,
  CheckCircle,
  AlertCircle,
  ChevronUp,
  ChevronDown,
} from "lucide-react";

const EMPTY_FORM: ItemInput = {
  partNo: "", partName: "", plan: "",
  qtyPerBox: 30, boxCount: 1, lot: "", slipNo: "", deliveryDate: "",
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

            {/* Qty per Box */}
            <div>
              <label>Qty per Box (pcs)</label>
              <div style={{ position: "relative" }}>
                <Layers size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                <input type="number" min={1} required value={form.qtyPerBox} onChange={e => setForm({ ...form, qtyPerBox: +e.target.value })} style={{ paddingLeft: "32px" }} />
              </div>
            </div>

            {/* Box Count */}
            <div>
              <label>Jumlah Box</label>
              <input type="number" min={1} required value={form.boxCount} onChange={e => setForm({ ...form, boxCount: +e.target.value })} />
            </div>

            {/* Slip and delivery schedule */}
            <div>
              <label>No. Slip</label>
              <input type="text" value={form.slipNo} onChange={e => setForm({ ...form, slipNo: e.target.value })} placeholder="cth: 264210009467" />
            </div>
            <div>
              <label>Jadwal Kirim</label>
              <input type="datetime-local" value={form.deliveryDate} onChange={e => setForm({ ...form, deliveryDate: e.target.value })} />
            </div>
            {/* Lot */}
            <div>
              <label>Lot No.</label>
              <input type="text" value={form.lot} onChange={e => setForm({ ...form, lot: e.target.value })} placeholder="cth: HPM 0220161300..." />
            </div>
          </div>

          {/* Summary */}
          {form.partNo && form.boxCount > 0 && (
            <div style={{ background: "#eff6ff", borderRadius: "10px", padding: "12px 14px", border: "1px solid #bfdbfe", display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle size={15} color="#0E3B8F" />
              <span style={{ fontSize: "13px", color: "#0E3B8F" }}>
                Tersedia <strong>{form.boxCount} barcode box</strong> untuk dicetak bagi{" "}
                <strong>{form.partNo}</strong> — total <strong>{form.qtyPerBox * form.boxCount} pcs</strong>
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
  const [editItem, setEditItem] = useState<Item | null>(null);
  const [deleteItem, setDeleteItem] = useState<Item | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sortField, setSortField] = useState<keyof Item | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  /* Filtering + sorting */
  const filtered = items
    .filter(item =>
      item.partNo.toLowerCase().includes(search.toLowerCase()) ||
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

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const handleSave = async (data: Omit<Item, "id" | "barcodePrefix">) => {
    const normalizedPartNo = data.partNo.replace(/\s/g, "").toUpperCase();
    const duplicate = items.some((item) => item.id !== editItem?.id && item.partNo.replace(/\s/g, "").toUpperCase() === normalizedPartNo);
    if (duplicate) return { ok: false, error: "Part No sudah terdaftar. Gunakan Part No yang berbeda agar barcode tidak tertukar." };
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
        showToast("Item memiliki barcode atau tidak dapat dihapus.");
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
  const totalBox = items.reduce((s, i) => s + i.boxCount, 0);
  const totalQty = items.reduce((s, i) => s + i.qtyPerBox * i.boxCount, 0);

  return (
    <div style={{ padding: "24px", maxWidth: "1200px", animation: "fadeIn 0.3s ease-out" }}>
      {/* Toast */}
      {toast && (
        <div style={{ position: "fixed", top: "20px", right: "20px", background: "#dcfce7", border: "1.5px solid #86efac", borderRadius: "12px", padding: "12px 18px", display: "flex", alignItems: "center", gap: "8px", boxShadow: "0 8px 24px rgba(0,0,0,0.12)", zIndex: 1000, animation: "fadeIn 0.3s ease-out" }}>
          <CheckCircle size={18} color="#16a34a" />
          <span style={{ color: "#15803d", fontWeight: 600, fontSize: "13px" }}>{toast}</span>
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
      {deleteItem && (
        <DeleteModal item={deleteItem} onClose={() => setDeleteItem(null)} onConfirm={handleDelete} />
      )}

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "20px" }}>
        <div>
          <h1 style={{ fontSize: "22px", fontWeight: 800, color: "#0f172a" }}>Data Item & Jadwal</h1>
          <p style={{ color: "#94a3b8", fontSize: "13px", marginTop: "2px" }}>
            Kelola semua item pengiriman — QR code dibuat otomatis
          </p>
        </div>
        <button
          onClick={() => { setEditItem(null); setModalOpen(true); }}
          style={{ background: "linear-gradient(135deg, #F28C00, #d97700)", color: "white", border: "none", borderRadius: "10px", padding: "11px 20px", fontSize: "14px", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: "8px", boxShadow: "0 4px 14px rgba(242,140,0,0.3)", flexShrink: 0 }}
        >
          <Plus size={17} /> Tambah Item
        </button>
      </div>

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px", marginBottom: "20px" }}>
        {[
          { label: "Total Item", value: String(items.length), color: "#0E3B8F" },
          { label: "Total Box", value: String(totalBox), color: "#F28C00" },
          { label: "Total Qty", value: String(totalQty) + " pcs", color: "#a855f7" },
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
                  { key: "qtyPerBox", label: "Qty/Box" },
                  { key: "boxCount",  label: "Jml Box" },
                  { key: "lot",       label: "Lot No." },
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
                  <td colSpan={7} style={{ padding: "48px", textAlign: "center", color: "#94a3b8" }}>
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

                  {/* Qty per box */}
                  <td style={{ padding: "12px 14px", fontSize: "13px", color: "#1e293b", fontWeight: 600 }}>
                    {item.qtyPerBox} pcs
                  </td>

                  {/* Box count */}
                  <td style={{ padding: "12px 14px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      <span style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>{item.boxCount}</span>
                      <span style={{ fontSize: "10px", color: "#94a3b8" }}>{item.qtyPerBox * item.boxCount} pcs</span>
                    </div>
                  </td>

                  {/* Lot */}
                  <td style={{ padding: "12px 14px", fontSize: "11px", color: "#64748b", fontFamily: "monospace", maxWidth: "160px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.lot || "—"}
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
            Menampilkan {filtered.length} item · Total {totalBox} box · {totalQty} pcs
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
