import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Field";
import { StatCard } from "@/components/ui/StatCard";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { PagarForm } from "@/components/despesas/PagarForm";
import { pagarConta } from "@/app/despesas/actions";
import { formatCurrency, formatDate } from "@/lib/format";
import { FORMA_PAGAMENTO_LABEL, SITUACAO_CONTA_COLOR, SITUACAO_CONTA_LABEL } from "@/lib/labels";
import type { ContaAPagarView } from "@/lib/types";

export const revalidate = 0;

export default async function ContasAPagarPage({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  if (!(await exigirFinanceiroPagina("/despesas/contas"))) return <AcessoRestrito />;

  const { situacao = "pendentes" } = await searchParams;
  const supabase = await createClient();

  let query = supabase.from("v_contas_a_pagar").select("*").order("data_vencimento", { ascending: situacao === "paga" ? false : true });
  if (situacao === "pendentes") query = query.in("situacao", ["aberta", "vencida"]);
  else if (situacao === "vencida" || situacao === "aberta" || situacao === "paga") query = query.eq("situacao", situacao);
  const { data, error } = await query.limit(500).returns<ContaAPagarView[]>();

  const contas = data ?? [];
  const soma = (filtro: (c: ContaAPagarView) => boolean) =>
    contas.filter(filtro).reduce((acc, c) => acc + Number(c.valor), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-1">
        <Link href="/despesas" className="text-xs text-gray-500 hover:text-brand-700">
          ← Despesas
        </Link>
        <h1 className="text-xl font-semibold text-gray-900">Contas a pagar</h1>
        <p className="text-sm text-gray-500">Parcelas de boleto, PIX e transferência, e faturas de cartão.</p>
      </div>

      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Erro ao consultar: {error.message}</div> : null}

      <Card className="p-4">
        <form className="flex flex-col gap-3 sm:flex-row" method="get">
          <Select name="situacao" defaultValue={situacao} aria-label="Situação" className="sm:w-60">
            <option value="pendentes">Em aberto (a vencer e vencidas)</option>
            <option value="vencida">Vencidas</option>
            <option value="aberta">A vencer</option>
            <option value="paga">Pagas</option>
            <option value="todas">Todas</option>
          </Select>
          <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            Filtrar
          </button>
        </form>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Vencidas" value={formatCurrency(soma((c) => c.situacao === "vencida"))} tone="red" />
        <StatCard label="A vencer" value={formatCurrency(soma((c) => c.situacao === "aberta"))} tone="blue" />
        <StatCard label="Pagas" value={formatCurrency(soma((c) => c.situacao === "paga"))} tone="green" />
        <StatCard label="Itens" value={contas.length} />
      </div>

      <Card className="p-0">
        <CardHeader title="Contas" />
        {contas.length === 0 ? (
          <EmptyState title="Nenhuma conta encontrada" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {contas.map((c) => (
              <li key={`${c.tipo_linha}-${c.id}`} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">
                    {c.fornecedor ?? "—"} · {c.descricao}
                  </p>
                  <p className="text-xs text-gray-500">
                    Vence em {formatDate(c.data_vencimento)}
                    {c.despesa_numero ? ` · ${c.despesa_numero}` : ""}
                    {c.parcela ? ` · parcela ${c.parcela}` : ""}
                    {" · "}
                    {FORMA_PAGAMENTO_LABEL[c.forma_pagamento]}
                    {c.placa ? ` · ${c.placa}` : ""}
                    {c.data_pagamento ? ` · paga em ${formatDate(c.data_pagamento)}` : ""}
                  </p>
                  {c.linha_digitavel ? <p className="mt-1 break-all font-mono text-xs text-gray-700">{c.linha_digitavel}</p> : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <span className="text-sm font-medium text-gray-700">{formatCurrency(Number(c.valor))}</span>
                  <Badge className={SITUACAO_CONTA_COLOR[c.situacao]}>{SITUACAO_CONTA_LABEL[c.situacao]}</Badge>
                  {c.situacao !== "paga" ? <PagarForm tipo={c.tipo_linha} id={c.id} action={pagarConta} /> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
