import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CartaoForm } from "@/components/despesas/CartaoForm";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { createCartao } from "@/app/despesas/actions";
import type { Cartao } from "@/lib/types";

export const revalidate = 0;

export default async function CartoesPage() {
  if (!(await exigirFinanceiroPagina("/despesas/cartoes"))) return <AcessoRestrito />;
  const supabase = await createClient();
  const { data: cartoes } = await supabase.from("cartoes").select("*").order("nome").returns<Cartao[]>();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-col gap-1">
        <Link href="/despesas" className="text-xs text-gray-500 hover:text-brand-700">
          ← Despesas
        </Link>
        <h1 className="text-xl font-semibold text-gray-900">Cartões de crédito</h1>
        <p className="text-sm text-gray-500">Usados nas despesas pagas no cartão. As parcelas entram nas faturas.</p>
      </div>

      <Card className="p-0">
        <CardHeader title="Cartões cadastrados" />
        {!cartoes || cartoes.length === 0 ? (
          <EmptyState title="Nenhum cartão cadastrado" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {cartoes.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {c.nome}
                    {c.final ? <span className="font-normal text-gray-400"> · final {c.final}</span> : null}
                  </p>
                  <p className="text-xs text-gray-500">
                    {c.instituicao}
                    {c.titular ? ` · ${c.titular}` : ""} · fecha dia {c.dia_fechamento} · vence dia {c.dia_vencimento}
                  </p>
                </div>
                <div className="flex gap-2">
                  {c.uso_diretoria ? <Badge className="bg-purple-100 text-purple-800">Diretoria</Badge> : null}
                  {!c.ativo ? <Badge className="bg-gray-200 text-gray-600">Inativo</Badge> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Novo cartão" />
        <CardBody>
          <CartaoForm action={createCartao} />
        </CardBody>
      </Card>
    </div>
  );
}
