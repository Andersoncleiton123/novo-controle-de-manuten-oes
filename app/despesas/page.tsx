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
import { VencimentosPlanilha } from "@/components/despesas/VencimentosPlanilha";
import { formatCurrency, formatDate, todayISO } from "@/lib/format";
import { FORMA_PAGAMENTO_LABEL, GRUPO_LABEL } from "@/lib/labels";
import type { ContaAPagarView, DespesaView, GrupoCategoria } from "@/lib/types";

export const revalidate = 0;

type Filtros = { mes?: string; grupo?: string; forma?: string; veiculo?: string; fornecedor?: string; aviso?: string; ok?: string };

function intervaloDoMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  const fim = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(fim).padStart(2, "0")}` };
}

function somaDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Agrupa e soma; devolve do maior para o menor.
function ranking(despesas: DespesaView[], chave: (d: DespesaView) => string | null) {
  const mapa = new Map<string, { total: number; qtd: number }>();
  for (const d of despesas) {
    const k = chave(d);
    if (!k) continue;
    const atual = mapa.get(k) ?? { total: 0, qtd: 0 };
    atual.total += Number(d.valor_total);
    atual.qtd += 1;
    mapa.set(k, atual);
  }
  return Array.from(mapa.entries()).sort((a, b) => b[1].total - a[1].total);
}

export default async function DespesasPage({ searchParams }: { searchParams: Promise<Filtros> }) {
  if (!(await exigirFinanceiroPagina("/despesas"))) return <AcessoRestrito />;

  const filtros = await searchParams;
  const hoje = todayISO();
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(filtros.mes ?? "") ? (filtros.mes as string) : hoje.slice(0, 7);
  const { inicio, fim } = intervaloDoMes(mes);

  const supabase = await createClient();
  let query = supabase
    .from("v_despesas")
    .select("*")
    .eq("status", "ativa")
    .gte("data_compra", inicio)
    .lte("data_compra", fim)
    .order("data_compra", { ascending: false })
    .order("created_at", { ascending: false });
  if (filtros.grupo) query = query.eq("grupo", filtros.grupo as GrupoCategoria);
  if (filtros.forma) query = query.eq("forma_pagamento", filtros.forma as DespesaView["forma_pagamento"]);
  if (filtros.veiculo) query = query.eq("veiculo_id", filtros.veiculo);
  if (filtros.fornecedor) query = query.eq("fornecedor_id", filtros.fornecedor);

  const [{ data, error }, { data: contasData }] = await Promise.all([
    query.returns<DespesaView[]>(),
    supabase
      .from("v_contas_a_pagar")
      .select("*")
      .in("situacao", ["aberta", "vencida"])
      .lte("data_vencimento", somaDias(hoje, 7))
      .order("data_vencimento")
      .returns<ContaAPagarView[]>(),
  ]);

  const despesas = data ?? [];
  const contas = contasData ?? [];
  const vencidas = contas.filter((c) => c.situacao === "vencida");
  const proximas = contas.filter((c) => c.situacao === "aberta");
  const somaContas = (l: ContaAPagarView[]) => l.reduce((acc, c) => acc + Number(c.valor), 0);

  const total = despesas.reduce((acc, d) => acc + Number(d.valor_total), 0);
  const porCaminhao = ranking(despesas, (d) => d.veiculo_id);
  const porFornecedor = ranking(despesas, (d) => d.fornecedor_id);
  const porGrupo = ranking(despesas, (d) => d.grupo);
  const nomeVeiculo = new Map(despesas.map((d) => [d.veiculo_id, d.numero_interno ? `${d.placa} · ${d.numero_interno}` : d.placa]));
  const nomeFornecedor = new Map(despesas.map((d) => [d.fornecedor_id, d.fornecedor]));

  // Mantém os filtros ao clicar num caminhão ou fornecedor.
  const link = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ mes });
    if (filtros.grupo) q.set("grupo", filtros.grupo);
    if (filtros.forma) q.set("forma", filtros.forma);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return `/despesas?${q.toString()}`;
  };
  const filtrandoPor = filtros.veiculo
    ? `Caminhão ${nomeVeiculo.get(filtros.veiculo) ?? ""}`
    : filtros.fornecedor
      ? `Fornecedor ${nomeFornecedor.get(filtros.fornecedor) ?? ""}`
      : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Despesas</h1>
          <p className="text-sm text-gray-500">Compras e contas da empresa.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/despesas/contas" variant="secondary">
            Contas a pagar
          </LinkButton>
          <LinkButton href="/despesas/cartoes" variant="secondary">
            Cartões
          </LinkButton>
          <LinkButton href="/despesas/nova">+ Lançar despesa</LinkButton>
        </div>
      </div>

      {filtros.ok ? <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Despesa lançada.</div> : null}
      {filtros.aviso ? <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{filtros.aviso}</div> : null}
      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Erro ao consultar: {error.message}</div> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Gasto no mês" value={formatCurrency(total)} />
        <StatCard label="Lançamentos no mês" value={despesas.length} />
        <StatCard
          label={`Vencidas (${vencidas.length})`}
          value={formatCurrency(somaContas(vencidas))}
          tone={vencidas.length ? "red" : "default"}
        />
        <StatCard label={`Vencem em 7 dias (${proximas.length})`} value={formatCurrency(somaContas(proximas))} tone="orange" />
      </div>

      <VencimentosPlanilha />

      {contas.length ? (
        <Card className="p-0">
          <CardHeader
            title="Para pagar agora"
            subtitle="Vencidas e com vencimento nos próximos 7 dias"
            action={
              <Link href="/despesas/contas" className="text-xs font-medium text-brand-700 hover:underline">
                Dar baixa
              </Link>
            }
          />
          <ul className="divide-y divide-gray-100">
            {contas.slice(0, 8).map((c) => (
              <li key={`${c.tipo_linha}-${c.id}`} className="flex items-center justify-between gap-3 px-4 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm text-gray-900">
                    {c.fornecedor ?? "—"} · {c.descricao}
                    {c.parcela ? ` · ${c.parcela}` : ""}
                  </p>
                  <p className={`text-xs ${c.situacao === "vencida" ? "text-red-600" : "text-gray-500"}`}>
                    {c.situacao === "vencida" ? "Venceu em " : "Vence em "}
                    {formatDate(c.data_vencimento)} · {FORMA_PAGAMENTO_LABEL[c.forma_pagamento]}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-medium text-gray-700">{formatCurrency(Number(c.valor))}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="p-4">
        <form className="flex flex-col gap-3 sm:flex-row" method="get">
          <Input name="mes" type="month" defaultValue={mes} aria-label="Mês" className="sm:w-48" />
          <Select name="grupo" defaultValue={filtros.grupo ?? ""} aria-label="Tipo de lançamento" className="sm:w-60">
            <option value="">Todos os tipos</option>
            {Object.entries(GRUPO_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select name="forma" defaultValue={filtros.forma ?? ""} aria-label="Forma de pagamento" className="sm:w-56">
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

      {filtrandoPor ? (
        <div className="flex items-center gap-3 text-sm text-gray-700">
          <span>
            Mostrando só: <strong>{filtrandoPor}</strong>
          </span>
          <Link href={link({})} className="text-brand-700 hover:underline">
            Limpar
          </Link>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="p-0">
          <CardHeader title="Gasto por caminhão" subtitle="No mês selecionado" />
          {porCaminhao.length === 0 ? (
            <p className="px-4 py-3 text-sm text-gray-500">Sem despesas com placa.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {porCaminhao.slice(0, 15).map(([id, v]) => (
                <li key={id}>
                  <Link href={link({ veiculo: id })} className="flex items-center justify-between px-4 py-2 text-sm hover:bg-gray-50">
                    <span className="truncate font-mono">{nomeVeiculo.get(id)}</span>
                    <span className="shrink-0 text-gray-700">
                      {formatCurrency(v.total)} <span className="text-xs text-gray-400">({v.qtd})</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-0">
          <CardHeader title="Gasto por fornecedor" subtitle="No mês selecionado" />
          {porFornecedor.length === 0 ? (
            <p className="px-4 py-3 text-sm text-gray-500">Sem despesas no mês.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {porFornecedor.slice(0, 15).map(([id, v]) => (
                <li key={id}>
                  <Link href={link({ fornecedor: id })} className="flex items-center justify-between px-4 py-2 text-sm hover:bg-gray-50">
                    <span className="truncate">{nomeFornecedor.get(id)}</span>
                    <span className="shrink-0 text-gray-700">
                      {formatCurrency(v.total)} <span className="text-xs text-gray-400">({v.qtd})</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-0">
          <CardHeader title="Gasto por tipo" subtitle="No mês selecionado" />
          {porGrupo.length === 0 ? (
            <p className="px-4 py-3 text-sm text-gray-500">Sem despesas no mês.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {porGrupo.map(([g, v]) => (
                <li key={g}>
                  <Link href={link({ grupo: g })} className="flex items-center justify-between px-4 py-2 text-sm hover:bg-gray-50">
                    <span>{GRUPO_LABEL[g as GrupoCategoria] ?? g}</span>
                    <span className="text-gray-700">{formatCurrency(v.total)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="p-0">
        <CardHeader title="Lançamentos" subtitle={`${despesas.length} registro(s) · ${formatCurrency(total)}`} />
        {despesas.length === 0 ? (
          <EmptyState
            title="Nenhuma despesa no período"
            action={
              <LinkButton href="/despesas/nova" size="sm">
                + Lançar despesa
              </LinkButton>
            }
          />
        ) : (
          <ul className="divide-y divide-gray-100">
            {despesas.map((d) => (
              <li key={d.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">
                    {d.placa ? <span className="font-mono">{d.placa} · </span> : null}
                    {d.descricao}
                  </p>
                  <p className="text-xs text-gray-500">
                    {formatDate(d.data_compra)} · {d.fornecedor ?? "—"} · NF {d.numero_documento ?? "sem nota"} · {d.categoria}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-medium text-gray-700">{formatCurrency(Number(d.valor_total))}</span>
                  <Badge className="bg-gray-100 text-gray-700">
                    {FORMA_PAGAMENTO_LABEL[d.forma_pagamento]}
                    {d.qtd_parcelas > 1 ? ` ${d.qtd_parcelas}x` : ""}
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
