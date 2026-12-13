import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardHeader } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Field";
import { StatCard } from "@/components/ui/StatCard";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { sairDespesas } from "@/app/despesas/actions";
import { formatCurrency, formatDate, todayISO } from "@/lib/format";
import { FORMA_PAGAMENTO_LABEL, GRUPO_LABEL } from "@/lib/labels";
import type { DespesaView, GrupoCategoria } from "@/lib/types";

export const revalidate = 0;

type Filtros = { mes?: string; grupo?: string; forma?: string; aviso?: string };

function intervaloDoMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  const fim = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(fim).padStart(2, "0")}` };
}

export default async function DespesasPage({ searchParams }: { searchParams: Promise<Filtros> }) {
  if (!(await exigirFinanceiroPagina("/despesas"))) return <AcessoRestrito />;

  const { mes: mesParam, grupo, forma, aviso } = await searchParams;
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesParam ?? "") ? (mesParam as string) : todayISO().slice(0, 7);
  const { inicio, fim } = intervaloDoMes(mes);

  const supabase = await createClient();
  let query = supabase
    .from("v_despesas")
    .select("*")
    .eq("status", "ativa")
    .gte("data_compra", inicio)
    .lte("data_compra", fim)
    .order("data_compra", { ascending: false });
  if (grupo) query = query.eq("grupo", grupo as GrupoCategoria);
  if (forma) query = query.eq("forma_pagamento", forma as DespesaView["forma_pagamento"]);
  const { data, error } = await query.returns<DespesaView[]>();

  const despesas = data ?? [];
  const total = despesas.reduce((acc, d) => acc + Number(d.valor_total), 0);
  const porGrupo = new Map<string, number>();
  for (const d of despesas) porGrupo.set(d.grupo, (porGrupo.get(d.grupo) ?? 0) + Number(d.valor_total));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Despesas</h1>
          <p className="text-sm text-gray-500">Lançamentos por data da compra.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/despesas/contas" variant="secondary">
            Contas a pagar
          </LinkButton>
          <LinkButton href="/despesas/cartoes" variant="secondary">
            Cartões
          </LinkButton>
          <LinkButton href="/despesas/nova">+ Lançar despesa</LinkButton>
          <form action={sairDespesas}>
            <button type="submit" className="rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100">
              Sair
            </button>
          </form>
        </div>
      </div>

      {aviso ? <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{aviso}</div> : null}
      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Erro ao consultar: {error.message}</div> : null}

      <Card className="p-4">
        <form className="flex flex-col gap-3 sm:flex-row" method="get">
          <Input name="mes" type="month" defaultValue={mes} aria-label="Mês" className="sm:w-48" />
          <Select name="grupo" defaultValue={grupo ?? ""} aria-label="Tipo de lançamento" className="sm:w-60">
            <option value="">Todos os tipos</option>
            {Object.entries(GRUPO_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select name="forma" defaultValue={forma ?? ""} aria-label="Forma de pagamento" className="sm:w-56">
            <option value="">Todas as formas</option>
            {Object.entries(FORMA_PAGAMENTO_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            Filtrar
          </button>
        </form>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total do período" value={formatCurrency(total)} />
        <StatCard label="Lançamentos" value={despesas.length} />
        {Array.from(porGrupo.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 2)
          .map(([g, v]) => (
            <StatCard key={g} label={GRUPO_LABEL[g as GrupoCategoria] ?? g} value={formatCurrency(v)} />
          ))}
      </div>

      <Card className="p-0">
        <CardHeader title="Lançamentos" subtitle={`${despesas.length} registro(s) · ${formatCurrency(total)}`} />
        {despesas.length === 0 ? (
          <EmptyState title="Nenhuma despesa no período" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {despesas.map((d) => (
              <li key={d.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">
                    {d.numero} · {d.descricao}
                  </p>
                  <p className="text-xs text-gray-500">
                    {formatDate(d.data_compra)} · {GRUPO_LABEL[d.grupo] ?? d.grupo} · {d.categoria} · {d.centro_custo}
                    {d.fornecedor ? ` · ${d.fornecedor}` : ""}
                    {d.placa ? (
                      <>
                        {" · "}
                        <Link href={`/veiculos/${d.veiculo_id}`} className="hover:text-brand-700">
                          {d.numero_interno ?? d.placa} ({d.placa})
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-medium text-gray-700">{formatCurrency(Number(d.valor_total))}</span>
                  <Badge className="bg-gray-100 text-gray-700">
                    {FORMA_PAGAMENTO_LABEL[d.forma_pagamento]}
                    {d.qtd_parcelas > 1 ? ` · ${d.qtd_parcelas}x` : ""}
                    {d.cartao ? ` · ${d.cartao}` : ""}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
