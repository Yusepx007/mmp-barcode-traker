"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [invalidLink, setInvalidLink] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const hasError = new URLSearchParams(window.location.search).has("error");
    setInvalidLink(hasError);
    void createClient().auth.getSession().then(({ data }) => {
      if (active) setReady(Boolean(data.session) && !hasError);
    });
    return () => { active = false; };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password.length < 8) return setError("Password baru minimal 8 karakter.");
    if (password !== confirm) return setError("Konfirmasi password belum sama.");
    setSaving(true);
    const { error: updateError } = await createClient().auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setSaving(false);
      return;
    }
    await createClient().auth.signOut();
    setNotice("Password berhasil diperbarui. Silakan masuk menggunakan password baru.");
    setSaving(false);
    setTimeout(() => router.replace("/admin/login"), 1500);
  };

  return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "linear-gradient(135deg, #0E3B8F 0%, #0a2d6e 100%)" }}>
    <section style={{ background: "white", width: "100%", maxWidth: 420, borderRadius: 18, padding: 32, boxShadow: "0 24px 64px rgba(0,0,0,.25)" }}>
      <h1 style={{ color: "#0E3B8F", fontSize: 22, fontWeight: 800, marginBottom: 8 }}>Atur password baru</h1>
      {!ready ? <><p style={{ color: "#64748b", marginBottom: 18 }}>{invalidLink ? "Tautan reset tidak valid atau sudah kedaluwarsa." : "Memeriksa tautan reset..."}</p><a href="/admin/login" style={{ color: "#0E3B8F" }}>Kembali ke login</a></> : <form onSubmit={handleSubmit}>
        <p style={{ color: "#64748b", fontSize: 14, marginBottom: 20 }}>Buat password baru minimal 8 karakter.</p>
        <label style={{ display: "block", color: "#374151", fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Password baru</label>
        <input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: "100%", padding: 12, border: "1px solid #cbd5e1", borderRadius: 9, marginBottom: 16 }} />
        <label style={{ display: "block", color: "#374151", fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Ulangi password baru</label>
        <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} style={{ width: "100%", padding: 12, border: "1px solid #cbd5e1", borderRadius: 9, marginBottom: 18 }} />
        {error && <p role="alert" style={{ color: "#dc2626", fontSize: 13, marginBottom: 14 }}>{error}</p>}
        {notice && <p role="status" style={{ color: "#15803d", fontSize: 13, marginBottom: 14 }}>{notice}</p>}
        <button disabled={saving} style={{ width: "100%", padding: 13, background: "#F28C00", color: "white", border: 0, borderRadius: 9, fontWeight: 700, cursor: saving ? "wait" : "pointer" }}>{saving ? "Menyimpan..." : "Simpan password baru"}</button>
      </form>}
    </section>
  </main>;
}
