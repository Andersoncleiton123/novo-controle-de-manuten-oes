import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DespesaForm } from "@/components/despesas/DespesaForm";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { createDespesa } from "@/app/despesas/actions";
import type { Cartao, Categoria, CentroCusto, Vehicle } from "@/lib/types";

export const revalidate = 0;

type Params = {
  ok?: string;
  aviso?: string;
  data_compra?: string;
  veiculo_id?: string;
  fornecedor_nome?: string;
  numero_documento?: string;
  categoria_id?: string;
};

export default async function NovaDespesaPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!(await exigirFinanceiroPagina("/despesas/nova"))) return <AcessoRestrito />;
  const p = await searchParams;
  const supabase = await createClient();

  const [{ data: categorias }, { data: centros }, { data: cartoes }, { data: fornecedores }, { data: veiculos }] =
    await Promise.all([
      supabase.from("categorias").select("*").eq("ativo", true).order("ordem").returns<Categoria[]>(),
      supabase.from("centros_custo").select("*").eq("ativo", true).order("nome").returns<CentroCusto[]>(),
      supabase
        .from("cartoes")
        .select("id, nome, final, uso_diretoria")
        .eq("ativo", true)
        .order("nome")
        .returns<Pick<Cartao, "id" | "nome" | "final" | "uso_diretoria">[]>(),
      supabase.from("suppliers").select("nome").order("nome").returns<{ nome: string }[]>(),
      supabase
        .from("vehicles")
        .select("id, nome, identificador, numero_interno")
        .neq("status", "desmobilizado")
        .order("numero_interno")
        .returns<Pick<Vehicle, "id" | "nome" | "identificador" | "numero_interno">[]>(),
    ]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Lançar despesa</h1>
        <p className="text-sm text-gray-500">Contas administrativas, da diretoria e de manutenção da frota.</p>
      </div>
      {p.ok ? (
        <div className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
          Despesa lançada. Os dados da nota foram mantidos para o próximo item.
        </div>
      ) : null}
      {p.aviso ? <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{p.aviso}</div> : null}
      <Card>
        <CardHeader title="Lançamento rápido" />
        <CardBody>
          <DespesaForm
            categorias={categorias ?? []}
            centros={centros ?? []}
            cartoes={cartoes ?? []}
            fornecedores={(fornecedores ?? []).map((f) => f.nome)}
            padroes={{
              data: p.data_compra,
              veiculoId: p.veiculo_id,
              fornecedor: p.fornecedor_nome,
              nf: p.numero_documento,
              categoriaId: p.categoria_id,
            }}
            veiculos={veiculos ?? []}
            action={createDespesa}
          />
        </CardBody>
      </Card>
    </div>
  );
}
