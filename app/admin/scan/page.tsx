"use client";

import { useState, useSyncExternalStore } from "react";
import {
  ScanLine,
  CheckCircle,
  Package,
  QrCode,
  ArrowRight,
  Clock,
  TrendingUp,
  AlertCircle,
  X,
  Search,
} from "lucide-react";
import { recordOutgoing, getOutgoingSnapshot, getServerOutgoingSnapshot, removeOutgoing, subscribeOutgoing } from "../../lib/outgoing-store";

interface ScannedItem {
  id: string;
  code: string;
  partNo: string;
  partName: string;
  destination: string;
  qty: number;
  time: string;
  type: "box";
}

export default function ScanPage() {
  const outgoingRecords = useSyncExternalStore(subscribeOutgoing, getOutgoingSnapshot, getServerOutgoingSnapshot);
  const scanned: ScannedItem[] = outgoingRecords.map((record) => ({
    id: record.code, code: record.code, partNo: record.partNo, partName: record.partName,
    destination: record.destination, qty: record.qty,
    time: new Date(record.scannedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }), type: "box",
  }));
  const [scanError, setScanError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [flashResult, setFlashResult] = useState<"success" | "error" | null>(null);

  const totalKeluar = scanned.reduce(
    (acc, s) => (s.type === "box" ? acc + s.qty : acc),
    0
  );
  const boxKeluar = scanned.filter((s) => s.type === "box").length;
  const handleScan = (code?: string) => {
    const rawCode = (code ?? manualCode).trim();
    if (!rawCode || scanning) return;
    setScanning(true);
    setScanError("");

    setTimeout(() => {
      setScanning(false);
      let qrUrl: URL | undefined;
      try { qrUrl = new URL(rawCode); } catch { qrUrl = undefined; }
      const pathCode = qrUrl?.pathname.match(/\/b\/([^/]+)/)?.[1];
      const c = decodeURIComponent(pathCode ?? rawCode).replace(/\s/g, "").toUpperCase();
      const duplicate = outgoingRecords.some((item) => item.code.replace(/\s/g, "").toUpperCase() === c);
      if (duplicate) {
        setFlashResult("error");
        setScanError("Barcode ini sudah tercatat keluar.");
        setManualCode("");
        setTimeout(() => setFlashResult(null), 2000);
        return;
      }

      let storedItems: Array<{ partNo: string; partName: string; qtyPerBox: number; boxCount: number }> = [];
      try {
        const stored = localStorage.getItem("mmp-barcode-items");
        if (stored) storedItems = JSON.parse(stored);
      } catch {
        storedItems = [];
      }

      const matchedItem = storedItems.find((item) => {
        const prefix = item.partNo.replace(/\s/g, "").toUpperCase();
        const suffix = c.slice(prefix.length);
        return !qrUrl && prefix && c.startsWith(prefix) && /^\d{4}$/.test(suffix) && Number(suffix) >= 1 && Number(suffix) <= item.boxCount;
      });

      const qrParams = qrUrl?.searchParams;
      const partNo = qrParams?.get("partNo") || matchedItem?.partNo;
      const partName = qrParams?.get("partName") || matchedItem?.partName;
      const destination = qrParams?.get("destination") || "";
      const qty = Number(qrParams?.get("qty") || matchedItem?.qtyPerBox);
      const boxNumber = Number(qrParams?.get("boxNumber") || (matchedItem ? c.slice(matchedItem.partNo.replace(/\s/g, "").length) : 0));

      const prefix = partNo?.replace(/\s/g, "").toUpperCase() ?? "";
      const suffix = c.slice(prefix.length);
      if (!partNo || !partName || !destination || !Number.isFinite(qty) || qty < 1 || !Number.isInteger(boxNumber) || boxNumber < 1 || !prefix || !c.startsWith(prefix) || !/^\d{4}$/.test(suffix) || Number(suffix) !== boxNumber) {
        setFlashResult("error");
        setScanError("Barcode tidak cocok dengan data item. Periksa kode atau data item.");
        setManualCode("");
        setTimeout(() => setFlashResult(null), 2500);
        return;
      }

      const saved = recordOutgoing({ code: c, partNo, partName, destination, qty, boxNumber, scannedAt: new Date().toISOString() });
      if (!saved) {
        setFlashResult("error");
        setScanError("Barcode ini sudah tercatat keluar.");
        setManualCode("");
        setTimeout(() => setFlashResult(null), 2000);
        return;
      }
      setFlashResult("success");
      setManualCode("");
      setTimeout(() => setFlashResult(null), 2000);
    }, 400);
  };

  const removeItem = (id: string) => removeOutgoing(id);

  return (
    <div style={{ padding: "24px", maxWidth: "1100px", animation: "fadeIn 0.3s ease-out" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "flex-start", alignItems: "flex-start", marginBottom: "24px" }}>
        <div>
          <h1 style={{ fontSize: "22px", fontWeight: 800, color: "#0f172a" }}>Catat Barang Keluar</h1>
          <p style={{ color: "#94a3b8", fontSize: "13px", marginTop: "2px" }}>
            Scan barcode box yang sudah dicetak untuk mencatat barang keluar
          </p>
        </div>
        
      </div>

      {/* Stats */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: "14px",
          marginBottom: "20px",
        }}
      >
        {[
          { label: "Total Qty Keluar", value: totalKeluar.toLocaleString() + " pcs", icon: TrendingUp, color: "#0E3B8F", bg: "#eff6ff" },
          { label: "Box Tercatat", value: boxKeluar.toString() + " box", icon: Package, color: "#F28C00", bg: "#fff7ed" },
        ].map((s, i) => (
          <div key={i} style={{ background: "white", borderRadius: "12px", padding: "16px", boxShadow: "0 1px 4px rgba(0,0,0,0.07)", display: "flex", alignItems: "center", gap: "12px" }}>
            <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: s.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <s.icon size={20} color={s.color} />
            </div>
            <div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0f172a" }}>{s.value}</div>
              <div style={{ fontSize: "12px", color: "#94a3b8" }}>{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="admin-scan-layout" style={{ display: "grid", gridTemplateColumns: "340px minmax(0, 1fr)", gap: "16px" }}>
        {/* Left: Scanner panel */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {/* Scanner */}
          <div
            style={{
              background: "white",
              borderRadius: "14px",
              padding: "20px",
              boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
            }}
          >
            <div style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a", marginBottom: "14px", display: "flex", alignItems: "center", gap: "7px" }}>
              <ScanLine size={16} color="#0E3B8F" />
              Simulasi Scanner
            </div>

            {/* Camera viewfinder */}
            <div
              style={{
                width: "100%",
                aspectRatio: "1",
                background: "#0f172a",
                borderRadius: "12px",
                marginBottom: "14px",
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              {/* Corner decorations */}
              {[
                { top: 12, left: 12, borderTop: "3px solid #F28C00", borderLeft: "3px solid #F28C00" },
                { top: 12, right: 12, borderTop: "3px solid #F28C00", borderRight: "3px solid #F28C00" },
                { bottom: 12, left: 12, borderBottom: "3px solid #F28C00", borderLeft: "3px solid #F28C00" },
                { bottom: 12, right: 12, borderBottom: "3px solid #F28C00", borderRight: "3px solid #F28C00" },
              ].map((s, i) => (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    width: "24px",
                    height: "24px",
                    borderRadius: "2px",
                    ...s,
                  }}
                />
              ))}

              {/* Scan line animation */}
              {scanning && (
                <div
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    height: "2px",
                    background: "linear-gradient(90deg, transparent, #F28C00, transparent)",
                    animation: "scanLine 0.7s linear infinite",
                  }}
                />
              )}

              {flashResult === "success" ? (
                <CheckCircle size={48} color="#22c55e" />
              ) : flashResult === "error" ? (
                <AlertCircle size={48} color="#ef4444" />
              ) : (
                <div style={{ opacity: 0.3 }}>
                  <QrCode size={64} color="white" />
                </div>
              )}

              {flashResult === "error" && scanError && (
                <div role="alert" style={{ position: "absolute", bottom: "12px", left: "50%", transform: "translateX(-50%)", background: "#ef4444", color: "white", padding: "4px 12px", borderRadius: "999px", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap" }}>{scanError}</div>
              )}
              {flashResult === "success" && (
                <div
                  style={{
                    position: "absolute",
                    bottom: "12px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    background: "#22c55e",
                    color: "white",
                    padding: "4px 14px",
                    borderRadius: "999px",
                    fontSize: "12px",
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                  }}
                >
                  ✓ Berhasil Discan!
                </div>
              )}
            </div>

            {/* Manual input */}
            <div style={{ display: "flex", gap: "8px" }}>
              <div style={{ flex: 1, position: "relative" }}>
                <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                <input
                  type="text"
                  placeholder="Scan QR dari barcode yang dicetak..."
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleScan()}
                  style={{ paddingLeft: "32px", fontSize: "13px" }}
                />
              </div>
              <button
                onClick={() => handleScan()}
                disabled={scanning || !manualCode.trim()}
                style={{
                  background: scanning ? "#94a3b8" : "#0E3B8F",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  padding: "0 14px",
                  cursor: scanning ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <ArrowRight size={16} />
              </button>
            </div>

          </div>

        </div>

        {/* Right: Scan log */}
        <div
          style={{
            background: "white",
            borderRadius: "14px",
            boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "16px 20px",
              borderBottom: "1px solid #f1f5f9",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a" }}>Log Barang Keluar</div>
              <div style={{ color: "#94a3b8", fontSize: "12px" }}>
                {scanned.length} item tercatat hari ini
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  background: "#22c55e",
                  animation: "pulse-ring 2s infinite",
                }}
              />
              <span style={{ fontSize: "12px", color: "#22c55e", fontWeight: 600 }}>Live</span>
            </div>
          </div>

          {/* Table */}
          <div style={{ flex: 1, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead style={{ position: "sticky", top: 0 }}>
                <tr style={{ background: "#f8fafc" }}>
                  {["Waktu", "Kode", "Part", "Tujuan", "Qty", ""].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: "9px 14px",
                        textAlign: "left",
                        fontSize: "11px",
                        fontWeight: 700,
                        color: "#94a3b8",
                        textTransform: "uppercase",
                        letterSpacing: "0.4px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scanned.map((item, i) => (
                  <tr
                    key={item.id}
                    style={{
                      borderTop: "1px solid #f1f5f9",
                      background: i === 0 && scanned.length > 0 ? "#f0fdf4" : "transparent",
                      transition: "background 0.3s",
                    }}
                  >
                    <td style={{ padding: "11px 14px", whiteSpace: "nowrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#64748b" }}>
                        <Clock size={12} />
                        {item.time}
                      </div>
                    </td>
                    <td style={{ padding: "11px 14px" }}>
                      <span style={{ fontWeight: 700, fontSize: "12px", color: "#0E3B8F", fontFamily: "monospace" }}>
                        {item.code.length > 14 ? item.code.slice(0, 14) + "…" : item.code}
                      </span>
                    </td>
                    <td style={{ padding: "11px 14px" }}>
                      <div style={{ fontSize: "13px", color: "#1e293b", fontWeight: 600 }}>{item.partNo}</div>
                      <div style={{ fontSize: "11px", color: "#94a3b8", maxWidth: "180px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {item.partName}
                      </div>
                    </td>
                    <td style={{ padding: "11px 14px" }}>
                      <span style={{ background: "#dbeafe", color: "#1d4ed8", padding: "2px 8px", borderRadius: "999px", fontSize: "11px", fontWeight: 600 }}>
                        {item.destination}
                      </span>
                    </td>
                    <td style={{ padding: "11px 14px", fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>
                      {item.qty.toLocaleString()} pcs
                    </td>
                    <td style={{ padding: "11px 14px" }}>
                      <button
                        onClick={() => removeItem(item.id)}
                        style={{ background: "none", border: "none", cursor: "pointer", color: "#cbd5e1", padding: "2px", display: "flex" }}
                        title="Hapus"
                      >
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer summary */}
          <div
            style={{
              padding: "14px 20px",
              borderTop: "1px solid #f1f5f9",
              background: "#fafbff",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div style={{ fontSize: "13px", color: "#64748b" }}>
              Total hari ini: <strong style={{ color: "#0f172a" }}>{totalKeluar.toLocaleString()} pcs</strong> dari{" "}
              <strong style={{ color: "#0f172a" }}>{boxKeluar} box</strong>
            </div>
            
          </div>
        </div>
      </div>

      <style>{`
        @keyframes scanLine {
          0% { top: 20%; }
          50% { top: 80%; }
          100% { top: 20%; }
        }
      `}</style>
    </div>
  );
}
