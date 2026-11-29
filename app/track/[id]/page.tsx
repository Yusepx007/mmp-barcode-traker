"use client";

import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Suspense } from "react";
import {
  Package,
  MapPin,
  Calendar,
  Hash,
  Layers,
  Factory,
  ArrowLeft,
  Truck,
  QrCode,
  Info,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { getOutgoingSnapshot, getServerOutgoingSnapshot, recordOutgoing, subscribeOutgoing } from "../../lib/outgoing-store";

// Mock data — in production this comes from API based on QR code ID
const mockBoxData: Record<string, {
  boxCode: string;
  partNo: string;
  partName: string;
  plan: string;
  destination: string;
  qty: number;
  lot: string;
  deliveryDate: string;
  shift: string;
  status: string;
  paletCode: string;
  boxNumber: number;
  totalBox: number;
  slipNo?: string;
  timestamp: string;
}> = {
  "67212SAA3002": {
    boxCode: "67212SAA 3002",
    partNo: "HPM 034WE",
    partName: "PATCH R FR DOOR HINGE UP",
    plan: "HPM 034WE",
    destination: "PLANT 2",
    qty: 30,
    lot: "HPM 022016130009570",
    deliveryDate: "08-Oct-2024 • 08:30 WIB",
    shift: "Shift 1",
    status: "Keluar",
    paletCode: "64302TG4 T000H1",
    boxNumber: 24,
    totalBox: 180,
    timestamp: "08 Oct 2024, 09:15 WIB",
  },
  "67212SAA3001": {
    boxCode: "67212SAA 3001",
    partNo: "HPM 034WE",
    partName: "PATCH R FR DOOR HINGE UP",
    plan: "HPM 034WE",
    destination: "PLANT 2",
    qty: 30,
    lot: "HPM 022016130009570",
    deliveryDate: "08-Oct-2024 • 08:30 WIB",
    shift: "Shift 1",
    status: "Dalam Gudang",
    paletCode: "64302TG4 T000H1",
    boxNumber: 23,
    totalBox: 180,
    timestamp: "—",
  },
};

const generatedPartData = [
  { prefix: "HPM034WE", partNo: "HPM 034WE", partName: "PATCH R FR DOOR HINGE UP", destination: "PLANT 2", qty: 30, lot: "HPM 022016130009570", totalBox: 180 },
  { prefix: "HPM035WE", partNo: "HPM 035WE", partName: "PATCH L FR DOOR HINGE UP", destination: "PLANT 2", qty: 30, lot: "HPM 022016130009571", totalBox: 120 },
  { prefix: "HPM102", partNo: "HPM 102", partName: "INNER RR DOOR PANEL RH", destination: "PLANT 3", qty: 20, lot: "HPM 022016130009572", totalBox: 60 },
  { prefix: "HPM203", partNo: "HPM 203", partName: "OUTER SIDE PANEL LH", destination: "PLANT 1", qty: 24, lot: "HPM 022016130009573", totalBox: 90 },
];

function getGeneratedBoxData(id: string) {
  const match = /^(.*?)(\d{4})$/.exec(id);
  if (!match) return undefined;

  const part = generatedPartData.find((item) => item.prefix === match[1]);
  const boxNumber = Number(match[2]);
  if (!part || boxNumber < 1 || boxNumber > part.totalBox) return undefined;

  return {
    boxCode: id,
    partNo: part.partNo,
    partName: part.partName,
    plan: part.partNo,
    destination: part.destination,
    qty: part.qty,
    lot: part.lot,
    deliveryDate: "—",
    shift: "—",
    status: "Dalam Gudang",
    paletCode: "—",
    boxNumber,
    totalBox: part.totalBox,
    timestamp: "Belum ada aktivitas",
  };
}
function getQrBoxData(id: string, query: { get: (key: string) => string | null }) {
  const partNo = query.get("partNo");
  const partName = query.get("partName");
  const destination = query.get("destination");
  const plan = query.get("plan") ?? "—";
  const lot = query.get("lot") ?? "—";
  const slipNo = query.get("slipNo") ?? "—";
  const deliveryDate = query.get("deliveryDate") || "—";
  const qty = Number(query.get("qty"));
  const totalBox = Number(query.get("totalBox"));
  const boxNumber = Number(query.get("boxNumber"));

  if (!partNo || !partName || !destination || !Number.isFinite(qty) || qty < 1 || !Number.isInteger(totalBox) || totalBox < 1 || !Number.isInteger(boxNumber) || boxNumber < 1 || boxNumber > totalBox) {
    return undefined;
  }

  return {
    boxCode: id,
    partNo,
    partName,
    plan,
    destination,
    qty,
    lot,
    slipNo,
    deliveryDate,
    shift: "—",
    status: "Dalam Gudang",
    paletCode: "—",
    boxNumber,
    totalBox,
    timestamp: "Belum ada aktivitas",
  };
}
export default function TrackPage() {
  return (
    <Suspense fallback={
      <div style={{ minHeight: "100vh", background: "#f0f4f8", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
          <div style={{ width: "40px", height: "40px", border: "3px solid #0E3B8F", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
          <span style={{ color: "#64748b", fontSize: "14px" }}>Memuat data...</span>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    }>
      <TrackContent />
    </Suspense>
  );
}

function TrackContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const outgoingRecords = useSyncExternalStore(subscribeOutgoing, getOutgoingSnapshot, getServerOutgoingSnapshot);
  const id = params.id as string;
  const data = getQrBoxData(id, searchParams) ?? mockBoxData[id] ?? getGeneratedBoxData(id);
  const qrCode = id.replace(/\s/g, "").toUpperCase();
  const outgoing = outgoingRecords.find((record) => record.code.replace(/\s/g, "").toUpperCase() === qrCode);
  const isKeluar = !!outgoing || data?.status === "Keluar";

  useEffect(() => {
    if (!data || isKeluar) return;
    const syncStatus = (event: Event) => {
      const record = (event as CustomEvent<{ code: string; partNo: string; partName: string; destination: string; qty: number; boxNumber: number; scannedAt: string }>).detail;
      if (record.code.replace(/\s/g, "").toUpperCase() !== qrCode) return;
      recordOutgoing(record);
    };
    window.addEventListener("mmp-barcode-outgoing", syncStatus);
    const channel = new BroadcastChannel("mmp-barcode-outgoing");
    channel.addEventListener("message", syncStatus);
    return () => {
      window.removeEventListener("mmp-barcode-outgoing", syncStatus);
      channel.close();
    };
  }, [data, isKeluar, qrCode]);
  if (!data) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#f4f6f9",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "16px",
          padding: "24px",
        }}
      >
        <div
          style={{
            width: "72px",
            height: "72px",
            borderRadius: "50%",
            background: "#fee2e2",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <QrCode size={32} color="#dc2626" />
        </div>
        <h2 style={{ color: "#1e293b", fontWeight: 700, fontSize: "20px" }}>QR Tidak Ditemukan</h2>
        <p style={{ color: "#64748b", textAlign: "center", maxWidth: "300px" }}>
          Kode QR <strong>{id}</strong> tidak ditemukan dalam sistem. Pastikan QR code masih valid.
        </p>
        <Link
          href="/"
          style={{
            background: "#0E3B8F",
            color: "white",
            padding: "12px 24px",
            borderRadius: "8px",
            textDecoration: "none",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <ArrowLeft size={16} />
          Kembali
        </Link>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f0f4f8" }}>
      {/* Header */}
      <div
        style={{
          background: "linear-gradient(135deg, #0E3B8F 0%, #1a4fa0 100%)",
          padding: "0 20px",
          position: "sticky",
          top: 0,
          zIndex: 50,
        }}
      >
        <div
          style={{
            maxWidth: "480px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: "56px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ width: "36px", height: "36px", background: "white", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center", padding: "2px", flexShrink: 0, overflow: "hidden" }}>
              <Image src="/mmp-logo.png" alt="Logo PT Mitra Metal Perkasa" width={32} height={32} style={{ width: "32px", height: "32px", objectFit: "contain" }} priority />
            </div>
            <span style={{ color: "white", fontWeight: 700, fontSize: "15px" }}>
              PT Mitra Metal Perkasa
            </span>
          </div>
          <div
            style={{
              background: isKeluar ? "#dcfce7" : "#fef3c7",
              color: isKeluar ? "#16a34a" : "#d97706",
              padding: "4px 12px",
              borderRadius: "999px",
              fontSize: "12px",
              fontWeight: 700,
            }}
          >
            {isKeluar ? "✓ Sudah Keluar" : "● Dalam Gudang"}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: "480px", margin: "0 auto", padding: "20px 16px" }}>

        {/* Box Code Hero */}
        <div
          className="animate-fadein"
          style={{
            background: "white",
            borderRadius: "16px",
            padding: "24px",
            marginBottom: "16px",
            boxShadow: "0 2px 12px rgba(0,0,0,0.08)",
            border: "1px solid #e8f0fe",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontSize: "26px", fontWeight: 800, color: "#0E3B8F", letterSpacing: "-0.5px" }}>
                {data.boxCode}
              </div>
              <div style={{ color: "#64748b", fontSize: "14px", marginTop: "4px", fontWeight: 600 }}>
                {data.partName}
              </div>
            </div>

          </div>

          {/* Palet info */}
          <div
            style={{
              marginTop: "16px",
              background: "#f0f4ff",
              borderRadius: "8px",
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <Layers size={15} color="#0E3B8F" />
            <span style={{ fontSize: "12px", color: "#0E3B8F" }}>
              Total slip: <strong>{(data.qty * data.totalBox).toLocaleString()} pcs / {data.totalBox} box</strong>
            </span>
          </div>
        </div>

        {/* Detail info cards */}
        <div
          className="animate-fadein"
          style={{
            background: "white",
            borderRadius: "16px",
            padding: "20px",
            marginBottom: "16px",
            boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
          }}
        >
          <div
            style={{
              fontSize: "13px",
              fontWeight: 700,
              color: "#64748b",
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              marginBottom: "16px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Info size={14} />
            Detail Barang
          </div>

          {[
            { icon: Hash, label: "Part No.", value: data.partNo },
            { icon: Package, label: "Nama Part", value: data.partName },
            { icon: Layers, label: "Isi box ini", value: `${data.qty} pcs` },
            { icon: Factory, label: "Tujuan", value: data.destination },
            { icon: MapPin, label: "Plan", value: data.plan },
            { icon: Hash, label: "Slip No.", value: data.slipNo || "—" },
            { icon: Hash, label: "KD Lot Number", value: data.lot },
          ].map((row, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                paddingBottom: "12px",
                marginBottom: "12px",
                borderBottom: i < 6 ? "1px solid #f1f5f9" : "none",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <row.icon size={15} color="#94a3b8" />
                <span style={{ color: "#64748b", fontSize: "13px" }}>{row.label}</span>
              </div>
              <span style={{ color: "#1e293b", fontSize: "13px", fontWeight: 600, textAlign: "right", maxWidth: "60%" }}>
                {row.value}
              </span>
            </div>
          ))}
        </div>

        {/* Delivery info */}
        <div
          className="animate-fadein"
          style={{
            background: "white",
            borderRadius: "16px",
            padding: "20px",
            marginBottom: "16px",
            boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
          }}
        >
          <div
            style={{
              fontSize: "13px",
              fontWeight: 700,
              color: "#64748b",
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              marginBottom: "16px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Truck size={14} />
            Jadwal Pengiriman
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Calendar size={15} color="#94a3b8" />
              <span style={{ color: "#64748b", fontSize: "13px" }}>Tanggal</span>
            </div>
            <span style={{ color: "#1e293b", fontSize: "13px", fontWeight: 600 }}>{data.deliveryDate === "—" ? "—" : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.deliveryDate))}</span>
          </div>

        </div>

      </div>
    </div>
  );
}

