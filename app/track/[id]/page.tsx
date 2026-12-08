"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import { Calendar, Factory, Hash, Package, QrCode } from "lucide-react";
import { createClient } from "../../lib/supabase/client";

type BarcodeDetails = {
  code: string;
  part_no: string;
  part_name: string;
  plan: string;
  destination: string;
  set_count?: number;
  total_set?: number;
  qty?: number;
  total_qty?: number;
  total_box: number;
  box_number: number;
  lot_no: string;
  slip_no: string;
  delivery_at: string | null;
};

export default function TrackPage() {
  const params = useParams<{ id: string }>();
  const code = decodeURIComponent(params.id ?? "").replace(/\s/g, "").toUpperCase();
  const [data, setData] = useState<BarcodeDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | undefined;
    const load = async () => {
      try {
        const supabase = createClient();
        let { data: row, error: queryError } = await supabase
          .from("barcodes")
          .select("code, part_no, part_name, plan, destination, set_count, total_set, total_box, box_number, lot_no, slip_no, delivery_at")
          .eq("code", code)
          .maybeSingle();
        if (queryError && (queryError.code === "42703" || queryError.code === "PGRST204" || /set_count|total_set/i.test(queryError.message))) {
          const legacy = await supabase
            .from("barcodes")
            .select("code, part_no, part_name, plan, destination, qty, total_qty, total_box, box_number, lot_no, slip_no, delivery_at")
            .eq("code", code)
            .maybeSingle();
          queryError = legacy.error;
          row = legacy.data as typeof row;
          if (row) {
            row.set_count = (legacy.data as unknown as { qty: number }).qty;
            row.total_set = (legacy.data as unknown as { total_qty: number }).total_qty;
          }
        }
        if (queryError) throw queryError;
        if (active) {
          setData(row as BarcodeDetails | null);
          setLoading(false);
        }
        channel = supabase
          .channel(`barcode-${code}`)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "barcodes",
            filter: `code=eq.${code}`,
          }, (payload) => {
            if (active) setData(payload.new as BarcodeDetails);
          })
          .subscribe();
      } catch {
        if (active) {
          setError("Detail barcode gagal dimuat. Coba lagi beberapa saat.");
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
      if (channel) void createClient().removeChannel(channel);
    };
  }, [code]);

  if (loading) return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f0f4f8", color: "#64748b" }}>Memuat detail barang…</main>;
  if (error || !data) return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#f0f4f8", color: "#475569" }}>
      <div style={{ textAlign: "center", maxWidth: 360 }}><QrCode size={38} color="#94a3b8" /><h1 style={{ fontSize: 20, margin: "14px 0 8px" }}>Barcode tidak ditemukan</h1><p>{error || `Kode ${code} belum terdaftar di sistem.`}</p></div>
    </main>
  );

  const rows = [
    { icon: Factory, label: "Plan Code", value: data.plan || "—" },
    { icon: Factory, label: "Destination", value: data.destination },
    { icon: Hash, label: "Slip No", value: data.slip_no || "—" },
    { icon: Calendar, label: "Jadwal kirim", value: data.delivery_at ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(data.delivery_at)) : "—" },
    { icon: Hash, label: "KD Lot Number", value: data.lot_no || "—" },
  ];

  return (
    <main style={{ minHeight: "100vh", background: "#f0f4f8", paddingBottom: 28 }}>
      <header style={{ background: "linear-gradient(135deg,#0e3b8f,#1a4fa0)", color: "white", padding: "14px 18px" }}>
        <div style={{ maxWidth: 480, margin: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <Image src="/mmp-logo.png" alt="Logo MMP" width={36} height={36} style={{ objectFit: "contain", background: "white", borderRadius: 9, padding: 3 }} />
          <div><strong style={{ display: "block", fontSize: 14 }}>PT Mitra Metal Perkasa</strong><span style={{ fontSize: 11, opacity: .75 }}>Karawang · Data Barang</span></div>
        </div>
      </header>

      <section style={{ maxWidth: 480, margin: "18px auto", padding: "0 14px" }}>
        <article style={{ background: "white", borderRadius: 18, padding: 18, boxShadow: "0 4px 18px #0f172a12" }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <span style={{ borderRadius: 999, background: "#fff7ed", color: "#c65d00", padding: "5px 10px", fontSize: 11, fontWeight: 700 }}>BOX {data.box_number} / {data.total_box}</span>
          </div>
          <h1 style={{ margin: 0, color: "#0f172a", fontSize: 19, lineHeight: 1.3 }}>{data.part_name}</h1>
          <div style={{ color: "#0e3b8f", fontWeight: 700, fontSize: 13, marginTop: 5 }}>{data.part_no}</div>
          <div style={{ height: 1, background: "#e8eef6", margin: "14px 0" }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div style={{ background: "#fff", borderRadius: 14, padding: "13px 14px", boxShadow: "0 2px 10px #0f172a12" }}><span style={{ display: "block", color: "#64748b", fontSize: 11 }}>Isi box ini</span><strong style={{ color: "#0e3b8f", fontSize: 22 }}>{data.set_count}</strong><span style={{ color: "#64748b", fontSize: 11, marginLeft: 5 }}>set</span></div>
            <div style={{ background: "#155aa4", borderRadius: 14, padding: "13px 14px", color: "white" }}><span style={{ display: "block", opacity: .8, fontSize: 11 }}>Total pengiriman</span><strong style={{ fontSize: 20 }}>{data.total_set}</strong><span style={{ opacity: .85, fontSize: 11, marginLeft: 5 }}>set / {data.total_box} box</span></div>
          </div>
        </article>

        <article style={{ background: "white", borderRadius: 18, padding: "8px 16px", marginTop: 14, boxShadow: "0 3px 14px #0f172a0d" }}>
          {rows.map(({ icon: Icon, label, value }, index) => (
            <div key={label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "13px 0", borderBottom: index < rows.length - 1 ? "1px solid #eef2f7" : 0 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, color: "#718096", fontSize: 12 }}><Icon size={14} />{label}</span>
              <strong style={{ color: "#1e293b", fontSize: 12, textAlign: "right" }}>{value}</strong>
            </div>
          ))}
          <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "12px 0", color: "#64748b", fontSize: 11 }}><Package size={14} />Kode box: <strong style={{ marginLeft: "auto", fontFamily: "monospace", color: "#1e293b" }}>{data.code}</strong></div>
        </article>
        <p style={{ fontSize: 11, lineHeight: 1.5, color: "#64748b", padding: "12px 8px" }}>Informasi barcode ini bersumber dari sistem MMP.</p>
      </section>
    </main>
  );
}
