"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { LogOut } from "lucide-react";
import { GlassButton } from "@/components/ui/glass";

export function LogoutButton() {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!confirmOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !loading) setConfirmOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen, loading]);

  async function logout() {
    if (loading) return;
    setLoading(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sign out failed. Please try again.");
      toast.success("You have been signed out.");
      router.replace(pathname.startsWith("/admin") ? "/admin/sign-in" : "/login");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to sign out. Check your connection and try again.");
      setLoading(false);
    }
  }

  return (
    <>
      <GlassButton type="button" variant="ghost" className="w-full justify-start" disabled={loading} onClick={() => setConfirmOpen(true)}>
        <LogOut size={16} className="mr-2" /> Sign out
      </GlassButton>
      {confirmOpen && <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) setConfirmOpen(false); }}>
        <section role="alertdialog" aria-modal="true" aria-labelledby="logout-confirm-title" aria-describedby="logout-confirm-description" className="glass-strong w-full max-w-md rounded-2xl border border-[var(--border)] p-6 shadow-2xl">
          <h2 id="logout-confirm-title" className="display-font text-xl font-bold">Sign out of your portal?</h2>
          <p id="logout-confirm-description" className="mt-2 text-sm leading-6 opacity-80">Are you sure you want to sign out? You can sign in again at any time.</p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" autoFocus disabled={loading} onClick={() => setConfirmOpen(false)} className="btn-glass rounded-lg px-4 py-2 font-semibold disabled:opacity-60">Stay signed in</button>
            <button type="button" disabled={loading} onClick={() => void logout()} className="btn-glass btn-glass-primary inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold disabled:opacity-60">
              <LogOut size={16} /> {loading ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </section>
      </div>}
    </>
  );
}
