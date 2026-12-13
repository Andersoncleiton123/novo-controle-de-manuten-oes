import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { LancamentoForm } from "@/components/despesas/LancamentoForm";
import { lancarNovo } from "@/app/despesas/actions";
import { carregarLinhas, envioCompletoAtual, hojeNatal } from "@/lib/planilha-dados";
import type { PlanilhaLinhaView } from "@/lib/types";

export const revalidate = 0;

type Params = { ok?: string; tipo?: string; data?: string; centro?: string; nf?: string; fornecedor?: string; cond?: string };

export default async function NovaDespesaPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!(await exigirFinanceiroPagina("/despesas/nova"))) return <AcessoRestrito />;
  const p = await searchParams;
  const envio = await envioCompletoAtual();
  const todas = envio ? await carregarLinhas() : [];
  const distintos = (f: (l: PlanilhaLinhaView) => string | null) =>
    [...new Set(todas.map(f).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const condicoes = envio?.condicoes ?? [];
  const listaCondicoes = [...new Set([...condicoes.map((c) => c.nome), ...distintos((l) => l.cond_pgto)])].sort((a, b) =>
    a.localeCompare(b, "pt-BR", { numeric: true }),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Lançar despesa</h1>
        <p className="text-sm text-gray-500">
          Entra na lista na hora e vai para a cópia da planilha na pasta alterado no próximo envio do PC.
        </p>
      </div>
      {p.ok ? (
        <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Lançado. Data, placa, NF, fornecedor e condição foram mantidos para o próximo item.
        </div>
      ) : null}
      {!envio ? (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          A planilha completa ainda não chegou do PC; as listas de fornecedores e condições ficam vazias até lá.
        </div>
      ) : null}
      <Card>
        <CardHeader title="Lançamento" />
        <CardBody>
          <LancamentoForm
            condicoes={condicoes}
            hoje={hojeNatal()}
            listas={{
              centros: distintos((l) => l.centro),
              fornecedores: distintos((l) => l.fornecedor),
              condicoes: listaCondicoes.length ? listaCondicoes : ["PIX", "BOLETO 1X", "CARTAO 1X"],
              bancos: distintos((l) => l.banco),
            }}
            padroes={{ tipo: p.tipo, data: p.data, centro: p.centro, nf: p.nf, fornecedor: p.fornecedor, cond: p.cond }}
            action={lancarNovo}
          />
        </CardBody>
      </Card>
    </div>
  );
}
