"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowRight, FileSpreadsheet, Package, ScanLine } from "lucide-react";
import { getItemsSnapshot, getServerItemsSnapshot, subscribeItems } from "../../lib/items-store";

export default function DashboardPage() {
  const items = useSyncExternalStore(subscribeItems, getItemsSnapshot, getServerItemsSnapshot);
  const totalQty = items.reduce((sum, item) => sum + item.totalQty, 0);

  return (
    <div style={{ padding: 24, maxWidth: 1100, animation: "fadeIn 0.3s ease-out" }}>
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>Dashboard</h1>
        <p style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>Ringkasan data item dan verifikasi barcode.</p>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 20 }}>
        {[
          { label: "Part terdaftar", value: items.length.toLocaleString("id-ID"), icon: Package, color: "#0E3B8F", bg: "#eff6ff" },
          { label: "Total qty terdaftar", value: `${totalQty.toLocaleString("id-ID")} pcs`, icon: FileSpreadsheet, color: "#16a34a", bg: "#f0fdf4" },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} style={{ background: "white", borderRadius: 14, padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.07)", display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 46, height: 46, borderRadius: 12, background: bg, display: "grid", placeItems: "center", flexShrink: 0 }}><Icon size={22} color={color} /></div>
            <div><div style={{ fontSize: 24, fontWeight: 800, color: "#0f172a" }}>{value}</div><div style={{ fontSize: 12, color: "#64748b", marginTop: 3 }}>{label}</div></div>
          </div>
        ))}
      </div>

      <section style={{ background: "white", borderRadius: 14, padding: 22, boxShadow: "0 1px 4px rgba(0,0,0,0.07)" }}>
        <div style={{ width: 46, height: 46, borderRadius: 12, background: "#fff7ed", display: "grid", placeItems: "center", marginBottom: 14 }}><ScanLine size={22} color="#ea8500" /></div>
        <h2 style={{ color: "#0f172a", fontSize: 17, fontWeight: 800 }}>Pastikan tipe part sebelum disusun ke palet</h2>
        <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6, maxWidth: 680, marginTop: 6, marginBottom: 18 }}>
          Pilih part yang seharusnya, lalu scan label barang. Sistem membaca detail barcode dan memberi tanda jika part yang discan berbeda.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <Link href="/admin/scan" style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#0E3B8F", color: "white", textDecoration: "none", borderRadius: 9, padding: "10px 15px", fontSize: 13, fontWeight: 700 }}>Mulai verifikasi <ArrowRight size={16} /></Link>
          <Link href="/admin/items" style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "white", color: "#0E3B8F", textDecoration: "none", border: "1px solid #cbd5e1", borderRadius: 9, padding: "10px 15px", fontSize: 13, fontWeight: 700 }}>Buka Data Item</Link>
        </div>
      </section>
    </div>
  );
}
