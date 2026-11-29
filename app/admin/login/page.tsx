"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, User, Eye, EyeOff, AlertCircle } from "lucide-react";
import Image from "next/image";
import { createClient } from "../../lib/supabase/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { data, error: authError } = await createClient().auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      if (data.user.app_metadata.role !== "admin") {
        await createClient().auth.signOut();
        throw new Error("Akun ini belum diberi akses admin. Hubungi administrator.");
      }
      router.replace("/admin/dashboard");
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Login gagal. Periksa koneksi Supabase dan akun.");
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setError("");
    setNotice("");
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setError("Isi email admin dulu untuk menerima tautan reset password.");
      return;
    }
    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=/admin/reset-password`;
      const { error: resetError } = await createClient().auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
      if (resetError) throw resetError;
      setNotice("Jika email terdaftar, tautan reset password akan dikirim. Periksa inbox dan folder spam.");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Tautan reset password gagal dikirim.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(135deg, #0E3B8F 0%, #0a2d6e 100%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* BG decoration */}
      <div style={{ position: "absolute", top: "-100px", right: "-100px", width: "350px", height: "350px", borderRadius: "50%", background: "rgba(255,255,255,0.03)", pointerEvents: "none" }} />
      <div style={{ position: "absolute", bottom: "-60px", left: "-60px", width: "250px", height: "250px", borderRadius: "50%", background: "rgba(242, 140, 0, 0.08)", pointerEvents: "none" }} />

      <div
        style={{
          background: "white",
          borderRadius: "20px",
          padding: "40px",
          width: "100%",
          maxWidth: "400px",
          boxShadow: "0 24px 64px rgba(0,0,0,0.3)",
          animation: "fadeIn 0.4s ease-out",
        }}
      >
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <div
            style={{
              width: "64px",
              height: "64px",
              background: "white",
              borderRadius: "16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px",
              boxShadow: "0 4px 14px rgba(14, 59, 143, 0.12)",
              border: "1px solid #e2e8f0",
            }}
          >
            <Image src="/mmp-logo.png" alt="Logo MMP" width={56} height={56} style={{ width: "56px", height: "56px", objectFit: "contain" }} priority />
          </div>
          <h1 style={{ fontSize: "22px", fontWeight: 800, color: "#0E3B8F", marginBottom: "4px" }}>
            MMP Admin
          </h1>
          <p style={{ color: "#94a3b8", fontSize: "14px" }}>
            Login untuk mengakses dashboard
          </p>
        </div>

        {/* Error */}
        {error && (
          <div
            style={{
              background: "#fee2e2",
              border: "1px solid #fca5a5",
              borderRadius: "10px",
              padding: "12px 14px",
              marginBottom: "20px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              color: "#dc2626",
              fontSize: "13px",
            }}
          >
            <AlertCircle size={16} />
            {error}
          </div>
        )}

        {notice && <div role="status" style={{ background: "#ecfdf5", border: "1px solid #86efac", borderRadius: "10px", padding: "12px 14px", marginBottom: "20px", color: "#15803d", fontSize: "13px" }}>{notice}</div>}

        <form onSubmit={handleLogin}>
          {/* Username */}
          <div style={{ marginBottom: "18px" }}>
            <label style={{ color: "#374151", fontSize: "13px", fontWeight: 600, marginBottom: "6px", display: "block" }}>
              Email
            </label>
            <div style={{ position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  left: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "#94a3b8",
                  pointerEvents: "none",
                }}
              >
                <User size={16} />
              </div>
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@perusahaan.co.id"
                style={{
                  width: "100%",
                  border: "1.5px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "11px 12px 11px 40px",
                  fontSize: "14px",
                  outline: "none",
                  transition: "border-color 0.15s, box-shadow 0.15s",
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = "#0E3B8F";
                  e.target.style.boxShadow = "0 0 0 3px rgba(14,59,143,0.12)";
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = "#e2e8f0";
                  e.target.style.boxShadow = "none";
                }}
              />
            </div>
          </div>

          {/* Password */}
          <div style={{ marginBottom: "24px" }}>
            <label style={{ color: "#374151", fontSize: "13px", fontWeight: 600, marginBottom: "6px", display: "block" }}>
              Password
            </label>
            <div style={{ position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  left: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "#94a3b8",
                  pointerEvents: "none",
                }}
              >
                <Lock size={16} />
              </div>
              <input
                type={showPass ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                style={{
                  width: "100%",
                  border: "1.5px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "11px 44px 11px 40px",
                  fontSize: "14px",
                  outline: "none",
                  transition: "border-color 0.15s, box-shadow 0.15s",
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = "#0E3B8F";
                  e.target.style.boxShadow = "0 0 0 3px rgba(14,59,143,0.12)";
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = "#e2e8f0";
                  e.target.style.boxShadow = "none";
                }}
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                style={{
                  position: "absolute",
                  right: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "#94a3b8",
                  padding: "0",
                  display: "flex",
                }}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              background: loading ? "#94a3b8" : "linear-gradient(135deg, #F28C00, #d97700)",
              color: "white",
              border: "none",
              borderRadius: "10px",
              padding: "13px",
              fontSize: "15px",
              fontWeight: 700,
              cursor: loading ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              boxShadow: loading ? "none" : "0 4px 16px rgba(242, 140, 0, 0.35)",
              transition: "all 0.2s",
            }}
          >
            {loading ? (
              <>
                <div
                  style={{
                    width: "16px",
                    height: "16px",
                    border: "2px solid rgba(255,255,255,0.3)",
                    borderTopColor: "white",
                    borderRadius: "50%",
                    animation: "spin 0.8s linear infinite",
                  }}
                />
                Masuk...
              </>
            ) : (
              <>
                <Lock size={16} />
                Masuk ke Dashboard
              </>
            )}
          </button>
        </form>

        <button type="button" onClick={handlePasswordReset} disabled={loading} style={{ width: "100%", marginTop: "14px", background: "transparent", border: "none", color: "#0E3B8F", fontSize: "13px", fontWeight: 600, cursor: loading ? "wait" : "pointer" }}>
          Lupa password? Kirim tautan reset ke email
        </button>

        <p style={{ textAlign: "center", color: "#94a3b8", fontSize: "12px", marginTop: "20px" }}>
          Gunakan akun admin yang dibuat di Supabase.
        </p>
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
