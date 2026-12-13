import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { CancelarAlteracao } from "@/components/despesas/CancelarAlteracao";
import { cancelarAlteracao } from "@/app/despesas/actions";
import { CAMPO_LABEL, CAMPOS, type Campo } from "@/lib/planilha";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import type { PlanilhaAlteracao } from "@/lib/types";

export const revalidate = 0;

const STATUS: Record<PlanilhaAlteracao["status"], { texto: string; cor: string }> = {
  pendente: { texto: "Aguardando o PC", cor: "bg-blue-100 text-blue-800" },
  gravado: { texto: "Na cópia alterado", cor: "bg-indigo-100 text-indigo-800" },
  conflito: { texto: "Linha não localizada", cor: "bg-red-100 text-red-800" },
  incorporada: { texto: "Já está na planilha", cor: "bg-green-100 text-green-800" },
  cancelada: { texto: "Cancelada", cor: "bg-gray-100 text-gray-600" },
};

function valorLegivel(campo: Campo, v: string) {
  if (v === "") return "(vazio)";
  if (campo === "valor_compra" || campo === "valor_parcela") return formatCurrency(Number(v));
  if (campo === "data" || campo === "vencimento" || campo === "data_pagamento") return formatDate(v);
  return v;
}

export default async function AlteracoesPage() {
  if (!(await exigirFinanceiroPagina("/despesas/alteracoes"))) return <AcessoRestrito />;
  const supabase = await createClient();
  const [{ data: abertas }, { data: recentes }] = await Promise.all([
    supabase
      .from("planilha_alteracoes")
      .select("*")
      .in("status", ["pendente", "gravado", "conflito"])
      .order("criado_em", { ascending: false })
      .returns<PlanilhaAlteracao[]>(),
    supabase
      .from("planilha_alteracoes")
      .select("*")
      .in("status", ["incorporada", "cancelada"])
      .order("atualizado_em", { ascending: false })
      .limit(50)
      .returns<PlanilhaAlteracao[]>(),
  ]);

  const item = (a: PlanilhaAlteracao, podeCancelar: boolean) => {
    const st = STATUS[a.status];
    const titulo = a.tipo === "novo" ? a.campos.fornecedor : a.chave.fornecedor;
    const campos = CAMPOS.filter((c) => c in a.campos && (a.tipo === "editar" || c !== "valor_parcela"));
    return (
      <li key={a.id} className="space-y-1 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-gray-900">{titulo ?? "Sem fornecedor"}</span>
            <Badge className={st.cor}>{st.texto}</Badge>
            <span className="text-xs text-gray-500">
              {a.tipo === "novo" ? "Lançamento novo" : `Alteração da linha ${a.linha ?? "?"}`}
              {a.tipo === "editar" && a.chave.vencimento ? ` · venc. ${formatDate(a.chave.vencimento)}` : ""}
              {a.tipo === "editar" && a.chave.parcela ? ` · parcela ${a.chave.parcela}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400">{formatDateTime(a.atualizado_em)}</span>
            {podeCancelar ? (
              <>
                {a.tipo === "novo" ? (
                  <Link href={`/despesas/a-${a.id}`} className="text-xs text-brand-700 hover:underline">
                    Editar
                  </Link>
                ) : null}
                <CancelarAlteracao id={a.id} cancelar={cancelarAlteracao} />
              </>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-gray-600">
          {campos.map((c) => `${CAMPO_LABEL[c]}: ${valorLegivel(c, a.campos[c] ?? "")}`).join(" · ")}
        </p>
        {a.mensagem ? <p className="text-xs text-red-700">{a.mensagem}</p> : null}
        {a.arquivo_alterado ? <p className="text-xs text-gray-400">Arquivo: {a.arquivo_alterado}</p> : null}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Alterações feitas no sistema</h1>
        <p className="text-sm text-gray-500">
          O PC grava todas as alterações em aberto numa cópia da planilha, na pasta alterado. Quando a planilha original
          passar a ter o mesmo conteúdo, a alteração sai desta lista sozinha.
        </p>
      </div>
      <Card>
        <CardHeader title={`Em aberto (${abertas?.length ?? 0})`} />
        {abertas?.length ? (
          <ul className="divide-y divide-gray-100">{abertas.map((a) => item(a, true))}</ul>
        ) : (
          <div className="p-4">
            <EmptyState title="Nenhuma alteração em aberto." />
          </div>
        )}
      </Card>
      {recentes?.length ? (
        <Card>
          <CardHeader title="Concluídas e canceladas (últimas 50)" />
          <ul className="divide-y divide-gray-100">{recentes.map((a) => item(a, false))}</ul>
        </Card>
      ) : null}
    </div>
  );
}
