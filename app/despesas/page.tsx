import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardHeader } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Field";
import { StatCard } from "@/components/ui/StatCard";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { VencimentosPlanilha } from "@/components/despesas/VencimentosPlanilha";
import { AlteracaoBadge, SituacaoBadge } from "@/components/despesas/SituacaoBadge";
import { formatCurrency, formatDate } from "@/lib/format";
import { carregarLinhas, ehEntrada, envioCompletoAtual, hojeNatal, situacaoDe, somaDias } from "@/lib/planilha-dados";
import type { PlanilhaLinhaView } from "@/lib/types";

export const revalidate = 0;

type Params = {
  q?: string;
  situacao?: string;
  mes?: string;
  tipo?: string;
  centro?: string;
  fornecedor?: string;
  cond?: string;
  pagina?: string;
  ok?: string;
};

const POR_PAGINA = 50;

function semAcento(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

function somar(linhas: PlanilhaLinhaView[]) {
  return linhas.reduce((a, l) => a + (l.valor_parcela ?? 0), 0);
}

function nomeMes(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
}

function Ranking({ titulo, itens, param, filtros }: { titulo: string; itens: [string, number][]; param: string; filtros: Params }) {
  if (!itens.length) return null;
  const max = itens[0][1] || 1;
  return (
    <Card>
      <CardHeader title={titulo} />
      <ul className="space-y-2 p-4">
        {itens.map(([nome, valor]) => {
          const q = new URLSearchParams(Object.entries(filtros).filter(([k, v]) => v && k !== "pagina" && k !== "ok") as [string, string][]);
          q.set(param, nome);
          return (
            <li key={nome}>
              <Link href={`/despesas?${q.toString()}`} className="block hover:opacity-80">
                <div className="flex justify-between gap-2 text-xs">
                  <span className="truncate text-gray-700">{nome}</span>
                  <span className="shrink-0 font-medium text-gray-900">{formatCurrency(valor)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded bg-gray-100">
                  <div className="h-1.5 rounded bg-brand-500" style={{ width: `${Math.max(2, (valor / max) * 100)}%` }} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function agrupar(linhas: PlanilhaLinhaView[], chave: (l: PlanilhaLinhaView) => string | null): [string, number][] {
  const m = new Map<string, number>();
  for (const l of linhas) {
    const k = chave(l);
    if (k) m.set(k, (m.get(k) ?? 0) + (l.valor_parcela ?? 0));
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
}

export default async function DespesasPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!(await exigirFinanceiroPagina("/despesas"))) return <AcessoRestrito />;
  const p = await searchParams;
  const hoje = hojeNatal();
  const mesAtual = hoje.slice(0, 7);
  const filtros: Params = {
    q: p.q?.trim() || undefined,
    situacao: p.situacao ?? "todas",
    mes: p.mes ?? mesAtual,
    tipo: p.tipo ?? "D",
    centro: p.centro || undefined,
    fornecedor: p.fornecedor || undefined,
    cond: p.cond || undefined,
  };

  const envio = await envioCompletoAtual();
  const supabase = await createClient();
  const { count: abertas } = await supabase
    .from("planilha_alteracoes")
    .select("id", { count: "exact", head: true })
    .in("status", ["pendente", "gravado", "conflito"]);

  const cabecalho = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Despesas</h1>
        <p className="text-sm text-gray-500">
          Planilha Pagamentos e Recebimentos
          {envio
            ? ` · atualizada em ${new Date(envio.recebido_em).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" })}`
            : ""}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <LinkButton href="/despesas/alteracoes" variant="secondary">
          Alterações{abertas ? ` (${abertas})` : ""}
        </LinkButton>
        <LinkButton href="/despesas/nova">+ Lançar despesa</LinkButton>
      </div>
    </div>
  );

  if (!envio) {
    return (
      <div className="space-y-5">
        {cabecalho}
        <EmptyState
          title="A planilha completa ainda não chegou."
          description="Assim que o agendamento do PC enviar todas as linhas, elas aparecem aqui. Enquanto isso, os vencimentos seguem abaixo."
        />
        <VencimentosPlanilha />
      </div>
    );
  }

  let todas: PlanilhaLinhaView[] = [];
  let erro: string | null = null;
  try {
    todas = await carregarLinhas();
  } catch (e) {
    erro = e instanceof Error ? e.message : "Erro ao consultar.";
  }

  const saidas = todas.filter((l) => !ehEntrada(l));
  const emAberto = saidas.filter((l) => !l.pago && l.vencimento);
  const vencidas = emAberto.filter((l) => l.vencimento! < hoje);
  const deHoje = emAberto.filter((l) => l.vencimento === hoje);
  const limite7 = somaDias(hoje, 7);
  const proximas = emAberto.filter((l) => l.vencimento! > hoje && l.vencimento! <= limite7);

  // Listas para os filtros.
  const distintos = (f: (l: PlanilhaLinhaView) => string | null) =>
    [...new Set(todas.map(f).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const centros = distintos((l) => l.centro);
  const fornecedores = distintos((l) => l.fornecedor);
  const condicoes = distintos((l) => l.cond_pgto);

  const termo = filtros.q ? semAcento(filtros.q) : null;
  const filtradas = todas
    .filter((l) => {
      if (filtros.tipo === "D" && ehEntrada(l)) return false;
      if (filtros.tipo === "E" && !ehEntrada(l)) return false;
      if (filtros.mes && !(l.vencimento ?? l.data ?? "").startsWith(filtros.mes)) return false;
      if (filtros.centro && l.centro !== filtros.centro) return false;
      if (filtros.fornecedor && l.fornecedor !== filtros.fornecedor) return false;
      if (filtros.cond && l.cond_pgto !== filtros.cond) return false;
      const s = situacaoDe(l, hoje);
      if (filtros.situacao === "abertas" && s === "pago") return false;
      if (filtros.situacao === "vencidas" && s !== "vencido") return false;
      if (filtros.situacao === "pagas" && s !== "pago") return false;
      if (termo) {
        const texto = semAcento([l.fornecedor, l.servico, l.nf, l.centro, l.cond_pgto, l.banco].filter(Boolean).join(" "));
        if (!texto.includes(termo)) return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        (a.vencimento ?? "9999").localeCompare(b.vencimento ?? "9999") ||
        (a.fornecedor ?? "").localeCompare(b.fornecedor ?? "") ||
        (a.linha ?? 1e9) - (b.linha ?? 1e9),
    );

  const pagina = Math.max(1, Number(p.pagina) || 1);
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const visiveis = filtradas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const pagas = filtradas.filter((l) => l.pago);

  const linkPagina = (n: number) => {
    const q = new URLSearchParams(Object.entries({ ...filtros, pagina: String(n) }).filter(([, v]) => v) as [string, string][]);
    return `/despesas?${q.toString()}`;
  };
  const meses = Array.from({ length: 18 }, (_, i) => {
    const d = new Date(`${mesAtual}-15T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 6 - i);
    return d.toISOString().slice(0, 7);
  });

  return (
    <div className="space-y-5">
      {cabecalho}
      {p.ok ? <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Salvo. Vai para a cópia "alterado" no próximo envio do PC.</div> : null}
      {erro ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Erro ao consultar: {erro}</div> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={`Vencidas em aberto (${vencidas.length})`} value={formatCurrency(somar(vencidas))} tone="red" />
        <StatCard label={`Vencem hoje (${deHoje.length})`} value={formatCurrency(somar(deHoje))} tone="orange" />
        <StatCard label={`Próximos 7 dias (${proximas.length})`} value={formatCurrency(somar(proximas))} />
        <StatCard
          label={filtros.mes ? `Filtrado: ${nomeMes(filtros.mes)}` : "Filtrado"}
          value={formatCurrency(somar(filtradas))}
          tone="blue"
        />
      </div>

      <Card>
        <form className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4 lg:grid-cols-8" action="/despesas">
          <div className="col-span-2">
            <Input name="q" placeholder="Buscar fornecedor, serviço, NF, placa…" defaultValue={filtros.q ?? ""} />
          </div>
          <Select name="mes" defaultValue={filtros.mes ?? ""} aria-label="Mês do vencimento">
            <option value="">Todos os meses</option>
            {meses.map((m) => (
              <option key={m} value={m}>
                {nomeMes(m)}
              </option>
            ))}
          </Select>
          <Select name="situacao" defaultValue={filtros.situacao} aria-label="Situação">
            <option value="todas">Todas</option>
            <option value="abertas">Em aberto</option>
            <option value="vencidas">Vencidas</option>
            <option value="pagas">Pagas</option>
          </Select>
          <Select name="tipo" defaultValue={filtros.tipo} aria-label="Tipo">
            <option value="D">Despesas (saída)</option>
            <option value="E">Entradas</option>
            <option value="">Saídas e entradas</option>
          </Select>
          <Select name="centro" defaultValue={filtros.centro ?? ""} aria-label="Placa / centro">
            <option value="">Todas as placas</option>
            {centros.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select name="fornecedor" defaultValue={filtros.fornecedor ?? ""} aria-label="Fornecedor">
            <option value="">Todos os fornecedores</option>
            {fornecedores.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select name="cond" defaultValue={filtros.cond ?? ""} aria-label="Condição de pagamento">
            <option value="">Todas as condições</option>
            {condicoes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <div className="col-span-2 flex gap-2 md:col-span-4 lg:col-span-8">
            <button type="submit" className="rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">
              Filtrar
            </button>
            <Link href="/despesas" className="rounded-lg px-3.5 py-2 text-sm text-gray-600 hover:bg-gray-100">
              Limpar
            </Link>
          </div>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title={`Lançamentos (${filtradas.length})`}
              subtitle={`Total ${formatCurrency(somar(filtradas))} · pago ${formatCurrency(somar(pagas))} · em aberto ${formatCurrency(somar(filtradas) - somar(pagas))}`}
            />
            {visiveis.length ? (
              <ul className="divide-y divide-gray-100">
                {visiveis.map((l) => {
                  const s = situacaoDe(l, hoje);
                  return (
                    <li key={l.id}>
                      <Link href={`/despesas/${l.id}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                        <div className="min-w-0 space-y-0.5">
                          <p className="truncate text-sm font-medium text-gray-900">{l.fornecedor ?? "Sem fornecedor"}</p>
                          {l.servico ? <p className="line-clamp-2 text-xs text-gray-600">{l.servico}</p> : null}
                          <p className="text-xs text-gray-500">
                            {[
                              l.centro,
                              l.nf ? (/^\d/.test(l.nf) ? `NF ${l.nf}` : l.nf) : null,
                              l.cond_pgto,
                              l.parcela ? `parcela ${l.parcela}` : null,
                              l.data ? `compra ${formatDate(l.data)}` : null,
                              l.linha ? `linha ${l.linha}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            <SituacaoBadge situacao={s} entrada={ehEntrada(l)} />
                            {l.pago && (l.banco || l.data_pagamento) ? (
                              <span className="text-xs text-gray-500">
                                {[l.banco, l.data_pagamento ? `em ${formatDate(l.data_pagamento)}` : null].filter(Boolean).join(" ")}
                              </span>
                            ) : null}
                            <AlteracaoBadge status={l.alteracao_status} novo={l.origem === "sistema"} />
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-semibold text-gray-900">{formatCurrency(l.valor_parcela ?? 0)}</p>
                          <p className="text-xs text-gray-500">venc. {formatDate(l.vencimento)}</p>
                          {l.valor_compra && l.valor_compra !== l.valor_parcela ? (
                            <p className="text-xs text-gray-400">compra {formatCurrency(l.valor_compra)}</p>
                          ) : null}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="p-4">
                <EmptyState title="Nenhum lançamento com esses filtros." />
              </div>
            )}
            {totalPaginas > 1 ? (
              <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3 text-sm">
                {pagina > 1 ? <Link href={linkPagina(pagina - 1)} className="text-brand-700 hover:underline">← Anterior</Link> : <span />}
                <span className="text-gray-500">
                  Página {pagina} de {totalPaginas}
                </span>
                {pagina < totalPaginas ? <Link href={linkPagina(pagina + 1)} className="text-brand-700 hover:underline">Próxima →</Link> : <span />}
              </div>
            ) : null}
          </Card>
        </div>
        <div className="space-y-5">
          <Ranking titulo="Por placa / centro" itens={agrupar(filtradas, (l) => l.centro)} param="centro" filtros={filtros} />
          <Ranking titulo="Por fornecedor" itens={agrupar(filtradas, (l) => l.fornecedor)} param="fornecedor" filtros={filtros} />
        </div>
      </div>

      <div id="vencimentos-planilha" className="scroll-mt-4">
        <VencimentosPlanilha />
      </div>
    </div>
  );
}
