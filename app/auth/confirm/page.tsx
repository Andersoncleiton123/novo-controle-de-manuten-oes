"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

// Destino dos links enviados por e-mail (confirmação de conta e nova senha).
function Confirmar() {
  const sp = useSearchParams();
  useEffect(() => {
    const code = sp.get("code");
    const tokenHash = sp.get("token_hash");
    const type = sp.get("type") as EmailOtpType | null;
    const next = sp.get("next");
    const destino = next && next.startsWith("/") ? next : "/";
    const supabase = createClient();
    (async () => {
      let ok = false;
      if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
      else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
      // Link aberto em outro aparelho: a conta já foi confirmada, falta só entrar.
      window.location.replace(ok ? destino : next ? "/login?msg=link" : "/login?msg=confirmado");
    })();
  }, [sp]);
  return <div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Confirmando…</div>;
}

export default function ConfirmarPage() {
  return (
    <Suspense>
      <Confirmar />
    </Suspense>
  );
}
