"use client";
import Link from "next/link";

import { useState, useSyncExternalStore } from "react";
import {
  Package,
  TrendingUp,
  Layers,
  Calendar,
} from "lucide-react";
import { getItemsSnapshot, getServerItemsSnapshot, subscribeItems } from "../../lib/items-store";
import { getOutgoingSnapshot, getServerOutgoingSnapshot, subscribeOutgoing } from "../../lib/outgoing-store";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";

const PIE_COLORS = ["#0E3B8F", "#F28C00", "#22c55e", "#a855f7"];

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  bg,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  color: string;
  bg: string;
}) {
  return (
    <div
      style={{
        background: "white",
        borderRadius: "14px",
        padding: "20px",
        boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        transition: "box-shadow 0.15s",
        cursor: "default",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div
          style={{
            width: "44px",
            height: "44px",
            borderRadius: "12px",
            background: bg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon size={21} color={color} />
        </div>
      </div>
      <div>
        <div style={{ fontSize: "26px", fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }}>
          {value}
        </div>
        <div style={{ color: "#94a3b8", fontSize: "13px", marginTop: "4px" }}>{label}</div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [chartPeriod, setChartPeriod] = useState<"7d" | "30d" | "3m">("7d");
  const items = useSyncExternalStore(subscribeItems, getItemsSnapshot, getServerItemsSnapshot);
  const outgoing = useSyncExternalStore(subscribeOutgoing, getOutgoingSnapshot, getServerOutgoingSnapshot);
  const today = new Date();
  const periodDays = chartPeriod === "7d" ? 7 : chartPeriod === "30d" ? 30 : 90;
  const dateParts = (date: Date) => Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date).map((part) => [part.type, part.value]));
  const dayKey = (date: Date) => {
    const parts = dateParts(date);
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
  const todayParts = dateParts(today);
  const chartData = Array.from({ length: periodDays }, (_, index) => {
    const date = new Date(Date.UTC(Number(todayParts.year), Number(todayParts.month) - 1, Number(todayParts.day) - (periodDays - index - 1), 5));
    const qty = outgoing.filter((record) => dayKey(new Date(record.scannedAt)) === dayKey(date)).reduce((sum, record) => sum + record.qty, 0);
    return { day: new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", ...(periodDays > 7 ? { month: "short" as const } : {}) }).format(date), keluar: qty };
  });
  const totalKeluar = outgoing.reduce((sum, record) => sum + record.qty, 0);
  const qtyHariIni = outgoing.filter((record) => dayKey(new Date(record.scannedAt)) === dayKey(today)).reduce((sum, record) => sum + record.qty, 0);
  const boxesByPart = new Map<string, number>();
  items.forEach((item) => boxesByPart.set(item.partNo.replace(/\s/g, "").toUpperCase(), item.boxCount));
  const keluarByPart = new Map<string, Set<number>>();
  outgoing.forEach((record) => {
    const key = record.partNo.replace(/\s/g, "").toUpperCase();
    if (!keluarByPart.has(key)) keluarByPart.set(key, new Set());
    keluarByPart.get(key)?.add(record.boxNumber);
  });
  const boxTersedia = Array.from(boxesByPart, ([partNo, count]) => Math.max(0, count - (keluarByPart.get(partNo)?.size ?? 0))).reduce((sum, count) => sum + count, 0);
  const destinations = new Map<string, number>();
  outgoing.forEach((record) => destinations.set(record.destination, (destinations.get(record.destination) ?? 0) + record.qty));
  const pieData = Array.from(destinations, ([name, value]) => ({ name, value }));
  const recentData = outgoing.slice(0, 8);
  const todayLabel = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(today);

  return (
    <div style={{ padding: "24px", maxWidth: "1200px", animation: "fadeIn 0.3s ease-out" }}>
      {/* Page header */}
      <div style={{ marginBottom: "24px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 800, color: "#0f172a" }}>Dashboard</h1>
        <div style={{ color: "#94a3b8", fontSize: "13px", marginTop: "2px", display: "flex", alignItems: "center", gap: "6px" }}>
          <Calendar size={13} />
          {todayLabel} · Ringkasan dari data lokal
        </div>
      </div>

      {/* Stat cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        <StatCard
          icon={Package}
          label="Total Barang Keluar"
          value={`${totalKeluar.toLocaleString("id-ID")} pcs`}
          color="#0E3B8F"
          bg="#eff6ff"
        />
        <StatCard
          icon={TrendingUp}
          label="Qty Keluar Hari Ini"
          value={`${qtyHariIni.toLocaleString("id-ID")} pcs`}
          color="#F28C00"
          bg="#fff7ed"
        />
        <StatCard
          icon={Layers}
          label="Total Box Aktif"
          value={boxTersedia.toLocaleString("id-ID")}
          color="#22c55e"
          bg="#f0fdf4"
        />
        <StatCard
          icon={Layers}
          label="Part Terdaftar"
          value={String(items.length)}
          color="#a855f7"
          bg="#faf5ff"
        />
      </div>

      {/* Charts row */}
      <div className="admin-dashboard-layout" style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 320px",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        {/* Area chart */}
        <div
          style={{
            background: "white",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a" }}>Barang Keluar</div>
              <div style={{ color: "#94a3b8", fontSize: "12px" }}>Jumlah pcs per hari</div>
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              {(["7d", "30d", "3m"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setChartPeriod(p)}
                  style={{
                    padding: "5px 12px",
                    borderRadius: "6px",
                    border: "1px solid #e2e8f0",
                    background: chartPeriod === p ? "#0E3B8F" : "white",
                    color: chartPeriod === p ? "white" : "#64748b",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 0.15s",
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          {outgoing.length === 0 && <div style={{ color: "#94a3b8", fontSize: "12px", marginBottom: "8px" }}>Belum ada data scan keluar.</div>}
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorKeluar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0E3B8F" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="#0E3B8F" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="day" interval={periodDays > 30 ? 8 : periodDays > 7 ? 3 : 0} tick={{ fontSize: 12, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  borderRadius: "10px",
                  border: "1px solid #e2e8f0",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                  fontSize: "13px",
                }}
              />
              <Area type="monotone" dataKey="keluar" name="Keluar" stroke="#0E3B8F" strokeWidth={2.5} fill="url(#colorKeluar)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Pie chart */}
        <div
          style={{
            background: "white",
            borderRadius: "14px",
            padding: "20px",
            boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a", marginBottom: "4px" }}>
            Keluar per Tujuan
          </div>
          <div style={{ color: "#94a3b8", fontSize: "12px", marginBottom: "12px" }}>
            Distribusi jumlah pcs per tujuan
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={45}
                outerRadius={70}
                paddingAngle={3}
                dataKey="value"
              >
                {pieData.map((_, i) => (
                  <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => [`${v} pcs`, ""]} />
            </PieChart>
          </ResponsiveContainer>
          {pieData.length === 0 ? <div style={{ color: "#94a3b8", fontSize: "12px", textAlign: "center" }}>Belum ada data tujuan.</div> : <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {pieData.map((entry, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <div style={{ width: "10px", height: "10px", borderRadius: "3px", background: PIE_COLORS[i % PIE_COLORS.length] }} />
                  <span style={{ fontSize: "12px", color: "#64748b" }}>{entry.name}</span>
                </div>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#0f172a" }}>
                  {entry.value.toLocaleString()}
                </span>
              </div>
            ))}
          </div>}
        </div>
      </div>

      {/* Recent barang keluar table */}
      <div
        style={{
          background: "white",
          borderRadius: "14px",
          boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "18px 20px",
            borderBottom: "1px solid #f1f5f9",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a" }}>
              Barang Keluar Terbaru
            </div>
            <div style={{ color: "#94a3b8", fontSize: "12px" }}>Scan keluar terbaru</div>
          </div>
          <Link href="/admin/scan" style={{ background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: "8px", padding: "7px 14px", fontSize: "13px", fontWeight: 600, color: "#64748b", textDecoration: "none" }}>Lihat Semua</Link>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "#f8fafc" }}>
                {["Kode Box", "Nama Part", "Tujuan", "Qty", "Waktu"].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "10px 16px",
                      textAlign: "left",
                      fontSize: "12px",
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
              {recentData.length === 0 ? (
                <tr><td colSpan={5} style={{ padding: "28px", textAlign: "center", color: "#94a3b8" }}>Belum ada barang keluar tercatat.</td></tr>
              ) : recentData.map((row) => (
                <tr
                  key={row.code}
                  style={{
                    borderTop: "1px solid #f1f5f9",
                    transition: "background 0.1s",
                  }}
                  onMouseOver={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = "#f8fafc")}
                  onMouseOut={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = "transparent")}
                >
                  <td style={{ padding: "12px 16px" }}>
                    <span style={{ fontWeight: 700, fontSize: "13px", color: "#0E3B8F", fontFamily: "monospace" }}>
                      {row.code}
                    </span>
                  </td>
                  <td style={{ padding: "12px 16px", fontSize: "13px", color: "#1e293b", maxWidth: "200px" }}>
                    {row.partName}
                  </td>
                  <td style={{ padding: "12px 16px" }}>
                    <span
                      style={{
                        background: "#dbeafe",
                        color: "#1d4ed8",
                        padding: "3px 10px",
                        borderRadius: "999px",
                        fontSize: "12px",
                        fontWeight: 600,
                      }}
                    >
                      {row.destination}
                    </span>
                  </td>
                  <td style={{ padding: "12px 16px", fontSize: "13px", color: "#1e293b", fontWeight: 600 }}>
                    {row.qty} pcs
                  </td>
                  <td style={{ padding: "12px 16px", fontSize: "13px", color: "#64748b" }}>{new Date(row.scannedAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}</td>
                  
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
