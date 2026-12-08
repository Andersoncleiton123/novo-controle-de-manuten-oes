"use client";

// Execução das páginas no navegador (hospedagem estática, sem servidor de aplicação).
// Cada página continua escrita como uma função assíncrona que consulta o Supabase e
// devolve a tela; o <PaginaCliente> chama essa função no navegador, mostra "Carregando"
// enquanto isso e repete a consulta quando algum dado é alterado (recarregar()).

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";

// ---------------------------------------------------------------------------------
// Recarregamento após gravações
// ---------------------------------------------------------------------------------
let versao = 0;
const ouvintes = new Set<() => void>();

export function recarregar() {
  versao += 1;
  ouvintes.forEach((f) => f());
}

// Compatível com as chamadas antigas de revalidatePath após gravar.
export function revalidatePath(..._args: unknown[]) {
  recarregar();
}

function useVersao() {
  return useSyncExternalStore(
    (cb) => {
      ouvintes.add(cb);
      return () => ouvintes.delete(cb);
    },
    () => versao,
    () => 0,
  );
}

// ---------------------------------------------------------------------------------
// Registro não encontrado
// ---------------------------------------------------------------------------------
class NaoEncontrado extends Error {
  constructor() {
    super("NAO_ENCONTRADO");
  }
}

export function notFound(): never {
  throw new NaoEncontrado();
}

// ---------------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------------
export type PropsPagina = {
  params: Promise<Record<string, string>>;
  searchParams: Promise<Record<string, string | undefined>>;
};

type Render = (props: PropsPagina) => Promise<React.ReactNode> | React.ReactNode;

function Carregando() {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-gray-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-brand-600" />
      Carregando…
    </div>
  );
}

function Conteudo({ render }: { render: Render }) {
  const sp = useSearchParams();
  const chave = sp.toString();
  const v = useVersao();
  const [estado, setEstado] = useState<{ chave: string; no: React.ReactNode } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    const busca: Record<string, string | undefined> = {};
    new URLSearchParams(chave).forEach((valor, k) => {
      busca[k] = valor;
    });
    const params: Record<string, string> = {};
    if (busca.id) params.id = busca.id;
    Promise.resolve(render({ params: Promise.resolve(params), searchParams: Promise.resolve(busca) }))
      .then((no) => {
        if (!ativo) return;
        setErro(null);
        setEstado({ chave, no });
      })
      .catch((e: unknown) => {
        if (!ativo) return;
        setErro(e instanceof NaoEncontrado ? "Registro não encontrado." : `Não foi possível carregar: ${String((e as Error)?.message ?? e)}`);
      });
    return () => {
      ativo = false;
    };
  }, [chave, v, render]);

  if (erro) return <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>;
  // Mantém a tela anterior durante recarregamentos da mesma página (sem piscar).
  if (!estado || estado.chave !== chave) return <Carregando />;
  return <>{estado.no}</>;
}

export function PaginaCliente({ render }: { render: Render }) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo render={render} />
    </Suspense>
  );
}
