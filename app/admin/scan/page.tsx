"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, CameraOff, CheckCircle, Package, ScanLine, XCircle } from "lucide-react";
import { createClient } from "../../lib/supabase/client";
import { getItemsSnapshot, getServerItemsSnapshot, subscribeItems } from "../../lib/items-store";

type ScannedProduct = {
  code: string;
  partNo: string;
  partName: string;
  plan: string;
  setCount?: number;
  boxNumber?: number;
  totalBox?: number;
  slipNo: string;
  destination: string;
  expectedDestination: string;
  expectedPartNo: string;
  operatorName: string;
  shiftNo: number;
  matches: boolean | null;
  scannedAt: string;
};

function normalizePartNo(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, " ");
}

function getPartNoDifference(expected: string, actual: string) {
  const expectedCode = expected.replace(/\s/g, "").toUpperCase();
  const actualCode = actual.replace(/\s/g, "").toUpperCase();
  const limit = Math.max(expectedCode.length, actualCode.length);
  for (let index = 0; index < limit; index++) {
    if (expectedCode[index] !== actualCode[index]) {
      return {
        position: index + 1,
        expected: expectedCode[index] ?? "(tidak ada)",
        actual: actualCode[index] ?? "(tidak ada)",
      };
    }
  }
  return null;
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

function isMissingSetCount(error: { code?: string; message?: string }) {
  return error.code === "42703" || error.code === "PGRST204" || error.message?.toLowerCase().includes("set_count");
}

export default function ScanPage() {
  const items = useSyncExternalStore(subscribeItems, getItemsSnapshot, getServerItemsSnapshot);
  const [expectedItemId, setExpectedItemId] = useState("");
  const [expectedDestination, setExpectedDestination] = useState("");
  const [operatorName, setOperatorName] = useState("");
  const [shiftNo, setShiftNo] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [historySaveError, setHistorySaveError] = useState("");
  const [unregisteredCode, setUnregisteredCode] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [scanHistory, setScanHistory] = useState<ScannedProduct[]>([]);
  const [scanCounts, setScanCounts] = useState({ total: 0, matching: 0, mismatch: 0 });
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraControlsRef = useRef<{ stop: () => void } | null>(null);
  const cameraLockRef = useRef(false);
  const lockedCodeRef = useRef("");
  const processingScanRef = useRef(false);
  const releaseScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundQueueRef = useRef<Promise<void>>(Promise.resolve());
  const scanHistoryRef = useRef<ScannedProduct[]>([]);
  const scannedProduct = scanHistory[0] ?? null;
  const scannedDifference = scannedProduct?.matches === false
    ? getPartNoDifference(scannedProduct.expectedPartNo, scannedProduct.partNo)
    : null;

  const playScanFeedback = useCallback((isMatch: boolean) => {
    if (typeof window === "undefined") return;
    if (!isMatch) navigator.vibrate?.([180, 70, 180]);

    const sounds = isMatch
      ? ["/audio/barcode-scanner-success.mp3"]
      : ["/audio/barcode-scanner-error.mp3", "/audio/barcode-scanner-error.mp3"];
    soundQueueRef.current = soundQueueRef.current.then(async () => {
      for (const source of sounds) {
        await new Promise<void>((resolve) => {
          const audio = new Audio(source);
          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            window.clearTimeout(timeout);
            resolve();
          };
          const timeout = window.setTimeout(finish, 1500);
          audio.addEventListener("ended", finish, { once: true });
          audio.addEventListener("error", finish, { once: true });
          void audio.play().catch(finish);
        });
        if (sounds.length > 1) await new Promise((resolve) => window.setTimeout(resolve, 130));
      }
    }).catch(() => {
      // Audio feedback is optional; scan result remains visible in the UI.
    });
  }, []);

  const registerScan = useCallback(async (product: Omit<ScannedProduct, "expectedPartNo" | "expectedDestination" | "operatorName" | "shiftNo" | "matches" | "scannedAt">) => {
    const expectedItem = items.find((item) => item.id === expectedItemId);
    const expectedPartNo = expectedItem?.partNo ?? "";
    const partMatches = expectedPartNo && normalizePartNo(expectedPartNo) === normalizePartNo(product.partNo);
    const destinationMatches = product.destination
      ? normalizePartNo(product.destination) === normalizePartNo(expectedDestination)
      : true;
    const matches = expectedPartNo && expectedDestination ? Boolean(partMatches && destinationMatches) : null;
    const scan = { ...product, expectedPartNo, expectedDestination, operatorName: operatorName.trim(), shiftNo: Number(shiftNo), matches, scannedAt: new Date().toISOString() };
    const nextHistory = [scan, ...scanHistoryRef.current];
    scanHistoryRef.current = nextHistory;
    setScanHistory(nextHistory);
    setScanCounts((counts) => ({
      total: counts.total + 1,
      matching: counts.matching + (matches === true ? 1 : 0),
      mismatch: counts.mismatch + (matches === false ? 1 : 0),
    }));
    if (matches !== null) playScanFeedback(matches);
    setHistorySaveError("");
    const { error } = await createClient().from("verification_scans").insert({
      expected_item_id: expectedItem?.id,
      expected_part_no: expectedPartNo,
      expected_part_name: expectedItem?.partName ?? "",
      expected_destination: expectedDestination.trim(),
      scanned_part_no: product.partNo,
      scanned_part_name: product.partName,
      scanned_destination: product.destination,
      barcode_code: product.code,
      scan_result: matches === true ? "match" : "mismatch",
      operator_name: operatorName.trim(),
      shift_no: Number(shiftNo),
      set_count: product.setCount ?? null,
      box_number: product.boxNumber ?? null,
      total_box: product.totalBox ?? null,
    });
    if (error) setHistorySaveError(`Hasil scan belum masuk laporan. Pastikan migrasi laporan verifikasi di Supabase sudah dijalankan. ${error.message}`);
  }, [expectedDestination, expectedItemId, items, operatorName, playScanFeedback, shiftNo]);

  const handleScannedCode = useCallback(async (rawValue: string) => {
    if (!rawValue.trim() || scanning) return;
    setScanning(true);
    setScanError("");
    setHistorySaveError("");
    setUnregisteredCode(null);
    const code = barcodeValue(rawValue);

    try {
      const supabase = createClient();
      let { data: barcode, error: barcodeError } = await supabase
        .from("barcodes")
        .select("code, part_no, part_name, plan, set_count, box_number, total_box, slip_no, destination")
        .eq("code", code)
        .maybeSingle();
      if (barcodeError && isMissingSetCount(barcodeError)) {
        const legacy = await supabase
          .from("barcodes")
          .select("code, part_no, part_name, plan, qty, box_number, total_box, slip_no, destination")
          .eq("code", code)
          .maybeSingle();
        barcodeError = legacy.error;
        barcode = legacy.data as typeof barcode;
        if (barcode) barcode.set_count = (legacy.data as unknown as { qty: number }).qty;
      }
      if (barcodeError) throw barcodeError;

      if (barcode) {
        await registerScan({
          code: barcode.code,
          partNo: barcode.part_no,
          partName: barcode.part_name,
          plan: barcode.plan,
          setCount: barcode.set_count,
          boxNumber: barcode.box_number,
          totalBox: barcode.total_box,
          slipNo: barcode.slip_no,
          destination: barcode.destination,
        });
        return;
      }

      // Also recognize ordinary product barcodes whose value is the Part No.
      const item = items.find((candidate) => candidate.productBarcode?.replace(/\s/g, "").toUpperCase() === code)
        ?? items.find((candidate) => candidate.partNo.replace(/\s/g, "").toUpperCase() === code);
      if (!item) {
        setUnregisteredCode(code);
        playScanFeedback(false);
        const expectedItem = items.find((candidate) => candidate.id === expectedItemId);
        const { error } = await createClient().from("verification_scans").insert({
          expected_item_id: expectedItem?.id,
          expected_part_no: expectedItem?.partNo ?? "",
          expected_part_name: expectedItem?.partName ?? "",
          expected_destination: expectedDestination.trim(),
          scanned_part_no: "",
          scanned_part_name: null,
          scanned_destination: "",
          barcode_code: code,
          scan_result: "unregistered",
          operator_name: operatorName.trim(),
          shift_no: Number(shiftNo),
        });
        if (error) setHistorySaveError(`Hasil scan belum masuk laporan. Pastikan migrasi laporan verifikasi di Supabase sudah dijalankan. ${error.message}`);
        return;
      }
      await registerScan({
        code,
        partNo: item.partNo,
        partName: item.partName,
        plan: item.plan,
        setCount: item.totalSet,
        slipNo: item.slipNo,
        destination: "",
      });
    } catch (error) {
      setUnregisteredCode(null);
      setScanError(error instanceof Error ? error.message : "Data barcode gagal diperiksa.");
    } finally {
      setScanning(false);
    }
  }, [expectedDestination, expectedItemId, items, operatorName, playScanFeedback, registerScan, scanning, shiftNo]);

  const stopCamera = useCallback(() => {
    cameraControlsRef.current?.stop();
    cameraControlsRef.current = null;
    if (releaseScanTimerRef.current) clearTimeout(releaseScanTimerRef.current);
    releaseScanTimerRef.current = null;
    cameraLockRef.current = false;
    lockedCodeRef.current = "";
    processingScanRef.current = false;
    setCameraOpen(false);
  }, []);

  const startCamera = async () => {
    setCameraError("");
    setScanError("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Kamera perlu dibuka dari alamat HTTPS di browser HP.");
      return;
    }
    if (!expectedItemId || !expectedDestination.trim() || !operatorName.trim() || !shiftNo) {
      setCameraError("Isi nama petugas, pilih shift, part, dan tujuan terlebih dahulu.");
      return;
    }
    cameraLockRef.current = false;
    lockedCodeRef.current = "";
    processingScanRef.current = false;
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      setCameraOpen(true);
      const videoConstraints: MediaTrackConstraints & { focusMode?: string } = {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        focusMode: "continuous",
      };
      const controls = await reader.decodeFromConstraints(
        { video: videoConstraints },
        videoRef.current!,
        (result) => {
          if (!result) {
            if (cameraLockRef.current && !processingScanRef.current && !releaseScanTimerRef.current) {
              releaseScanTimerRef.current = setTimeout(() => {
                cameraLockRef.current = false;
                lockedCodeRef.current = "";
                releaseScanTimerRef.current = null;
              }, 500);
            }
            return;
          }
          if (releaseScanTimerRef.current) clearTimeout(releaseScanTimerRef.current);
          releaseScanTimerRef.current = null;
          const value = barcodeValue(result.getText());
          const isRegisteredProductCode = items.some((item) => item.productBarcode.replace(/\s/g, "").toUpperCase() === value
            || item.partNo.replace(/\s/g, "").toUpperCase() === value);
          if (/^\d{1,3}$/.test(value) && !isRegisteredProductCode) {
            return;
          }
          if (processingScanRef.current) return;
          if (cameraLockRef.current && lockedCodeRef.current === value) return;
          cameraLockRef.current = true;
          lockedCodeRef.current = value;
          processingScanRef.current = true;
          void handleScannedCode(value).finally(() => { processingScanRef.current = false; });
        },
      );
      cameraControlsRef.current = controls;
      const track = (videoRef.current?.srcObject as MediaStream | null)?.getVideoTracks()[0];
      const zoom = (track?.getCapabilities() as MediaTrackCapabilities & { zoom?: { min: number; max: number } } | undefined)?.zoom;
      if (track && zoom && zoom.max > 1) {
        try { await track.applyConstraints({ advanced: [{ zoom: Math.min(2, zoom.max) } as unknown as MediaTrackConstraintSet] }); } catch { /* Digital zoom is optional on this camera. */ }
      }
    } catch (error) {
      setCameraOpen(false);
      const message = error instanceof Error ? error.message : "Kamera tidak bisa dibuka.";
      setCameraError(message.toLowerCase().includes("permission") || message.toLowerCase().includes("denied")
        ? "Izin kamera ditolak. Aktifkan izin kamera untuk situs ini, lalu coba lagi."
        : `Kamera gagal dibuka: ${message}`);
    }
  };

  useEffect(() => () => {
    cameraControlsRef.current?.stop();
    if (releaseScanTimerRef.current) clearTimeout(releaseScanTimerRef.current);
  }, []);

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
          <label htmlFor="operator-name" style={{ display: "block", color: "#334155", fontSize: 13, fontWeight: 700, marginBottom: 7 }}>Nama petugas</label>
          <input
            id="operator-name"
            value={operatorName}
            onChange={(event) => setOperatorName(event.target.value)}
            placeholder="Masukkan nama yang menyiapkan barang"
            autoComplete="name"
            disabled={cameraOpen}
            style={{ width: "100%", height: 44, border: "1px solid #cbd5e1", borderRadius: 9, padding: "0 12px", color: "#0f172a", background: "white", marginBottom: 16 }}
          />

          <label htmlFor="scan-shift" style={{ display: "block", color: "#334155", fontSize: 13, fontWeight: 700, marginBottom: 7 }}>Shift</label>
          <select
            id="scan-shift"
            value={shiftNo}
            onChange={(event) => setShiftNo(event.target.value)}
            disabled={cameraOpen}
            style={{ width: "100%", height: 44, border: "1px solid #cbd5e1", borderRadius: 9, padding: "0 12px", color: "#0f172a", background: "white", marginBottom: 18 }}
          >
            <option value="">Pilih shift</option>
            <option value="1">Shift 1</option>
            <option value="2">Shift 2</option>
            <option value="3">Shift 3</option>
          </select>

          <label htmlFor="expected-part" style={{ display: "block", color: "#334155", fontSize: 13, fontWeight: 700, marginBottom: 7 }}>
            Part yang seharusnya
          </label>
          <select
            id="expected-part"
            value={expectedItemId}
            onChange={(event) => { setExpectedItemId(event.target.value); scanHistoryRef.current = []; setScanCounts({ total: 0, matching: 0, mismatch: 0 }); setScanHistory([]); setScanError(""); setUnregisteredCode(null); }}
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
            onChange={(event) => { setExpectedDestination(event.target.value); scanHistoryRef.current = []; setScanCounts({ total: 0, matching: 0, mismatch: 0 }); setScanHistory([]); setScanError(""); setUnregisteredCode(null); }}
            placeholder="Pilih atau ketik tujuan, contoh: PLANT 2"
            disabled={cameraOpen}
            style={{ width: "100%", height: 44, border: "1px solid #cbd5e1", borderRadius: 9, padding: "0 12px", color: "#0f172a", background: "white", marginBottom: 18 }}
          />
          <datalist id="scan-destination-options"><option value="PLANT 1" /><option value="PLANT 2" /></datalist>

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

          <div style={{ display: cameraOpen ? "block" : "none", marginTop: 12, background: "#0f172a", borderRadius: 10, overflow: "hidden", aspectRatio: "4 / 3", position: "relative" }}>
            <video ref={videoRef} muted playsInline autoPlay onCanPlay={(event) => { void event.currentTarget.play().catch(() => setCameraError("Preview kamera tidak bisa diputar. Tutup lalu buka kamera lagi.")); }} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            <div style={{ position: "absolute", inset: "20% 12%", border: "2px solid #22c55e", borderRadius: 12, pointerEvents: "none", boxShadow: "0 0 0 999px rgba(15,23,42,.18)" }} />
          </div>

          {cameraOpen && <div role="status" style={{ color: "#475569", background: "#f8fafc", borderRadius: 9, padding: 10, marginTop: 10, fontSize: 12 }}>Geser ke barcode berikutnya; kamera tetap memindai. Scan yang salah akan berbunyi dua kali.</div>}
          {cameraError && <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 9, padding: 11, marginTop: 10, fontSize: 12 }}>{cameraError}</div>}
          {scanError && <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 9, padding: 11, marginTop: 12, fontSize: 12 }}>{scanError}</div>}
          {historySaveError && <div role="alert" style={{ color: "#b45309", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 9, padding: 11, marginTop: 12, fontSize: 12 }}>{historySaveError}</div>}
        </section>

        <section style={{ background: "white", borderRadius: 14, padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.07)", minHeight: 250 }} aria-live="polite">
          {unregisteredCode ? (
            <div role="alert" style={{ minHeight: 210, display: "grid", placeContent: "center", gap: 10, textAlign: "center", color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 12, padding: 20 }}>
              <XCircle size={38} style={{ margin: "0 auto" }} />
              <strong style={{ fontSize: 20 }}>BARCODE BELUM TERDAFTAR</strong>
              <span>Masukkan kode ini ke kolom Barcode Produk pada Data Item yang benar, lalu coba scan lagi.</span>
              <code style={{ color: "#7f1d1d", overflowWrap: "anywhere" }}>Kode terbaca: {unregisteredCode}</code>
            </div>
          ) : scanError ? (
            <div role="alert" style={{ minHeight: 210, display: "grid", placeContent: "center", gap: 10, textAlign: "center", color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 12, padding: 20 }}>
              <XCircle size={38} style={{ margin: "0 auto" }} />
              <strong style={{ fontSize: 20 }}>SCAN DITOLAK</strong>
              <span>{scanError}</span>
            </div>
          ) : !scannedProduct ? (
            <div style={{ height: "100%", minHeight: 210, display: "grid", placeItems: "center", textAlign: "center", color: "#94a3b8" }}>
              <div><ScanLine size={42} style={{ margin: "0 auto 10px", opacity: 0.55 }} /><div style={{ fontWeight: 600 }}>Hasil scan akan tampil di sini</div></div>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, borderRadius: 10, background: scannedProduct.matches === true ? "#ecfdf5" : scannedProduct.matches === false ? "#fef2f2" : "#eff6ff", color: scannedProduct.matches === true ? "#15803d" : scannedProduct.matches === false ? "#b91c1c" : "#0E3B8F", marginBottom: 16 }}>
                {scannedProduct.matches === true ? <CheckCircle size={22} /> : scannedProduct.matches === false ? <XCircle size={22} /> : <Package size={22} />}
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{scannedProduct.matches === true ? "BARANG SESUAI" : scannedProduct.matches === false ? "SCAN TIDAK SESUAI" : "BARCODE TERDETEKSI"}</div>
                  {scannedProduct.matches === false && <div style={{ fontSize: 12, marginTop: 5, lineHeight: 1.6, overflowWrap: "anywhere" }}>
                    <div>Dipilih: <code style={{ fontWeight: 800 }}>{scannedProduct.expectedPartNo}</code></div>
                    <div>Terbaca: <code style={{ fontWeight: 800 }}>{scannedProduct.partNo}</code></div>
                    {scannedDifference && <div style={{ marginTop: 4, fontWeight: 800 }}>Karakter ke-{scannedDifference.position}: <code>{scannedDifference.expected}</code> ≠ <code>{scannedDifference.actual}</code></div>}
                  </div>}
                  {scannedProduct.matches === null && <div style={{ fontSize: 12, marginTop: 3 }}>Part pembanding belum dipilih sebelum scan.</div>}
                </div>
              </div>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>{scannedProduct.partName}</h2>
              <div style={{ color: "#0E3B8F", fontFamily: "monospace", fontWeight: 700, marginBottom: 16 }}>{scannedProduct.partNo}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                {[
                  ["Jumlah set", scannedProduct.setCount == null ? "—" : `${scannedProduct.setCount} set`],
                  ["Tujuan dipilih", scannedProduct.expectedDestination || "—"],
                  ["Barcode", scannedProduct.code],
                  ["Nama petugas", scannedProduct.operatorName],
                  ["Shift", `Shift ${scannedProduct.shiftNo}`],
                ].map(([label, value]) => <div key={label} style={{ background: "#f8fafc", borderRadius: 8, padding: 10, minWidth: 0 }}><div style={{ color: "#94a3b8", fontSize: 11, marginBottom: 4 }}>{label}</div><div style={{ color: "#334155", fontSize: 12, fontWeight: 700, overflowWrap: "anywhere" }}>{value}</div></div>)}
              </div>
            </>
          )}
          {scanHistory.length > 0 && <div style={{ marginTop: 18, borderTop: "1px solid #e2e8f0", paddingTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 9 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#334155" }}>Box discan: {scanCounts.total}</div>
              <div style={{ display: "flex", gap: 10, fontSize: 11, fontWeight: 700 }}><span style={{ color: "#15803d" }}>Sesuai {scanCounts.matching}</span><span style={{ color: "#b91c1c" }}>Tidak sesuai {scanCounts.mismatch}</span></div>
            </div>
            <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 7 }}>
              {scanHistory.map((scan, index) => <div key={`${scan.code}-${index}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: 9, background: scan.matches === false ? "#fef2f2" : scan.matches === true ? "#f0fdf4" : "#f8fafc", borderRadius: 8, fontSize: 11 }}>
                <div style={{ minWidth: 0 }}><div style={{ color: "#334155", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{scan.partNo} · {scan.partName}</div><div style={{ color: "#94a3b8", marginTop: 3 }}>{new Date(scan.scannedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</div></div>
                <span style={{ flexShrink: 0, fontWeight: 800, color: scan.matches === false ? "#b91c1c" : scan.matches === true ? "#15803d" : "#64748b" }}>{scan.matches === false ? "SALAH" : scan.matches === true ? "SESUAI" : "TERDETEKSI"}</span>
              </div>)}
            </div>
            <button type="button" onClick={() => { scanHistoryRef.current = []; setScanCounts({ total: 0, matching: 0, mismatch: 0 }); setScanHistory([]); setScanError(""); setUnregisteredCode(null); }} style={{ marginTop: 9, background: "transparent", border: 0, color: "#64748b", fontSize: 11, textDecoration: "underline", cursor: "pointer" }}>Bersihkan daftar sesi ini</button>
          </div>}
        </section>
      </div>
      <style>{`@media(max-width:760px){.admin-scan-layout{grid-template-columns:1fr!important}}`}</style>
    </div>
  );
}
