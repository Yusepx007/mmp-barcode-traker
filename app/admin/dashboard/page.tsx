"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ArrowRight, CalendarDays, ChevronDown, FileSpreadsheet, Package, RefreshCw, ScanLine } from "lucide-react";
import { createClient } from "../../lib/supabase/client";
import { getItemsSnapshot, getServerItemsSnapshot, subscribeItems } from "../../lib/items-store";

type Period = "day" | "month" | "year";
type ReportRow = {
  scan_date: string; operator_name: string; shift_no: number | null; item_id: string | null;
  part_no: string; part_name: string; destination: string; scan_count: number;
  matching_count: number; mismatch_count: number; unregistered_count: number; set_total: number;
};
type DetailRow = {
  scanned_at: string; operator_name: string; shift_no: number | null; expected_part_no: string;
  scanned_part_no: string | null; barcode_code: string; destination: string;
  scan_result: "match" | "mismatch" | "unregistered"; set_count: number | null; box_number: number | null;
};

const fmt = (value: number) => Number(value || 0).toLocaleString("id-ID");
const dateValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function getPeriodRange(period: Period, value: string) {
  const now = new Date();
  let start: Date;
  if (period === "year") start = new Date(Number(value) || now.getFullYear(), 0, 1);
  else if (period === "month") {
    const [year, month] = value.split("-").map(Number);
    start = new Date(year || now.getFullYear(), (month || 1) - 1, 1);
  } else {
    const [year, month, day] = value.split("-").map(Number);
    start = new Date(year || now.getFullYear(), (month || 1) - 1, day || 1);
  }
  const end = new Date(start);
  if (period === "day") end.setDate(end.getDate() + 1);
  else if (period === "month") end.setMonth(end.getMonth() + 1);
  else end.setFullYear(end.getFullYear() + 1);
  return { from: start.toISOString(), to: end.toISOString() };
}

export default function DashboardPage() {
  const items = useSyncExternalStore(subscribeItems, getItemsSnapshot, getServerItemsSnapshot);
  const today = dateValue(new Date());
  const [period, setPeriod] = useState<Period>("day");
  const [periodValue, setPeriodValue] = useState(today);
  const [report, setReport] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailKey, setDetailKey] = useState<ReportRow | null>(null);
  const [details, setDetails] = useState<DetailRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOffset, setDetailOffset] = useState(0);
  const [hasMoreDetails, setHasMoreDetails] = useState(false);
  const range = useMemo(() => getPeriodRange(period, periodValue), [period, periodValue]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError("");
    setReport([]);
    try {
      const { data, error: rpcError } = await createClient().rpc("admin_verification_report", { p_from: range.from, p_to: range.to });
      if (rpcError) throw rpcError;
      setReport((data ?? []) as ReportRow[]);
    } catch (cause) {
      setReport([]);
      setError(cause instanceof Error ? cause.message : "Laporan gagal dimuat.");
    } finally { setLoading(false); }
  }, [range.from, range.to]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadReport(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadReport]);

  const totals = useMemo(() => report.reduce((acc, row) => ({
    scans: acc.scans + Number(row.scan_count || 0),
    matches: acc.matches + Number(row.matching_count || 0),
    mismatches: acc.mismatches + Number(row.mismatch_count || 0),
    sets: acc.sets + Number(row.set_total || 0),
  }), { scans: 0, matches: 0, mismatches: 0, sets: 0 }), [report]);

  const loadDetails = async (row: ReportRow, offset = 0, append = false) => {
    setDetailKey(row);
    if (!append) {
      setDetails([]);
      setDetailOffset(0);
      setHasMoreDetails(false);
    }
    setDetailLoading(true);
    try {
      const { data, error: rpcError } = await createClient().rpc("admin_verification_report_details", {
        p_from: range.from, p_to: range.to, p_scan_date: row.scan_date,
        p_item_id: row.item_id, p_part_no: row.part_no, p_operator_name: row.operator_name,
        p_shift_no: row.shift_no, p_limit: 50, p_offset: offset,
      });
      if (rpcError) throw rpcError;
      const rows = (data ?? []) as DetailRow[];
      setDetails((current) => append ? [...current, ...rows] : rows);
      setDetailOffset(offset + rows.length);
      setHasMoreDetails(rows.length === 50);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Detail laporan gagal dimuat.");
      if (!append) setDetailKey(null);
    } finally { setDetailLoading(false); }
  };

  const controlStyle = { border: "1px solid #cbd5e1", borderRadius: 9, padding: "10px 12px", color: "#334155", background: "white", fontSize: 14 } as const;

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: "0 auto", animation: "fadeIn 0.3s ease-out" }}>
      <header style={{ marginBottom: 22 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>Dashboard</h1>
        <p style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>Ringkasan data item dan laporan verifikasi barcode.</p>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14, marginBottom: 18 }}>
        {[
          { label: "Part terdaftar", value: fmt(items.length), icon: Package, color: "#0E3B8F", bg: "#eff6ff" },
          { label: "Total set terdaftar", value: `${fmt(items.reduce((sum, item) => sum + item.totalSet, 0))} set`, icon: FileSpreadsheet, color: "#16a34a", bg: "#f0fdf4" },
          { label: "Box diverifikasi", value: fmt(totals.scans), icon: ScanLine, color: "#0E3B8F", bg: "#eff6ff" },
          { label: "Set terverifikasi", value: `${fmt(totals.sets)} set`, icon: FileSpreadsheet, color: "#7c3aed", bg: "#f5f3ff" },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} style={{ background: "white", borderRadius: 14, padding: 18, boxShadow: "0 1px 4px rgba(0,0,0,0.07)", display: "flex", alignItems: "center", gap: 13 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: bg, display: "grid", placeItems: "center", flexShrink: 0 }}><Icon size={21} color={color} /></div>
            <div><div style={{ fontSize: 23, fontWeight: 800, color: "#0f172a" }}>{loading ? "…" : value}</div><div style={{ fontSize: 12, color: "#64748b", marginTop: 3 }}>{label}</div></div>
          </div>
        ))}
      </div>

      <section style={{ background: "white", borderRadius: 14, padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.07)", marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 16 }}>
          <div><h2 style={{ color: "#0f172a", fontSize: 17, fontWeight: 800 }}>Laporan Verifikasi Barcode</h2><p style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>Pantau tanggal, petugas, shift, hasil scan, dan jumlah set.</p></div>
          <button onClick={() => void loadReport()} style={{ ...controlStyle, display: "inline-flex", gap: 8, alignItems: "center", cursor: "pointer", fontWeight: 700 }}><RefreshCw size={15} /> Muat ulang</button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: 12, background: "#f8fafc", borderRadius: 10, marginBottom: 14 }}>
          <CalendarDays size={18} color="#64748b" />
          <select aria-label="Jenis periode laporan" value={period} onChange={(event) => {
            const next = event.target.value as Period;
            setPeriod(next);
            setPeriodValue(next === "year" ? String(new Date().getFullYear()) : next === "month" ? today.slice(0, 7) : today);
            setDetailKey(null);
          }} style={controlStyle}>
            <option value="day">Harian</option><option value="month">Bulanan</option><option value="year">Tahunan</option>
          </select>
          <input aria-label="Tanggal laporan" type={period === "year" ? "number" : period === "month" ? "month" : "date"} min={period === "year" ? "2000" : undefined} max={period === "year" ? "2100" : undefined} value={periodValue} onChange={(event) => { setPeriodValue(event.target.value); setDetailKey(null); }} style={controlStyle} />
          <span style={{ color: "#64748b", fontSize: 12 }}>Sesuai tanggal scan (WIB)</span>
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", margin: "0 0 14px", fontSize: 12, fontWeight: 750 }}>
          <span style={{ color: "#15803d" }}>Sesuai {loading ? "…" : fmt(totals.matches)}</span>
          <span style={{ color: "#b91c1c" }}>Tidak sesuai {loading ? "…" : fmt(totals.mismatches)}</span>
          <span style={{ color: "#b45309" }}>Belum terdaftar {loading ? "…" : fmt(report.reduce((sum, row) => sum + Number(row.unregistered_count || 0), 0))}</span>
        </div>
        {error && <div role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 9, padding: 12, fontSize: 13, marginBottom: 14 }}>Laporan belum tersedia. Jalankan migrasi <strong>202612090001_verification_report.sql</strong> di Supabase, lalu muat ulang. {error}</div>}

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050, fontSize: 12 }}>
            <thead><tr style={{ color: "#64748b", textAlign: "left", background: "#f8fafc" }}>
              {["Tanggal", "Nama petugas", "Shift", "Part No", "Nama Part", "Tujuan", "Scan", "Sesuai", "Tidak sesuai", "Set", "Detail"].map((title) => <th key={title} style={{ padding: "11px 9px", borderBottom: "1px solid #e2e8f0", fontWeight: 750, whiteSpace: "nowrap" }}>{title}</th>)}
            </tr></thead>
            <tbody>
              {!loading && report.map((row, index) => <tr key={`${row.scan_date}-${row.operator_name}-${row.shift_no}-${row.item_id ?? row.part_no}-${row.destination}-${index}`}>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9", whiteSpace: "nowrap" }}>{new Date(`${row.scan_date}T00:00:00`).toLocaleDateString("id-ID")}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9", fontWeight: 700 }}>{row.operator_name}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9" }}>{row.shift_no ? `Shift ${row.shift_no}` : "Belum dicatat"}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9", color: "#0E3B8F", fontWeight: 750, whiteSpace: "nowrap" }}>{row.part_no}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9" }}>{row.part_name}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9" }}>{row.destination || "—"}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9", textAlign: "center" }}>{fmt(row.scan_count)}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9", color: "#15803d", textAlign: "center" }}>{fmt(row.matching_count)}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9", color: "#b91c1c", textAlign: "center" }}>{fmt(row.mismatch_count)}</td>
                <td style={{ padding: "11px 9px", borderBottom: "1px solid #f1f5f9", whiteSpace: "nowrap" }}>{fmt(row.set_total)} set</td>
                <td style={{ padding: "8px 9px", borderBottom: "1px solid #f1f5f9" }}><button onClick={() => void loadDetails(row)} style={{ ...controlStyle, padding: "7px 9px", cursor: "pointer", fontSize: 11 }}>Lihat detail</button></td>
              </tr>)}
              {loading && <tr><td colSpan={11} style={{ padding: 26, textAlign: "center", color: "#64748b" }}>Memuat laporan…</td></tr>}
              {!loading && !error && report.length === 0 && <tr><td colSpan={11} style={{ padding: 26, textAlign: "center", color: "#64748b" }}>Belum ada hasil verifikasi pada periode ini.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {detailKey && <section style={{ background: "white", borderRadius: 14, padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.07)", marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div><h2 style={{ color: "#0f172a", fontSize: 16, fontWeight: 800 }}>Detail Hasil Verifikasi</h2><p style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>{detailKey.scan_date} · {detailKey.operator_name} · {detailKey.shift_no ? `Shift ${detailKey.shift_no}` : "Shift belum dicatat"} · {detailKey.part_no}</p></div>
          <button onClick={() => setDetailKey(null)} style={{ ...controlStyle, cursor: "pointer" }}>Tutup</button>
        </div>
        {detailLoading && details.length === 0 ? <p style={{ color: "#64748b", padding: 16 }}>Memuat detail…</p> : details.length === 0 ? <p style={{ color: "#64748b", padding: 16 }}>Belum ada detail.</p> : <div style={{ display: "grid", gap: 8 }}>
          {details.map((row, index) => <article key={`${row.scanned_at}-${row.barcode_code}-${index}`} style={{ padding: 12, border: "1px solid #e2e8f0", borderRadius: 9, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, fontSize: 12 }}>
            <div><small style={{ color: "#64748b" }}>Tanggal & waktu</small><div style={{ fontWeight: 700, marginTop: 3 }}>{new Date(row.scanned_at).toLocaleString("id-ID")}</div></div>
            <div><small style={{ color: "#64748b" }}>Hasil</small><div style={{ fontWeight: 800, color: row.scan_result === "match" ? "#15803d" : row.scan_result === "mismatch" ? "#b91c1c" : "#b45309", marginTop: 3 }}>{row.scan_result === "match" ? "SESUAI" : row.scan_result === "mismatch" ? "TIDAK SESUAI" : "BELUM TERDAFTAR"}</div></div>
            <div><small style={{ color: "#64748b" }}>Kode terbaca</small><div style={{ overflowWrap: "anywhere", marginTop: 3 }}>{row.scanned_part_no || "Belum dikenali"}</div></div>
            <div><small style={{ color: "#64748b" }}>Jumlah set</small><div style={{ fontWeight: 700, marginTop: 3 }}>{row.set_count == null ? "—" : `${fmt(row.set_count)} set`}</div></div>
            <div><small style={{ color: "#64748b" }}>Barcode</small><div style={{ overflowWrap: "anywhere", marginTop: 3 }}>{row.barcode_code}</div></div>
          </article>)}
        </div>}
        {hasMoreDetails && <button onClick={() => void loadDetails(detailKey, detailOffset, true)} disabled={detailLoading} style={{ ...controlStyle, display: "inline-flex", gap: 7, alignItems: "center", cursor: "pointer", marginTop: 13, opacity: detailLoading ? 0.6 : 1 }}>{detailLoading ? "Memuat…" : "Muat 50 berikutnya"} <ChevronDown size={15} /></button>}
      </section>}

      <section style={{ background: "white", borderRadius: 14, padding: 22, boxShadow: "0 1px 4px rgba(0,0,0,0.07)" }}>
        <div style={{ width: 46, height: 46, borderRadius: 12, background: "#fff7ed", display: "grid", placeItems: "center", marginBottom: 14 }}><ScanLine size={22} color="#ea8500" /></div>
        <h2 style={{ color: "#0f172a", fontSize: 17, fontWeight: 800 }}>Periksa tipe barang sebelum masuk palet</h2>
        <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6, maxWidth: 680, marginTop: 6, marginBottom: 18 }}>Pilih part yang seharusnya, isi nama petugas dan shift, lalu scan barcode box satu per satu.</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <Link href="/admin/scan" style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#0E3B8F", color: "white", textDecoration: "none", borderRadius: 9, padding: "10px 15px", fontSize: 13, fontWeight: 700 }}>Mulai scan <ArrowRight size={16} /></Link>
          <Link href="/admin/items" style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "white", color: "#0E3B8F", textDecoration: "none", border: "1px solid #cbd5e1", borderRadius: 9, padding: "10px 15px", fontSize: 13, fontWeight: 700 }}>Buka Data Item</Link>
        </div>
      </section>
    </div>
  );
}
