# MMP Barcode Tracker

> **PT Mitra Metal Perkasa** — Sistem Pelacakan Barang Berbasis QR Code  
> Built with **Next.js 16 + Tailwind CSS 4 + Recharts + Lucide React**

---

## Cara Jalankan

```bash
# Di folder ini
cp .env.example .env.local
# Isi URL dan publishable key dari Supabase ke .env.local
npm run dev
```

Buka http://localhost:3000

---

## Halaman yang Tersedia

| URL | Siapa | Deskripsi |
|-----|-------|-----------|
| `/` | Publik | Landing page |
| `/login` | Admin | Login admin dengan email/password Supabase |
| `/track/[id]` | Customer | Scan QR → lihat data box, tanpa login |
| `/admin/dashboard` | Admin | Statistik, grafik barang keluar, tabel |
| `/admin/items` | Admin | Tambah item & jadwal pengiriman |
| `/admin/print` | Admin | Cetak QR label per box & palet |
| `/admin/scan` | Admin | Catat barang keluar via scan QR |

---

## Database Supabase

Jalankan semua file SQL di `supabase/migrations` melalui Supabase SQL Editor secara berurutan berdasarkan nama file. Migrasi terbaru mengganti kolom jumlah menjadi `total_set` dan `set_count` tanpa mengubah nilai yang sudah tersimpan. Migrasi tersebut juga mengizinkan penghapusan item beserta barcode yang belum tercatat keluar; item dengan riwayat barang keluar tetap dilindungi. Buat akun admin melalui Authentication, lalu beri akun itu role `admin` pada `app_metadata` agar kebijakan RLS mengizinkan akses admin.

Atur `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` di `.env.local` untuk lokal dan pada Environment Variables Vercel untuk deployment. Jangan gunakan atau mempublikasikan `service_role` key.

## Contoh URL Tracking

- http://localhost:3000/b/<kode-barcode>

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
