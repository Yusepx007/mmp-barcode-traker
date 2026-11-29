"use client";

import { useState, useCallback, useEffect, useSyncExternalStore } from "react";
import { getItemsSnapshot, getServerItemsSnapshot, subscribeItems } from "../../lib/items-store";
import QRCodeLib from "qrcode";
import { QRCodeSVG } from "qrcode.react";
import { createClient } from "../../lib/supabase/client";
import {
  Printer, Search,
  Package, FileText, Settings2,
} from "lucide-react";

interface Part {
  id: string;
  barcodePrefix: string;
  partNo: string;
  partName: string;
  plan: string;
  destination: string;
  qty: number;
  lot: string;
  slipNo: string;
}



type PerPage = 6 | 9 | 10 | 12;
type LabelSize = "A4" | "A5";

interface LabelSettings {
  labelSize: LabelSize;
  perPage: PerPage;
  labelCount: number;
}

/* ------------------------------------------------------------------ */
/*  Generate real QR SVG via qrcode                                      */
/* ------------------------------------------------------------------ */
async function makeQRSvg(text: string): Promise<string> {
  return QRCodeLib.toString(text, {
    type: "svg",
    color: { dark: "#0E3B8F", light: "#ffffff" },
    margin: 0,
    width: 120,
    errorCorrectionLevel: "M",
  });
}

/* ------------------------------------------------------------------ */
/*  Label dimensions helper                                              */
/* ------------------------------------------------------------------ */
function labelDims(perPage: PerPage, labelSize: LabelSize = "A4") {
  if (labelSize === "A5") {
    switch (perPage) {
      case 6:  return { cols: 2, rows: 3, h: "57mm", qr: "34mm", fs: "7pt" };
      case 9:  return { cols: 3, rows: 3, h: "57mm", qr: "30mm", fs: "6pt" };
      case 10: return { cols: 2, rows: 5, h: "34mm", qr: "20mm", fs: "5.5pt" };
      case 12: return { cols: 2, rows: 6, h: "28mm", qr: "16mm", fs: "5pt" };
    }
  }
  // A4 usable area with 8mm margins: 194mm × 281mm.
  switch (perPage) {
    case 6:  return { cols: 2, rows: 3, h: "88mm", qr: "52mm", fs: "7.5pt" };
    case 9:  return { cols: 3, rows: 3, h: "88mm", qr: "42mm", fs: "6.5pt" };
    case 10: return { cols: 2, rows: 5, h: "52mm", qr: "30mm", fs: "6pt" };
    case 12: return { cols: 2, rows: 6, h: "43mm", qr: "24mm", fs: "5.5pt" };
  }
}

/* ------------------------------------------------------------------ */
/*  Build print HTML — box labels only, no pallet page                   */
/* ------------------------------------------------------------------ */
function trackingUrl(code: string): string {
  return `${window.location.origin}/b/${encodeURIComponent(code)}`;
}

function toDateTimeInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

async function buildPrintHTML(part: Part, settings: LabelSettings, codes: string[]): Promise<string> {
  const { cols, rows, h, qr, fs } = labelDims(settings.perPage, settings.labelSize);
  if (settings.labelCount < 1 || settings.labelCount > part.qty) {
    throw new Error("Jumlah box harus antara 1 dan total pcs.");
  }

  // Each box needs its own QR so its scan code matches the printed code.
  const qrCache = await Promise.all(
    Array.from({ length: settings.labelCount }, (_, index) =>
      makeQRSvg(trackingUrl(codes[index]))
    )
  );

  const makeLabel = (index: number): string => {
    const svg = qrCache[index] ?? "";
    return `
<div class="label">
  <div class="pt">PT MITRA METAL PERKASA</div>
  <div class="item">${part.partName}</div>
  <div class="qr">${svg}</div>
  <div class="code">${codes[index]}</div>
</div>`;
  };

  let pages = "";
  let boxIdx = 0;
  let pageNum = 0;
  const totalPages = Math.ceil(settings.labelCount / settings.perPage);

  while (boxIdx < settings.labelCount) {
    pageNum++;
    const cells: string[] = [];
    for (let i = 0; i < settings.perPage && boxIdx < settings.labelCount; i++, boxIdx++) {
      cells.push(makeLabel(boxIdx));
    }
    // Pad with empty cells so grid stays intact
    while (cells.length < settings.perPage) {
      cells.push(`<div class="label label-empty"></div>`);
    }
    pages += `
<div class="print-page">
  <div class="page-hdr">
    <span><b>PT MITRA METAL PERKASA</b> · ${part.partNo} · ${part.partName}</span>
    <span>Hal. ${pageNum} / ${totalPages}</span>
  </div>
  <div class="grid" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr);">
    ${cells.join("")}
  </div>
</div>`;
  }

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>${part.partNo} — ${settings.labelCount} Label</title>
<style>
  @page {
    size: ${settings.labelSize} portrait;
    margin: 8mm;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { background: white; }

  .print-page {
    page-break-after: always; break-after: page;
    display: flex; flex-direction: column;
    height: ${settings.labelSize === "A4" ? "281mm" : "194mm"};
    min-height: 0;
    overflow: hidden;
  }
  .print-page:last-of-type { page-break-after: avoid; break-after: avoid; }

  .page-hdr {
    display: flex; justify-content: space-between; align-items: center;
    font-size: 5.5pt; color: #64748b;
    padding-bottom: 2.5mm; border-bottom: 0.4pt solid #cbd5e1; margin-bottom: 2.5mm;
  }
  .page-hdr b { color: #0E3B8F; }

  .grid {
    display: grid;
    gap: 2mm;
    flex: 1;
  }

  /* ---- Sticker label ---- */
  .label {
    border: 1pt solid #0E3B8F;
    border-radius: 2.5mm;
    padding: 1.5mm 2mm;
    display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    gap: 0.8mm;
    background: white;
    break-inside: avoid; page-break-inside: avoid;
    height: ${h};
    overflow: hidden;
  }
  .label-empty { border-color: transparent !important; }

  .pt {
    font-size: ${fs};
    font-weight: 800;
    color: #0E3B8F;
    text-align: center;
    letter-spacing: 0.2pt;
    white-space: nowrap;
  }

  .item {
    font-size: calc(${fs} - 0.5pt);
    font-weight: 600;
    color: #475569;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .qr { display: flex; align-items: center; justify-content: center; }
  .qr svg { width: ${qr} !important; height: ${qr} !important; display: block; }
  .code { font-size: ${fs}; font-weight: 900; color: #0E3B8F; font-family: "Courier New", monospace; white-space: nowrap; letter-spacing: -0.3pt; }

</style>
</head>
<body>
${pages}
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/*  Label preview card (screen only)                                     */
/* ------------------------------------------------------------------ */
function LabelPreviewCard({ part, boxNum, pcs }: { part: Part; boxNum: number; pcs: number }) {
  const code = `${part.barcodePrefix}${String(boxNum).padStart(4, "0")}`;
  return (
    <div style={{ border: "1.5px solid #0E3B8F", borderRadius: "8px", padding: "8px", background: "white", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px" }}>
      <div style={{ fontSize: "7px", fontWeight: 800, color: "#0E3B8F", letterSpacing: "0.3px" }}>
        PT MITRA METAL PERKASA
      </div>
      <div style={{ fontSize: "7px", fontWeight: 600, color: "#475569", textAlign: "center", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {part.partName}
      </div>
      <div style={{ fontSize: "7px", color: "#64748b" }}>{pcs} pcs · Box {boxNum}</div>
      <div style={{ width: "52px", height: "52px", border: "1px solid #e2e8f0", borderRadius: "4px", display: "flex", alignItems: "center", justifyContent: "center", background: "#f8fafc" }}>
        <QRCodeSVG value={trackingUrl(code)} size={36} fgColor="#0E3B8F" />
      </div>
      <div style={{ fontSize: "8px", fontWeight: 900, color: "#0E3B8F", fontFamily: "monospace" }}>{code}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Page                                                            */
/* ------------------------------------------------------------------ */
export default function PrintPage() {
  const storedItems = useSyncExternalStore(subscribeItems, getItemsSnapshot, getServerItemsSnapshot);
  const partList: Part[] = storedItems.map((item) => ({
    id: item.id,
    barcodePrefix: item.barcodePrefix,
    partNo: item.partNo,
    partName: item.partName,
    plan: item.plan,
    destination: "",
    qty: item.totalQty,
    lot: item.lot,
    slipNo: item.slipNo,
  }));
  const [selectedPart, setSelectedPart] = useState<Part | null>(null);
  const [printDestination, setPrintDestination] = useState("");
  const [printSchedule, setPrintSchedule] = useState("");
  const [batchExists, setBatchExists] = useState(false);
  const [scheduleLocked, setScheduleLocked] = useState(false);
  const [search, setSearch] = useState("");
  const [settings, setSettings] = useState<LabelSettings>({ labelSize: "A4", perPage: 10, labelCount: 1 });
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState("");

  const filtered = partList.filter(p =>
    p.partNo.toLowerCase().includes(search.toLowerCase()) ||
    p.partName.toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    if (!selectedPart) return;
    let active = true;
    void createClient()
      .from("barcodes")
      .select("total_box, destination, delivery_at")
      .eq("item_id", selectedPart.id)
      .order("box_number", { ascending: true })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setBatchExists(true);
        setScheduleLocked(Boolean(data.delivery_at));
        setPrintDestination(data.destination);
        setPrintSchedule(toDateTimeInput(data.delivery_at));
        setSettings((current) => ({ ...current, labelCount: data.total_box }));
      });
    return () => { active = false; };
  }, [selectedPart?.id]);

  const { cols } = labelDims(settings.perPage, settings.labelSize);
  const previewCount = Math.min(settings.labelCount, settings.perPage);

  const handlePrint = useCallback(async () => {
    if (!selectedPart || printing) return;
    if (!printDestination.trim()) {
      setPrintError("Tujuan wajib diisi sebelum barcode dicetak.");
      return;
    }
    if (!printSchedule) {
      setPrintError("Jadwal kirim wajib diisi sebelum barcode dicetak.");
      return;
    }
    setPrinting(true);
    setPrintError("");
    try {
      const { data, error } = await createClient().rpc("prepare_barcodes", {
        p_item_id: selectedPart.id,
        p_destination: printDestination.trim(),
        p_total_boxes: settings.labelCount,
        p_delivery_at: new Date(printSchedule).toISOString(),
      });
      if (error) {
        if (error.message.toLowerCase().includes("locked")) {
          throw new Error("Barcode untuk part ini sudah dibuat. Cetak ulang dengan tujuan, jumlah box, dan jadwal yang sama.");
        }
        throw error;
      }
      const barcodeRows = data as Array<{ code: string }>;
      if (barcodeRows.length !== settings.labelCount) throw new Error("Jumlah barcode yang disiapkan tidak sesuai.");
      const html = await buildPrintHTML(
        { ...selectedPart, destination: printDestination.trim() },
        settings,
        barcodeRows.map((row) => row.code),
      );
      const old = document.getElementById("__mmp_print_frame__");
      if (old) old.remove();

      const iframe = document.createElement("iframe");
      iframe.id = "__mmp_print_frame__";
      iframe.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:794px;height:1123px;border:0;visibility:hidden;";
      document.body.appendChild(iframe);

      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url  = URL.createObjectURL(blob);
      const cleanupPrintFrame = () => {
        URL.revokeObjectURL(url);
        iframe.remove();
        setPrinting(false);
      };

      iframe.onload = () => {
        setTimeout(() => {
          try {
            iframe.contentWindow?.addEventListener("afterprint", cleanupPrintFrame, { once: true });
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch {
            setPrintError("Jendela cetak tidak bisa dibuka. Izinkan pop-up/cetak pada browser lalu coba lagi.");
            cleanupPrintFrame();
          }
        }, 250);
      };
      iframe.onerror = () => {
        setPrintError("Dokumen barcode gagal dimuat. Coba cetak kembali.");
        cleanupPrintFrame();
      };
      iframe.src = url;
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : "QR gagal dibuat. Coba cetak lagi.");
      setPrinting(false);
    }
  }, [selectedPart, printDestination, settings, printing]);

  return (
    <div style={{ padding: "24px", maxWidth: "1100px", animation: "fadeIn 0.3s ease-out" }}>
      <div style={{ marginBottom: "20px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 800, color: "#0f172a" }}>Cetak Barcode</h1>
      </div>
      <div className="admin-print-layout" style={{ display: "grid", gridTemplateColumns: "280px minmax(0, 1fr)", gap: "16px" }}>
        {/* LEFT */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>

          {/* Part selector */}
          <div style={{ background: "white", borderRadius: "14px", padding: "16px", boxShadow: "0 1px 4px rgba(0,0,0,0.07)" }}>
            <div style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a", marginBottom: "12px", display: "flex", alignItems: "center", gap: "7px" }}>
              <Package size={15} color="#0E3B8F" /> Pilih Part
            </div>
            <div style={{ position: "relative", marginBottom: "10px" }}>
              <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
              <input type="text" placeholder="Cari part..." value={search} onChange={e => setSearch(e.target.value)} style={{ paddingLeft: "32px", fontSize: "13px" }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "280px", overflowY: "auto" }}>
                {filtered.map((p, i) => (
                <button key={i} onClick={() => { if (selectedPart?.id === p.id) return; setSelectedPart(p); setBatchExists(false); setScheduleLocked(false); setPrintDestination(""); setPrintSchedule(""); setSettings(current => ({ ...current, labelCount: 1 })); }}
                  style={{ background: selectedPart?.partNo === p.partNo ? "#eff6ff" : "#f8fafc", border: `1.5px solid ${selectedPart?.partNo === p.partNo ? "#0E3B8F" : "#e2e8f0"}`, borderRadius: "10px", padding: "10px 12px", textAlign: "left", cursor: "pointer" }}>
                  <div style={{ fontWeight: 700, fontSize: "13px", color: "#0E3B8F", fontFamily: "monospace" }}>{p.partNo}</div>
                  <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px", lineHeight: 1.3 }}>{p.partName}</div>
                  <div style={{ marginTop: "6px" }}>
                    <span style={{ background: "#dbeafe", color: "#1d4ed8", padding: "2px 7px", borderRadius: "999px", fontSize: "10px", fontWeight: 600 }}>{p.qty} pcs</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Settings */}
          {selectedPart && (
            <div style={{ background: "white", borderRadius: "14px", padding: "16px", boxShadow: "0 1px 4px rgba(0,0,0,0.07)", animation: "fadeIn 0.25s ease-out" }}>
              <div style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a", marginBottom: "12px", display: "flex", alignItems: "center", gap: "7px" }}>
                <Settings2 size={15} color="#0E3B8F" /> Pengaturan
              </div>

              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="print-destination" style={{ marginBottom: "6px" }}>Tujuan</label>
                <input id="print-destination" type="text" required disabled={batchExists} value={printDestination} onChange={(event) => setPrintDestination(event.target.value)} placeholder="Ketik tujuan, contoh: PLANT 2" />
              </div>

              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="print-schedule" style={{ marginBottom: "6px" }}>Jadwal kirim</label>
                <input id="print-schedule" type="datetime-local" required disabled={scheduleLocked} value={printSchedule} onChange={(event) => setPrintSchedule(event.target.value)} />
              </div>

              {/* Number of boxes is chosen when printing */}
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="label-count" style={{ marginBottom: "6px" }}>Jumlah box yang dicetak</label>
                <input
                  id="label-count"
                  type="number"
                  min={1}
                  max={selectedPart.qty}
                  disabled={batchExists}
                  value={settings.labelCount}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (!Number.isInteger(value)) return;
                    setSettings((current) => ({
                      ...current,
                      labelCount: Math.max(1, Math.min(value, selectedPart.qty)),
                    }));
                  }}
                />
                <div style={{ fontSize: "11px", color: "#64748b", marginTop: "5px" }}>
                  {batchExists
                    ? scheduleLocked
                      ? "Batch barcode sudah ada. Cetak ulang memakai tujuan, jumlah box, jadwal, dan kode yang sama."
                      : "Barcode lama sudah ada. Tujuan dan jumlah box tetap; isi jadwal kirim untuk melengkapi data."
                    : `Total ${selectedPart.qty} pcs dibagi ke ${settings.labelCount} box; sisa pcs masuk ke box terakhir.`}
                </div>
              </div>
              {/* Kertas */}
              <div style={{ marginBottom: "12px" }}>
                <label style={{ marginBottom: "6px" }}>Ukuran Kertas</label>
                <div style={{ display: "flex", gap: "6px" }}>
                  {(["A4", "A5"] as const).map(s => (
                    <button key={s} onClick={() => setSettings({ ...settings, labelSize: s })}
                      style={{ flex: 1, padding: "7px", borderRadius: "7px", border: `1.5px solid ${settings.labelSize === s ? "#0E3B8F" : "#e2e8f0"}`, background: settings.labelSize === s ? "#eff6ff" : "white", color: settings.labelSize === s ? "#0E3B8F" : "#64748b", fontWeight: 700, fontSize: "12px", cursor: "pointer" }}>{s}</button>
                  ))}
                </div>
              </div>

              {/* Per page */}
              <div style={{ marginBottom: "12px" }}>
                <label style={{ marginBottom: "6px" }}>Label per Halaman</label>
                <div style={{ display: "flex", gap: "6px" }}>
                  {([6, 9, 10, 12] as const).map(n => (
                    <button key={n} onClick={() => setSettings({ ...settings, perPage: n })}
                      style={{ flex: 1, padding: "7px", borderRadius: "7px", border: `1.5px solid ${settings.perPage === n ? "#F28C00" : "#e2e8f0"}`, background: settings.perPage === n ? "#fff7ed" : "white", color: settings.perPage === n ? "#F28C00" : "#64748b", fontWeight: 700, fontSize: "12px", cursor: "pointer" }}>{n}</button>
                  ))}
                </div>
                <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "5px" }}>
                  {settings.perPage === 10 ? "2×5" : settings.perPage === 9 ? "3×3" : settings.perPage === 12 ? "2×6" : "2×3"} ·{" "}
                  {Math.ceil(settings.labelCount / settings.perPage)} halaman {settings.labelSize} untuk {settings.labelCount} box
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Preview */}
        <div style={{ background: "white", borderRadius: "14px", padding: "20px", boxShadow: "0 1px 4px rgba(0,0,0,0.07)", display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a", display: "flex", alignItems: "center", gap: "7px" }}>
                <FileText size={16} color="#0E3B8F" /> Preview — {settings.labelCount} box ({settings.perPage}/halaman)
              </div>
              {selectedPart && (
                <div style={{ color: "#94a3b8", fontSize: "12px", marginTop: "2px" }}>
                  {settings.labelCount} label dipilih · {Math.ceil(settings.labelCount / settings.perPage)} halaman
                </div>
              )}
            </div>
            {selectedPart && (
              <button onClick={handlePrint} disabled={printing}
                style={{ background: printing ? "#94a3b8" : "linear-gradient(135deg, #F28C00, #d97700)", color: "white", border: "none", borderRadius: "9px", padding: "10px 20px", fontSize: "14px", fontWeight: 700, cursor: printing ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: "8px", boxShadow: printing ? "none" : "0 4px 14px rgba(242,140,0,0.3)" }}>
                <Printer size={16} />
                {printing ? "Menyiapkan..." : "Cetak Sekarang"}
              </button>
            )}
          </div>

          {printError && (
            <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", padding: "10px 12px", marginBottom: "12px", fontSize: "13px" }}>
              {printError}
            </div>
          )}
          {selectedPart && !printError && (
            <div role="note" style={{ color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "8px", padding: "10px 12px", marginBottom: "12px", fontSize: "12px" }}>
              Cetak barcode belum mencatat barang keluar. Setelah barang benar-benar dikirim, scan ulang barcode di menu Barang Keluar agar status dan grafik diperbarui.
            </div>
          )}
          {selectedPart ? (
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "16px", flex: 1, minHeight: "400px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", paddingBottom: "10px", marginBottom: "12px", borderBottom: "1px dashed #cbd5e1" }}>
                <div style={{ fontWeight: 800, color: "#0E3B8F", fontSize: "13px" }}>
                  PT MITRA METAL PERKASA · {selectedPart.partNo}
                </div>
                <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                  Hal. 1 / {Math.ceil(settings.labelCount / settings.perPage)}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: "8px", marginBottom: "12px" }}>
                  {Array.from({ length: previewCount }).map((_, idx) => {
                    const baseQty = Math.floor(selectedPart.qty / settings.labelCount);
                    const remainder = selectedPart.qty % settings.labelCount;
                    const pcs = idx === settings.labelCount - 1 ? baseQty + remainder : baseQty;
                    return <LabelPreviewCard key={idx} part={{ ...selectedPart, destination: printDestination.trim() }} boxNum={idx + 1} pcs={pcs} />;
                  })}
              </div>

              <div style={{ textAlign: "center", fontSize: "12px", color: "#94a3b8", padding: "8px" }}>
                · · · menampilkan {previewCount} dari {settings.labelCount} box yang dipilih · · ·
              </div>
            </div>
          ) : (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#94a3b8", gap: "12px", minHeight: "300px" }}>
              <div style={{ width: "64px", height: "64px", borderRadius: "50%", background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Printer size={28} color="#cbd5e1" />
              </div>
              <div style={{ fontSize: "14px", fontWeight: 600 }}>Pilih part untuk melihat preview</div>
              <div style={{ fontSize: "12px" }}>Klik salah satu part di kiri</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
