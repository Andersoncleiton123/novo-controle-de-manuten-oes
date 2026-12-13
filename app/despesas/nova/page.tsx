import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiroPagina } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DespesaForm } from "@/components/despesas/DespesaForm";
import { AcessoRestrito } from "@/components/despesas/AcessoRestrito";
import { createDespesa } from "@/app/despesas/actions";
import type { Cartao, Categoria, CentroCusto, Vehicle } from "@/lib/types";

export const revalidate = 0;

export default async function NovaDespesaPage() {
  if (!(await exigirFinanceiroPagina("/despesas/nova"))) return <AcessoRestrito />;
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
      supabase.from("suppliers").select("id, nome").order("nome").returns<{ id: string; nome: string }[]>(),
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
      <Card>
        <CardHeader title="Dados da despesa" />
        <CardBody>
          <DespesaForm
            categorias={categorias ?? []}
            centros={centros ?? []}
            cartoes={cartoes ?? []}
            fornecedores={fornecedores ?? []}
            veiculos={veiculos ?? []}
            action={createDespesa}
          />
        </CardBody>
      </Card>
    </div>
  );
}
