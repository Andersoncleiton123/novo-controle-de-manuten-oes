import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { LinhaForm } from "@/components/despesas/LinhaForm";
import { AlteracaoBadge, SituacaoBadge } from "@/components/despesas/SituacaoBadge";
import { desfazerPagamento, pagarLinha, salvarLinha } from "@/app/despesas/actions";
import { carregarLinhas, ehEntrada, envioCompletoAtual, hojeNatal, situacaoDe } from "@/lib/planilha-dados";
import { formatDateTime } from "@/lib/format";
import type { PlanilhaLinhaView } from "@/lib/types";

export const revalidate = 0;

export default async function LinhaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await exigirFinanceiroPagina(`/despesas/${id}`))) return <AcessoRestrito />;
  if (!/^[la]-[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: linha } = await supabase.from("v_planilha").select("*").eq("id", id).maybeSingle<PlanilhaLinhaView>();
  if (!linha) notFound();

  const [envio, todas] = await Promise.all([envioCompletoAtual(), carregarLinhas()]);
  const distintos = (f: (l: PlanilhaLinhaView) => string | null) =>
    [...new Set(todas.map(f).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const condicoes = envio?.condicoes ?? [];
  const hoje = hojeNatal();

  const { data: alt } = linha.alteracao_id
    ? await supabase.from("planilha_alteracoes").select("*").eq("id", linha.alteracao_id).maybeSingle()
    : { data: null };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">{linha.fornecedor ?? "Lançamento"}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-500">
          <span>{linha.linha ? `Linha ${linha.linha} da planilha` : "Lançado no sistema"}</span>
          <SituacaoBadge situacao={situacaoDe(linha, hoje)} entrada={ehEntrada(linha)} />
          <AlteracaoBadge status={linha.alteracao_status} novo={linha.origem === "sistema"} />
        </div>
        {alt ? (
          <p className="mt-1 text-xs text-gray-500">
            Última alteração em {formatDateTime(alt.atualizado_em)}
            {alt.arquivo_alterado ? ` · arquivo ${alt.arquivo_alterado}` : ""}
            {alt.mensagem ? ` · ${alt.mensagem}` : ""}
          </p>
        ) : null}
      </div>
      <Card>
        <CardHeader title="Dados do lançamento" subtitle="As mudanças vão para a cópia da planilha na pasta alterado." />
        <CardBody>
          <LinhaForm
            linha={linha}
            condicoes={condicoes}
            hoje={hoje}
            listas={{
              centros: distintos((l) => l.centro),
              fornecedores: distintos((l) => l.fornecedor),
              condicoes: [...new Set([...condicoes.map((c) => c.nome), ...distintos((l) => l.cond_pgto)])].sort(),
              bancos: distintos((l) => l.banco),
            }}
            salvar={salvarLinha}
            pagar={pagarLinha}
            desfazer={desfazerPagamento}
          />
        </CardBody>
      </Card>
      {linha.extras && Object.keys(linha.extras).length ? (
        <Card>
          <CardHeader title="Outras colunas da planilha" />
          <CardBody>
            <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              {Object.entries(linha.extras).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-gray-500">{k}</dt>
                  <dd className="text-gray-900">{v}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
