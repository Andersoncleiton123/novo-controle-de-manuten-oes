import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { formatCurrency, formatDate } from "@/lib/format";
import type { PlanilhaEnvio, PlanilhaLinhaView, PlanilhaVencimento } from "@/lib/types";
import { ehEntrada, envioCompletoAtual, hojeNatal, somaDias } from "@/lib/planilha-dados";


function Linha({ v }: { v: PlanilhaVencimento }) {
  const nf = v.nf ? (/^\d/.test(v.nf) ? `NF ${v.nf}` : v.nf) : null;
  const detalhe = [v.descricao, v.placa, nf, v.forma_pagamento, v.parcela ? `parcela ${v.parcela}` : null]
    .filter(Boolean)
    .join(" · ");
  const editavel = v.id.startsWith("l-") || v.id.startsWith("a-");
  const conteudo = (
    <>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-gray-900">{v.fornecedor ?? "Sem fornecedor"}</p>
        {detalhe ? <p className="truncate text-xs text-gray-500">{detalhe}</p> : null}
        {v.observacao ? <p className="truncate text-xs text-gray-400">{v.observacao}</p> : null}
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-semibold text-gray-900">{v.valor !== null ? formatCurrency(v.valor) : "—"}</p>
        <p className="text-xs text-gray-500">{formatDate(v.vencimento)}</p>
      </div>
    </>
  );
  return (
    <li>
      {editavel ? (
        <Link href={`/despesas/${v.id}`} className="-mx-2 flex items-start justify-between gap-3 rounded px-2 py-2 hover:bg-gray-50">
          {conteudo}
        </Link>
      ) : (
        <div className="flex items-start justify-between gap-3 py-2">{conteudo}</div>
      )}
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
  rodape?: React.ReactNode;
}) {
  if (!itens.length) return null;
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
      <ul className={`divide-y divide-gray-100 ${!limite && itens.length > 15 ? "max-h-[32rem] overflow-y-auto pr-1" : ""}`}>
        {visiveis.map((v) => (
          <Linha key={v.id} v={v} />
        ))}
      </ul>
      {ocultos > 0 && !rodape ? <p className="pt-1 text-xs text-gray-500">E mais {ocultos}.</p> : null}
      {rodape ? <div className="pt-1 text-xs">{rodape}</div> : null}
    </div>
  );
}

// Vencimentos enviados pela tarefa diária do computador (planilha do Nextcloud).
// compacto: só vencidos e hoje (para o Dashboard).
export async function VencimentosPlanilha({ compacto = false }: { compacto?: boolean }) {
  const supabase = await createClient();
  // Com a planilha completa no sistema, usa ela (com as alterações feitas aqui); senão, o envio só de vencimentos.
  const completo = await envioCompletoAtual();
  const { data: envioVencimentos } = completo
    ? { data: null }
    : await supabase
        .from("planilha_envios")
        .select("*")
        .eq("tipo", "vencimentos")
        .order("recebido_em", { ascending: false })
        .limit(1)
        .maybeSingle<PlanilhaEnvio>();
  const envio = completo ?? envioVencimentos;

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

  // A consulta vem em blocos de 1.000 linhas (limite do banco).
  const hoje = hojeNatal();
  const limite = somaDias(hoje, 7);
  const itens: PlanilhaVencimento[] = [];
  for (let de = 0; de < 50000; de += 1000) {
    let lote: PlanilhaVencimento[] = [];
    if (completo) {
      const { data } = await supabase
        .from("v_planilha")
        .select("*")
        .eq("pago", false)
        .lte("vencimento", limite)
        .order("vencimento")
        .order("id")
        .range(de, de + 999)
        .returns<PlanilhaLinhaView[]>();
      lote = (data ?? [])
        .filter((l) => !ehEntrada(l))
        .map((l) => ({
          id: l.id,
          envio_id: envio.id,
          vencimento: l.vencimento!,
          fornecedor: l.fornecedor,
          descricao: l.servico,
          placa: l.centro,
          nf: l.nf,
          forma_pagamento: l.cond_pgto,
          parcela: l.parcela,
          valor: l.valor_parcela,
          observacao: null,
        }));
      if (!data || data.length < 1000) {
        itens.push(...lote);
        break;
      }
    } else {
      const { data } = await supabase
        .from("planilha_vencimentos")
        .select("*")
        .eq("envio_id", envio.id)
        .lte("vencimento", limite)
        .order("vencimento")
        .order("id")
        .range(de, de + 999)
        .returns<PlanilhaVencimento[]>();
      lote = data ?? [];
      if (!data || data.length < 1000) {
        itens.push(...lote);
        break;
      }
    }
    itens.push(...lote);
  }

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

  if (compacto && !vencidos.length && !deHoje.length && recebidoHoje) {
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
          titulo="Vencidos"
          itens={vencidos}
          tom="text-red-700"
          limite={compacto ? 5 : undefined}
          rodape={
            compacto && vencidos.length > 5 ? (
              <Link href="/despesas#vencimentos-planilha" className="font-medium text-brand-700 underline">
                Ver todos os {vencidos.length} vencidos
              </Link>
            ) : null
          }
        />
        <Grupo titulo="Vencem hoje" itens={deHoje} tom="text-amber-700" />
        {compacto ? null : <Grupo titulo="Próximos 7 dias" itens={proximos} tom="text-gray-600" />}
        {!vencidos.length && !deHoje.length && (compacto || !proximos.length) ? (
          <p className="text-sm text-gray-500">Nada vencendo hoje{compacto ? "" : " nem nos próximos 7 dias"}.</p>
        ) : null}
      </CardBody>
    </Card>
  );
}
