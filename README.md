# MMP Barcode Tracker

> **PT Mitra Metal Perkasa** — Sistem Pelacakan Barang Berbasis QR Code  
> Built with **Next.js 16 + Tailwind CSS 4 + Recharts + Lucide React**

---

## Cara Jalankan

```bash
# Di folder ini
npm run dev
```

Buka http://localhost:3000

---

## Halaman yang Tersedia

| URL | Siapa | Deskripsi |
|-----|-------|-----------|
| `/` | Publik | Landing page |
| `/login` | Admin | Login form (user: `admin` / pass: `admin123`) |
| `/track/[id]` | Customer | Scan QR → lihat data box, tanpa login |
| `/admin/dashboard` | Admin | Statistik, grafik barang keluar, tabel |
| `/admin/items` | Admin | Tambah item & jadwal pengiriman |
| `/admin/print` | Admin | Cetak QR label per box & palet |
| `/admin/scan` | Admin | Catat barang keluar via scan QR |

---

## Contoh URL Tracking

- http://localhost:3000/track/67212SAA3002  
- http://localhost:3000/track/67212SAA3001

---

## Stack

- **Framework**: Next.js 16 (App Router, Turbopack)
- **Styling**: Tailwind CSS 4
- **Icons**: Lucide React
- **Charts**: Recharts
- **Language**: TypeScript

---

## Warna Brand

| Token | Hex | Digunakan |
|-------|-----|-----------|
| Primary | `#0E3B8F` | Sidebar, header, text utama |
| Accent | `#F28C00` | CTA button, badge, highlight |
| Success | `#22c55e` | Status keluar, badge sukses |
