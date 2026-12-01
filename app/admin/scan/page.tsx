"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertTriangle, ArrowRight, Camera, CameraOff, CheckCircle, Package, ScanLine, Search, XCircle } from "lucide-react";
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
  destination: string;
  expectedDestination: string;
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
  const [expectedDestination, setExpectedDestination] = useState("");
  const [input, setInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [scanHistory, setScanHistory] = useState<ScannedProduct[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraControlsRef = useRef<{ stop: () => void } | null>(null);
  const cameraLockRef = useRef(false);
  const scanHistoryRef = useRef<ScannedProduct[]>([]);
  const scannedProduct = scanHistory[0] ?? null;
  const matchingCount = scanHistory.filter((scan) => scan.matches === true).length;
  const mismatchCount = scanHistory.filter((scan) => scan.matches === false).length;

  const registerScan = (product: Omit<ScannedProduct, "expectedPartNo" | "expectedDestination" | "matches" | "scannedAt">) => {
    if (scanHistoryRef.current.some((scan) => scan.code === product.code)) {
      setScanError("Barcode ini sudah discan di sesi ini. Setiap box cukup scan satu kali.");
      return;
    }
    const expectedPartNo = items.find((item) => item.id === expectedItemId)?.partNo ?? "";
    const partMatches = expectedPartNo && normalizePartNo(expectedPartNo) === normalizePartNo(product.partNo);
    const destinationMatches = product.destination
      ? normalizePartNo(product.destination) === normalizePartNo(expectedDestination)
      : true;
    const matches = expectedPartNo && expectedDestination ? Boolean(partMatches && destinationMatches) : null;
    const scan = { ...product, expectedPartNo, expectedDestination, matches, scannedAt: new Date().toISOString() };
    const nextHistory = [scan, ...scanHistoryRef.current];
    scanHistoryRef.current = nextHistory;
    setScanHistory(nextHistory);
    setInput("");
  };

  const handleScannedCode = useCallback(async (rawValue: string) => {
    if (!rawValue.trim() || scanning) return;
    setScanning(true);
    setScanError("");
    const code = barcodeValue(rawValue);

    try {
      const supabase = createClient();
      const { data: barcode, error: barcodeError } = await supabase
        .from("barcodes")
        .select("code, part_no, part_name, plan, qty, box_number, total_box, slip_no, destination")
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
          destination: barcode.destination,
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
        destination: "",
      });
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "Data barcode gagal diperiksa.");
    } finally {
      setScanning(false);
    }
  }, [expectedDestination, expectedItemId, items, scanning]);

  const handleScan = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!expectedItemId || !expectedDestination.trim()) {
      setScanError("Pilih part dan isi tujuan terlebih dahulu.");
      return;
    }
    void handleScannedCode(input);
  };

  const stopCamera = useCallback(() => {
    cameraControlsRef.current?.stop();
    cameraControlsRef.current = null;
    cameraLockRef.current = false;
    setCameraOpen(false);
  }, []);

  const startCamera = async () => {
    setCameraError("");
    setScanError("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Kamera perlu dibuka dari alamat HTTPS di browser HP.");
      return;
    }
    if (!expectedItemId || !expectedDestination.trim()) {
      setCameraError("Pilih part dan isi tujuan terlebih dahulu.");
      return;
    }
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      setCameraOpen(true);
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } } },
        videoRef.current!,
        (result) => {
          if (!result || cameraLockRef.current) return;
          cameraLockRef.current = true;
          const value = result.getText();
          setInput(value);
          void handleScannedCode(value).finally(() => {
            window.setTimeout(() => { cameraLockRef.current = false; }, 1400);
          });
        },
      );
      cameraControlsRef.current = controls;
    } catch (error) {
      setCameraOpen(false);
      const message = error instanceof Error ? error.message : "Kamera tidak bisa dibuka.";
      setCameraError(message.toLowerCase().includes("permission") || message.toLowerCase().includes("denied")
        ? "Izin kamera ditolak. Aktifkan izin kamera untuk situs ini, lalu coba lagi."
        : `Kamera gagal dibuka: ${message}`);
    }
  };

  useEffect(() => () => cameraControlsRef.current?.stop(), []);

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
            onChange={(event) => { setExpectedItemId(event.target.value); scanHistoryRef.current = []; setScanHistory([]); setScanError(""); }}
            style={{ width: "100%", height: 44, border: "1px solid #cbd5e1", borderRadius: 9, padding: "0 12px", color: "#0f172a", background: "white", marginBottom: 18 }}
            disabled={cameraOpen}
          >
            <option value="">Pilih part yang diharapkan</option>
            {items.map((item) => <option key={item.id} value={item.id}>{item.partNo} · {item.partName}</option>)}
          </select>

          <label htmlFor="expected-destination" style={{ display: "block", color: "#334155", fontSize: 13, fontWeight: 700, marginBottom: 7 }}>Tujuan</label>
          <input
            id="expected-destination"
            list="scan-destination-options"
            value={expectedDestination}
            onChange={(event) => { setExpectedDestination(event.target.value); scanHistoryRef.current = []; setScanHistory([]); setScanError(""); }}
            placeholder="Pilih atau ketik tujuan, contoh: PLANT 2"
            disabled={cameraOpen}
            style={{ width: "100%", height: 44, border: "1px solid #cbd5e1", borderRadius: 9, padding: "0 12px", color: "#0f172a", background: "white", marginBottom: 18 }}
          />
          <datalist id="scan-destination-options"><option value="PLANT 1" /><option value="PLANT 2" /></datalist>

          <form onSubmit={handleScan}>
            <label htmlFor="barcode-input" style={{ display: "block", color: "#334155", fontSize: 13, fontWeight: 700, marginBottom: 7 }}>
              Scan barcode barang
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <div style={{ position: "relative", flex: 1 }}>
                <Search size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                <input
                  id="barcode-input"
                  autoComplete="off"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Scan dengan scanner fisik atau ketik kode"
                  style={{ width: "100%", height: 44, padding: "0 12px 0 36px", border: "1px solid #cbd5e1", borderRadius: 9, outlineColor: "#0E3B8F" }}
                />
              </div>
              <button disabled={scanning || !input.trim()} style={{ width: 46, border: 0, borderRadius: 9, color: "white", background: scanning || !input.trim() ? "#94a3b8" : "#0E3B8F", display: "grid", placeItems: "center", cursor: scanning ? "wait" : "pointer" }} aria-label="Periksa barcode">
                <ArrowRight size={18} />
              </button>
            </div>
          </form>

          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            {!cameraOpen ? (
              <button type="button" onClick={() => void startCamera()} disabled={scanning} style={{ flex: 1, display: "flex", justifyContent: "center", alignItems: "center", gap: 8, minHeight: 42, border: 0, borderRadius: 9, background: "#0E3B8F", color: "white", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                <Camera size={17} /> Buka Kamera untuk Scan
              </button>
            ) : (
              <button type="button" onClick={stopCamera} style={{ flex: 1, display: "flex", justifyContent: "center", alignItems: "center", gap: 8, minHeight: 42, border: "1px solid #fecaca", borderRadius: 9, background: "#fef2f2", color: "#b91c1c", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                <CameraOff size={17} /> Tutup Kamera
              </button>
            )}
          </div>

          {cameraOpen && <div style={{ marginTop: 12, background: "#0f172a", borderRadius: 10, overflow: "hidden", aspectRatio: "4 / 3", position: "relative" }}>
            <video ref={videoRef} muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <div style={{ position: "absolute", inset: "20% 12%", border: "2px solid #22c55e", borderRadius: 12, pointerEvents: "none", boxShadow: "0 0 0 999px rgba(15,23,42,.18)" }} />
            <div style={{ position: "absolute", bottom: 8, left: 0, right: 0, textAlign: "center", color: "white", fontSize: 12, textShadow: "0 1px 4px #000" }}>Arahkan barcode ke dalam kotak</div>
          </div>}

          <div style={{ color: "#64748b", background: "#f8fafc", borderRadius: 9, padding: 12, marginTop: 14, fontSize: 12, lineHeight: 1.5 }}>
            Scan tiap box satu per satu. Kode salah atau tujuan tidak cocok ditandai merah dan tidak dihitung sebagai lolos.
          </div>
          {cameraError && <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 9, padding: 11, marginTop: 10, fontSize: 12 }}>{cameraError}</div>}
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
                  {scannedProduct.matches === false && <div style={{ fontSize: 12, marginTop: 3 }}>Seharusnya {scannedProduct.expectedPartNo} · {scannedProduct.expectedDestination}, terbaca {scannedProduct.partNo} · {scannedProduct.destination || "tujuan tidak tercantum"}.</div>}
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
                  ["Tujuan barcode", scannedProduct.destination || "Tidak ada di barcode"],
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
            <button type="button" onClick={() => { scanHistoryRef.current = []; setScanHistory([]); setScanError(""); }} style={{ marginTop: 9, background: "transparent", border: 0, color: "#64748b", fontSize: 11, textDecoration: "underline", cursor: "pointer" }}>Bersihkan daftar sesi ini</button>
          </div>}
        </section>
      </div>
      <style>{`@media(max-width:760px){.admin-scan-layout{grid-template-columns:1fr!important}}`}</style>
    </div>
  );
}
