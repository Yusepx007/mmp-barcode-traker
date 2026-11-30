"use client";

import { useState, useSyncExternalStore } from "react";
import { AlertTriangle, ArrowRight, CheckCircle, Package, ScanLine, Search, XCircle } from "lucide-react";
import { createClient } from "../../lib/supabase/client";
import { getItemsSnapshot, getServerItemsSnapshot, subscribeItems } from "../../lib/items-store";

type ScannedProduct = {
  code: string;
  partNo: string;
  partName: string;
  plan: string;
  qty?: number;
  boxNumber?: number;
  totalBox?: number;
  slipNo: string;
  expectedPartNo: string;
  matches: boolean | null;
  scannedAt: string;
};

function normalizePartNo(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, " ");
}

function barcodeValue(rawValue: string) {
  try {
    const url = new URL(rawValue);
    const trackingCode = url.pathname.match(/\/b\/([^/]+)/)?.[1];
    if (trackingCode) return decodeURIComponent(trackingCode).replace(/\s/g, "").toUpperCase();
  } catch {
    // A scanner can return a plain barcode value instead of a URL.
  }
  return rawValue.trim().replace(/\s/g, "").toUpperCase();
}

export default function ScanPage() {
  const items = useSyncExternalStore(subscribeItems, getItemsSnapshot, getServerItemsSnapshot);
  const [expectedItemId, setExpectedItemId] = useState("");
  const [input, setInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [scanHistory, setScanHistory] = useState<ScannedProduct[]>([]);
  const scannedProduct = scanHistory[0] ?? null;
  const matchingCount = scanHistory.filter((scan) => scan.matches === true).length;
  const mismatchCount = scanHistory.filter((scan) => scan.matches === false).length;

  const registerScan = (product: Omit<ScannedProduct, "expectedPartNo" | "matches" | "scannedAt">) => {
    if (scanHistory.some((scan) => scan.code === product.code)) {
      setScanError("Barcode ini sudah discan di sesi ini. Setiap box cukup scan satu kali.");
      return;
    }
    const expectedPartNo = items.find((item) => item.id === expectedItemId)?.partNo ?? "";
    const matches = expectedPartNo
      ? normalizePartNo(expectedPartNo) === normalizePartNo(product.partNo)
      : null;
    const scan = { ...product, expectedPartNo, matches, scannedAt: new Date().toISOString() };
    setScanHistory((history) => [scan, ...history]);
    setInput("");
  };

  const handleScan = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!input.trim() || scanning) return;
    setScanning(true);
    setScanError("");
    const code = barcodeValue(input);

    try {
      const supabase = createClient();
      const { data: barcode, error: barcodeError } = await supabase
        .from("barcodes")
        .select("code, part_no, part_name, plan, qty, box_number, total_box, slip_no")
        .eq("code", code)
        .maybeSingle();
      if (barcodeError) throw barcodeError;

      if (barcode) {
        registerScan({
          code: barcode.code,
          partNo: barcode.part_no,
          partName: barcode.part_name,
          plan: barcode.plan,
          qty: barcode.qty,
          boxNumber: barcode.box_number,
          totalBox: barcode.total_box,
          slipNo: barcode.slip_no,
        });
        return;
      }

      // Also recognize ordinary product barcodes whose value is the Part No.
      const item = items.find((candidate) => candidate.partNo.replace(/\s/g, "").toUpperCase() === code);
      if (!item) {
        setScanError("Barcode belum terdaftar. Pastikan barcode sudah diinput di Data Item atau barcode box sudah dibuat.");
        return;
      }
      registerScan({
        code,
        partNo: item.partNo,
        partName: item.partName,
        plan: item.plan,
        qty: item.totalQty,
        slipNo: item.slipNo,
      });
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "Data barcode gagal diperiksa.");
    } finally {
      setScanning(false);
    }
  };

  return (
    <div style={{ padding: 24, maxWidth: 1000, animation: "fadeIn 0.3s ease-out" }}>
      <header style={{ marginBottom: 22 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>Verifikasi Barcode</h1>
        <p style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>
          Pilih part yang seharusnya, lalu scan label pada barang untuk memastikan tipenya benar.
        </p>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(280px, 0.9fr) minmax(320px, 1.1fr)", gap: 16 }} className="admin-scan-layout">
        <section style={{ background: "white", borderRadius: 14, padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.07)" }}>
          <label htmlFor="expected-part" style={{ display: "block", color: "#334155", fontSize: 13, fontWeight: 700, marginBottom: 7 }}>
            Part yang seharusnya
          </label>
          <select
            id="expected-part"
            value={expectedItemId}
            onChange={(event) => setExpectedItemId(event.target.value)}
            style={{ width: "100%", height: 44, border: "1px solid #cbd5e1", borderRadius: 9, padding: "0 12px", color: "#0f172a", background: "white", marginBottom: 18 }}
          >
            <option value="">Pilih part untuk membandingkan (opsional)</option>
            {items.map((item) => <option key={item.id} value={item.id}>{item.partNo} · {item.partName}</option>)}
          </select>

          <form onSubmit={handleScan}>
            <label htmlFor="barcode-input" style={{ display: "block", color: "#334155", fontSize: 13, fontWeight: 700, marginBottom: 7 }}>
              Scan barcode barang
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <div style={{ position: "relative", flex: 1 }}>
                <Search size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                <input
                  id="barcode-input"
                  autoFocus
                  autoComplete="off"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Arahkan scanner lalu scan di sini"
                  style={{ width: "100%", height: 44, padding: "0 12px 0 36px", border: "1px solid #cbd5e1", borderRadius: 9, outlineColor: "#0E3B8F" }}
                />
              </div>
              <button disabled={scanning || !input.trim()} style={{ width: 46, border: 0, borderRadius: 9, color: "white", background: scanning || !input.trim() ? "#94a3b8" : "#0E3B8F", display: "grid", placeItems: "center", cursor: scanning ? "wait" : "pointer" }} aria-label="Periksa barcode">
                <ArrowRight size={18} />
              </button>
            </div>
          </form>

          <div style={{ color: "#64748b", background: "#f8fafc", borderRadius: 9, padding: 12, marginTop: 14, fontSize: 12, lineHeight: 1.5 }}>
            Scan ini hanya membaca dan mencocokkan barcode. Tidak mengubah stok atau mencatat barang keluar.
          </div>
          {scanError && <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 9, padding: 11, marginTop: 12, fontSize: 12 }}>{scanError}</div>}
        </section>

        <section style={{ background: "white", borderRadius: 14, padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.07)", minHeight: 250 }} aria-live="polite">
          {!scannedProduct ? (
            <div style={{ height: "100%", minHeight: 210, display: "grid", placeItems: "center", textAlign: "center", color: "#94a3b8" }}>
              <div><ScanLine size={42} style={{ margin: "0 auto 10px", opacity: 0.55 }} /><div style={{ fontWeight: 600 }}>Hasil scan akan tampil di sini</div></div>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, borderRadius: 10, background: scannedProduct.matches === true ? "#ecfdf5" : scannedProduct.matches === false ? "#fef2f2" : "#eff6ff", color: scannedProduct.matches === true ? "#15803d" : scannedProduct.matches === false ? "#b91c1c" : "#0E3B8F", marginBottom: 16 }}>
                {scannedProduct.matches === true ? <CheckCircle size={22} /> : scannedProduct.matches === false ? <XCircle size={22} /> : <Package size={22} />}
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{scannedProduct.matches === true ? "BARANG SESUAI" : scannedProduct.matches === false ? "BARANG TIDAK SESUAI" : "BARCODE TERDETEKSI"}</div>
                  {scannedProduct.matches === false && <div style={{ fontSize: 12, marginTop: 3 }}>Seharusnya {scannedProduct.expectedPartNo}, tetapi yang discan {scannedProduct.partNo}.</div>}
                  {scannedProduct.matches === null && <div style={{ fontSize: 12, marginTop: 3 }}>Part pembanding belum dipilih sebelum scan.</div>}
                </div>
              </div>
              {scannedProduct.matches === false && <div style={{ display: "flex", gap: 8, alignItems: "center", color: "#92400e", background: "#fffbeb", padding: 10, borderRadius: 9, fontSize: 12, marginBottom: 14 }}><AlertTriangle size={16} />Tahan barang ini untuk diperiksa sebelum masuk palet.</div>}
              <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>{scannedProduct.partName}</h2>
              <div style={{ color: "#0E3B8F", fontFamily: "monospace", fontWeight: 700, marginBottom: 16 }}>{scannedProduct.partNo}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                {[
                  ["Plan", scannedProduct.plan || "—"],
                  ["Qty label", scannedProduct.qty == null ? "—" : `${scannedProduct.qty} pcs`],
                  ["Box", scannedProduct.boxNumber ? `${scannedProduct.boxNumber} / ${scannedProduct.totalBox}` : "Label part"],
                  ["No. Slip", scannedProduct.slipNo || "—"],
                  ["Barcode", scannedProduct.code],
                ].map(([label, value]) => <div key={label} style={{ background: "#f8fafc", borderRadius: 8, padding: 10, minWidth: 0 }}><div style={{ color: "#94a3b8", fontSize: 11, marginBottom: 4 }}>{label}</div><div style={{ color: "#334155", fontSize: 12, fontWeight: 700, overflowWrap: "anywhere" }}>{value}</div></div>)}
              </div>
            </>
          )}
          {scanHistory.length > 0 && <div style={{ marginTop: 18, borderTop: "1px solid #e2e8f0", paddingTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 9 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#334155" }}>Box discan: {scanHistory.length}</div>
              <div style={{ display: "flex", gap: 10, fontSize: 11, fontWeight: 700 }}><span style={{ color: "#15803d" }}>Sesuai {matchingCount}</span><span style={{ color: "#b91c1c" }}>Tidak sesuai {mismatchCount}</span></div>
            </div>
            <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 7 }}>
              {scanHistory.map((scan, index) => <div key={`${scan.code}-${index}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: 9, background: scan.matches === false ? "#fef2f2" : scan.matches === true ? "#f0fdf4" : "#f8fafc", borderRadius: 8, fontSize: 11 }}>
                <div style={{ minWidth: 0 }}><div style={{ color: "#334155", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{scan.partNo} · {scan.partName}</div><div style={{ color: "#94a3b8", marginTop: 3 }}>{new Date(scan.scannedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</div></div>
                <span style={{ flexShrink: 0, fontWeight: 800, color: scan.matches === false ? "#b91c1c" : scan.matches === true ? "#15803d" : "#64748b" }}>{scan.matches === false ? "SALAH" : scan.matches === true ? "SESUAI" : "TERDETEKSI"}</span>
              </div>)}
            </div>
            <button type="button" onClick={() => { setScanHistory([]); setScanError(""); }} style={{ marginTop: 9, background: "transparent", border: 0, color: "#64748b", fontSize: 11, textDecoration: "underline", cursor: "pointer" }}>Bersihkan daftar sesi ini</button>
          </div>}
        </section>
      </div>
      <style>{`@media(max-width:760px){.admin-scan-layout{grid-template-columns:1fr!important}}`}</style>
    </div>
  );
}
