import { createClient } from "@/lib/supabase/server";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { formatCurrency, formatDate } from "@/lib/format";
import type { PlanilhaEnvio, PlanilhaVencimento } from "@/lib/types";

// Data de hoje em Natal (o servidor roda em UTC).
function hojeNatal(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
}

function somaDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function Linha({ v }: { v: PlanilhaVencimento }) {
  const detalhe = [v.descricao, v.placa, v.nf ? `NF ${v.nf}` : null, v.forma_pagamento, v.parcela ? `parcela ${v.parcela}` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-gray-900">{v.fornecedor ?? "Sem fornecedor"}</p>
        {detalhe ? <p className="truncate text-xs text-gray-500">{detalhe}</p> : null}
        {v.observacao ? <p className="truncate text-xs text-gray-400">{v.observacao}</p> : null}
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-semibold text-gray-900">{v.valor !== null ? formatCurrency(v.valor) : "—"}</p>
        <p className="text-xs text-gray-500">{formatDate(v.vencimento)}</p>
      </div>
    </li>
  );
}

function Grupo({
  titulo,
  itens,
  tom,
  limite,
  rodape,
}: {
  titulo: string;
  itens: PlanilhaVencimento[];
  tom: string;
  limite?: number;
  rodape?: string | null;
}) {
  if (!itens.length && !rodape) return null;
  const total = itens.reduce((a, v) => a + (v.valor ?? 0), 0);
  const visiveis = limite ? itens.slice(0, limite) : itens;
  const ocultos = itens.length - visiveis.length;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h3 className={`text-xs font-semibold uppercase tracking-wide ${tom}`}>
          {titulo} ({itens.length})
        </h3>
        <span className={`text-xs font-semibold ${tom}`}>{formatCurrency(total)}</span>
      </div>
      <ul className="divide-y divide-gray-100">
        {visiveis.map((v) => (
          <Linha key={v.id} v={v} />
        ))}
      </ul>
      {ocultos > 0 ? <p className="pt-1 text-xs text-gray-500">E mais {ocultos} neste período.</p> : null}
      {rodape ? <p className="pt-1 text-xs text-gray-500">{rodape}</p> : null}
    </div>
  );
}

// Vencimentos enviados pela tarefa diária do computador (planilha do Nextcloud).
// compacto: só vencidos e hoje (para o Dashboard).
export async function VencimentosPlanilha({ compacto = false }: { compacto?: boolean }) {
  const supabase = await createClient();
  const { data: envio } = await supabase
    .from("planilha_envios")
    .select("*")
    .order("recebido_em", { ascending: false })
    .limit(1)
    .maybeSingle<PlanilhaEnvio>();

  if (!envio) {
    if (compacto) return null;
    return (
      <Card>
        <CardHeader title="Vencimentos da planilha" />
        <CardBody>
          <p className="text-sm text-gray-500">Nenhum envio recebido do computador do escritório ainda.</p>
        </CardBody>
      </Card>
    );
  }

  // A planilha traz todo o histórico em aberto. Na tela: vencidos dos últimos 30 dias, hoje e
  // próximos 7 dias. Os vencidos mais antigos aparecem só como contagem.
  const hoje = hojeNatal();
  const limite = somaDias(hoje, 7);
  const corte = somaDias(hoje, -30);
  const [{ data }, { count: antigos }] = await Promise.all([
    supabase
      .from("planilha_vencimentos")
      .select("*")
      .eq("envio_id", envio.id)
      .gte("vencimento", corte)
      .lte("vencimento", limite)
      .order("vencimento")
      .limit(1000)
      .returns<PlanilhaVencimento[]>(),
    supabase
      .from("planilha_vencimentos")
      .select("id", { count: "exact", head: true })
      .eq("envio_id", envio.id)
      .lt("vencimento", corte),
  ]);
  const itens = data ?? [];
  const qtdAntigos = antigos ?? 0;
  const rodapeAntigos = qtdAntigos
    ? `Há também ${qtdAntigos} ${qtdAntigos === 1 ? "item vencido" : "itens vencidos"} há mais de 30 dias sem "SIM" na coluna de pago da planilha.`
    : null;

  const vencidos = itens.filter((v) => v.vencimento < hoje).reverse();
  const deHoje = itens.filter((v) => v.vencimento === hoje);
  const proximos = itens.filter((v) => v.vencimento > hoje && v.vencimento <= limite);

  const recebido = new Date(envio.recebido_em);
  const recebidoHoje = recebido.toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" }) === hoje;
  const quando = recebido.toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" });
  const subtitulo = (
    <span className={recebidoHoje ? undefined : "text-amber-700"}>
      {recebidoHoje ? "Atualizado" : "Sem envio hoje. Último envio"} em {quando}
      {envio.arquivo ? ` · ${envio.arquivo}` : ""}
    </span>
  );

  if (compacto && !vencidos.length && !deHoje.length && recebidoHoje && !qtdAntigos) {
    return (
      <Card>
        <CardHeader title="Contas da planilha" subtitle={subtitulo} />
        <CardBody>
          <p className="text-sm text-gray-500">Nada vencendo hoje.</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card className={vencidos.length || deHoje.length ? "border-amber-200" : undefined}>
      <CardHeader title={compacto ? "Contas da planilha" : "Vencimentos da planilha"} subtitle={subtitulo} />
      <CardBody className="space-y-4">
        <Grupo
          titulo="Vencidos nos últimos 30 dias"
          itens={vencidos}
          tom="text-red-700"
          limite={compacto ? 5 : 15}
          rodape={rodapeAntigos}
        />
        <Grupo titulo="Vencem hoje" itens={deHoje} tom="text-amber-700" />
        {compacto ? null : <Grupo titulo="Próximos 7 dias" itens={proximos} tom="text-gray-600" />}
        {!vencidos.length && !deHoje.length && !qtdAntigos && (compacto || !proximos.length) ? (
          <p className="text-sm text-gray-500">Nada vencendo hoje{compacto ? "" : " nem nos próximos 7 dias"}.</p>
        ) : null}
      </CardBody>
    </Card>
  );
}
