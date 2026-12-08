"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { createClient } from "@/lib/supabase/client";
import { getUsuarioAtual, limparUsuarioAtual, sair, type UsuarioAtual } from "@/lib/auth";

// Telas abertas sem login (entrar, criar conta, confirmar e-mail, nova senha).
const ROTAS_PUBLICAS = ["/login", "/auth"];

type Estado = { carregando: true } | { carregando: false; usuario: UsuarioAtual | null };

export function Sessao({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const publica = ROTAS_PUBLICAS.some((r) => pathname.startsWith(r));
  const [estado, setEstado] = useState<Estado>({ carregando: true });

  useEffect(() => {
    let ativo = true;
    const carregar = () =>
      getUsuarioAtual().then((usuario) => {
        if (ativo) setEstado({ carregando: false, usuario });
      });
    carregar();
    const { data } = createClient().auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_IN" || evento === "SIGNED_OUT" || evento === "USER_UPDATED") {
        limparUsuarioAtual();
        carregar();
      }
    });
    return () => {
      ativo = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // Sem usuário numa tela protegida: confere a sessão de novo (pode ter acabado de entrar)
  // e só então manda para o login.
  const semUsuario = !estado.carregando && !estado.usuario;
  useEffect(() => {
    if (publica || !semUsuario) return;
    let ativo = true;
    limparUsuarioAtual();
    getUsuarioAtual().then((usuario) => {
      if (!ativo) return;
      if (usuario) setEstado({ carregando: false, usuario });
      else window.location.replace("/login");
    });
    return () => {
      ativo = false;
    };
  }, [publica, semUsuario, pathname]);

  if (publica) return <>{children}</>;
  if (estado.carregando || !estado.usuario) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-gray-500">Carregando…</div>
    );
  }

  const u = estado.usuario;
  if (!u.aprovado || !u.emailConfirmado || !u.ativo) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm space-y-3 rounded-xl border border-gray-200 bg-white p-5">
          <p className="text-base font-semibold text-gray-900">
            {u.ativo ? "Acesso aguardando aprovação" : "Acesso desativado"}
          </p>
          <p className="text-sm text-gray-600">
            {u.ativo
              ? `A conta ${u.email} foi criada. O administrador precisa aprovar o acesso antes do primeiro uso.`
              : `A conta ${u.email} foi desativada pelo administrador.`}
          </p>
          <button type="button" onClick={sair} className="text-sm font-medium text-brand-600 hover:underline">
            Sair
          </button>
        </div>
      </div>
    );
  }

  return (
    <AppShell usuario={{ email: u.email, nome: u.nome, perfil: u.perfil, isAdmin: u.perfil === "admin" }}>
      {children}
    </AppShell>
  );
}
