"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Plus,
  ScanLine,
  LogOut,
  Menu,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "../lib/supabase/client";

const navItems = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/admin/dashboard" },
  { label: "Data Item", icon: Plus, href: "/admin/items" },
  { label: "Verifikasi Barcode", icon: ScanLine, href: "/admin/scan" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [desktopSidebarVisible, setDesktopSidebarVisible] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authEmail, setAuthEmail] = useState("");

  useEffect(() => {
    if (pathname === "/admin/login") {
      return;
    }

    let active = true;
    const verifyAdmin = (user: { email?: string; app_metadata?: Record<string, unknown> } | null) => {
      if (!active) return;
      if (!user || user.app_metadata?.role !== "admin") {
        router.replace("/admin/login");
        return;
      }
      setAuthEmail(user.email ?? "");
      setAuthReady(true);
    };

    try {
      const supabase = createClient();
      void supabase.auth.getUser().then(({ data, error }) => {
        // A temporary Auth network failure is not proof that the session ended.
        if (!active || error) return;
        verifyAdmin(data.user);
      }).catch(() => {
        // Keep the current auth state; INITIAL_SESSION / auth events decide access.
      });
      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          verifyAdmin(session.user);
        } else if (_event === "INITIAL_SESSION" || _event === "SIGNED_OUT") {
          verifyAdmin(null);
        }
      });
      return () => { active = false; subscription.unsubscribe(); };
    } catch {
      router.replace("/admin/login");
      return () => { active = false; };
    }
  }, [pathname, router]);

  if (pathname === "/admin/login") return <>{children}</>;
  if (!authReady) return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#64748b" }}>Memeriksa sesi admin...</div>;

  const handleLogout = async () => {
    await createClient().auth.signOut();
    router.replace("/admin/login");
  };

  const renderSidebar = () => (
    <div
      style={{
        width: "220px",
        background: "linear-gradient(180deg, #0E3B8F 0%, #0a2d6e 100%)",
        display: "flex",
        flexDirection: "column",
        height: "100%",
        flexShrink: 0,
      }}
    >
      {/* Logo */}
      <div
        style={{
          padding: "24px 20px 20px",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ width: "38px", height: "38px", background: "white", borderRadius: "9px", display: "flex", alignItems: "center", justifyContent: "center", padding: "3px", flexShrink: 0, overflow: "hidden" }}>
            <Image src="/mmp-logo.png" alt="Logo MMP" width={32} height={32} style={{ width: "32px", height: "32px", objectFit: "contain" }} />
          </div>
          <div>
            <div style={{ color: "white", fontWeight: 800, fontSize: "14px", lineHeight: 1.1 }}>
              MMP Admin
            </div>
            <div style={{ color: "rgba(255,255,255,0.5)", fontSize: "11px" }}>
              Barcode Tracker
            </div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: "12px 10px", overflowY: "auto" }}>
        {navItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileSidebarOpen(false)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "10px 12px",
                borderRadius: "10px",
                marginBottom: "4px",
                textDecoration: "none",
                background: active ? "rgba(242, 140, 0, 0.2)" : "transparent",
                color: active ? "#F28C00" : "rgba(255,255,255,0.65)",
                fontWeight: active ? 700 : 500,
                fontSize: "13.5px",
                transition: "all 0.15s",
                borderLeft: active ? "3px solid #F28C00" : "3px solid transparent",
              }}
            >
              <item.icon size={17} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* User + logout */}
      <div style={{ padding: "16px 10px", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
        <div
          style={{
            padding: "10px 12px",
            borderRadius: "10px",
            background: "rgba(255,255,255,0.06)",
            marginBottom: "8px",
          }}
        >
          <div style={{ color: "rgba(255,255,255,0.8)", fontSize: "13px", fontWeight: 600 }}>
            Admin MMP
          </div>
          <div style={{ color: "rgba(255,255,255,0.4)", fontSize: "11px" }}>
            {authEmail || "Akun Admin"}
          </div>
        </div>
        <button
          onClick={handleLogout}
          style={{
            width: "100%",
            background: "rgba(239, 68, 68, 0.15)",
            color: "#fca5a5",
            border: "1px solid rgba(239,68,68,0.2)",
            borderRadius: "8px",
            padding: "9px 12px",
            fontSize: "13px",
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            transition: "background 0.15s",
          }}
        >
          <LogOut size={15} />
          Keluar
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", height: "100vh", overflow: "hidden" }}>
      {/* Desktop sidebar */}
      <div
        style={{
          display: "none",
          height: "100%",
          width: desktopSidebarVisible ? 220 : 0,
          overflow: "hidden",
          flexShrink: 0,
          transition: "width 0.2s ease",
        }}
        className="sidebar-desktop"
      >
        {renderSidebar()}
      </div>

      {/* Mobile sidebar overlay */}
      {mobileSidebarOpen && (
        <div
          className="sidebar-mobile-overlay"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            display: "flex",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(0,0,0,0.5)",
            }}
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div style={{ position: "relative", zIndex: 1, height: "100%" }}>
            {renderSidebar()}
          </div>
        </div>
      )}

      {/* Main content */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Top bar */}
        <div
          style={{
            height: "56px",
            background: "white",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            padding: "0 20px",
            gap: "12px",
            flexShrink: 0,
          }}
        >
          <button
            aria-label="Buka atau tutup menu"
            onClick={() => {
              if (window.matchMedia("(min-width: 768px)").matches) {
                setDesktopSidebarVisible((visible) => !visible);
              } else {
                setMobileSidebarOpen((open) => !open);
              }
            }}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "#0E3B8F",
              display: "flex",
              padding: "4px",
              borderRadius: "6px",
            }}
          >
            <Menu size={22} />
          </button>

          {/* Breadcrumb */}
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "#94a3b8" }}>
            <Image src="/mmp-logo.png" alt="Logo MMP" width={20} height={20} style={{ width: "20px", height: "20px", objectFit: "contain" }} />
            <span style={{ color: "#0E3B8F", fontWeight: 700 }}>MMP Admin</span>
            <ChevronRight size={14} />
            <span style={{ color: "#1e293b", fontWeight: 600 }}>
              {navItems.find((n) => n.href === pathname)?.label ?? "Dashboard"}
            </span>
          </div>

          <div style={{ flex: 1 }} />
          <div
            style={{
              width: "34px",
              height: "34px",
              background: "linear-gradient(135deg, #0E3B8F, #1a4fa0)",
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
              fontWeight: 700,
              fontSize: "13px",
              cursor: "default",
            }}
          >
            A
          </div>
        </div>

        {/* Page content */}
        <div style={{ flex: 1, overflowY: "auto", background: "#f4f6f9" }}>
          {children}
        </div>
      </div>

      <style>{`
        @media (min-width: 768px) {
          .sidebar-desktop {
            display: flex !important;
          }
          .sidebar-mobile-overlay {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
