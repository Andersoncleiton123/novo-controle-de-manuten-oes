"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { FieldGroup, Input, Select, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { FORMA_PAGAMENTO_LABEL, GRUPO_LABEL, TIPO_DOCUMENTO_LABEL } from "@/lib/labels";
import { todayISO, vehicleOptionLabel } from "@/lib/format";
import type { Cartao, Categoria, CentroCusto, FormaPagamento, GrupoCategoria, Vehicle } from "@/lib/types";

type ActionResult = { error?: string; id?: string; aviso?: string };

type Props = {
  categorias: Categoria[];
  centros: CentroCusto[];
  cartoes: Pick<Cartao, "id" | "nome" | "final" | "uso_diretoria">[];
  fornecedores: { id: string; nome: string }[];
  veiculos: Pick<Vehicle, "id" | "nome" | "identificador" | "numero_interno">[];
  action: (formData: FormData) => Promise<ActionResult>;
};

// Divide o total em parcelas iguais (a última leva a diferença) e soma meses ao primeiro vencimento.
function gerarParcelas(total: number, qtd: number, primeiro: string) {
  const base = Math.floor((total / qtd) * 100) / 100;
  const resto = Math.round((total - base * qtd) * 100) / 100;
  const [y, m, d] = (primeiro || todayISO()).split("-").map(Number);
  return Array.from({ length: qtd }, (_, i) => {
    const alvo = new Date(Date.UTC(y, m - 1 + i, 1));
    const ultimoDia = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
    alvo.setUTCDate(Math.min(d, ultimoDia));
    return {
      vencimento: alvo.toISOString().slice(0, 10),
      valor: (i === qtd - 1 ? base + resto : base).toFixed(2),
    };
  });
}

export function DespesaForm({ categorias, centros, cartoes, fornecedores, veiculos, action }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [grupo, setGrupo] = useState<GrupoCategoria | "">("");
  const [categoriaId, setCategoriaId] = useState("");
  const [centroId, setCentroId] = useState("");
  const [forma, setForma] = useState<FormaPagamento>("boleto");
  const [total, setTotal] = useState("");
  const [qtd, setQtd] = useState(1);
  const [primeiro, setPrimeiro] = useState(todayISO());

  const categoria = categorias.find((c) => c.id === categoriaId);
  const categoriasDoGrupo = categorias.filter((c) => c.grupo === grupo);
  const centroSelecionado = centros.find((c) => c.id === centroId);
  const cartoesPermitidos = cartoes.filter((c) => !c.uso_diretoria || centroSelecionado?.restrito_diretoria);

  const totalNumero = Number(total.replace(",", "."));
  const linhas = useMemo(
    () => (forma !== "cartao_credito" && totalNumero > 0 ? gerarParcelas(totalNumero, qtd, primeiro) : []),
    [forma, totalNumero, qtd, primeiro],
  );
  const chaveLinhas = `${forma}-${totalNumero}-${qtd}-${primeiro}`;

  function escolherGrupo(g: GrupoCategoria | "") {
    setGrupo(g);
    setCategoriaId("");
    // Conta da diretoria já indica o centro de custo da diretoria.
    const padrao = categorias.find((c) => c.grupo === g && c.centro_custo_padrao_id)?.centro_custo_padrao_id;
    setCentroId(padrao ?? "");
  }

  function escolherCategoria(id: string) {
    setCategoriaId(id);
    const c = categorias.find((x) => x.id === id);
    if (c?.centro_custo_padrao_id) setCentroId(c.centro_custo_padrao_id);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const formData = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await action(formData);
          if (result?.error) {
            setError(result.error);
            return;
          }
          router.push(result?.aviso ? `/despesas?aviso=${encodeURIComponent(result.aviso)}` : "/despesas");
          router.refresh();
        });
      }}
      className="space-y-6"
    >
      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">Lançamento</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldGroup label="Tipo de lançamento" htmlFor="grupo" required>
            <Select id="grupo" value={grupo} onChange={(e) => escolherGrupo(e.target.value as GrupoCategoria | "")} required>
              <option value="" disabled>
                Selecione…
              </option>
              {(Object.keys(GRUPO_LABEL) as GrupoCategoria[]).map((g) => (
                <option key={g} value={g}>
                  {GRUPO_LABEL[g]}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label="Categoria" htmlFor="categoria_id" required>
            <Select
              id="categoria_id"
              name="categoria_id"
              value={categoriaId}
              onChange={(e) => escolherCategoria(e.target.value)}
              required
              disabled={!grupo}
            >
              <option value="" disabled>
                Selecione…
              </option>
              {categoriasDoGrupo.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label="Centro de custo" htmlFor="centro_custo_id" required>
            <Select id="centro_custo_id" name="centro_custo_id" value={centroId} onChange={(e) => setCentroId(e.target.value)} required>
              <option value="" disabled>
                Selecione…
              </option>
              {centros.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label="Data da compra" htmlFor="data_compra" required>
            <Input id="data_compra" name="data_compra" type="date" required defaultValue={todayISO()} />
          </FieldGroup>
          <FieldGroup
            label={categoria?.exige_veiculo ? "Veículo (obrigatório nesta categoria)" : "Veículo"}
            htmlFor="veiculo_id"
            required={categoria?.exige_veiculo}
          >
            <Select id="veiculo_id" name="veiculo_id" defaultValue="" required={categoria?.exige_veiculo}>
              <option value="">{categoria?.exige_veiculo ? "Selecione…" : "Nenhum"}</option>
              {veiculos.map((v) => (
                <option key={v.id} value={v.id}>
                  {vehicleOptionLabel(v)} ({v.identificador})
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label="Natureza" htmlFor="natureza">
            <Select id="natureza" name="natureza" defaultValue="variavel">
              <option value="variavel">Variável</option>
              <option value="fixa">Fixa</option>
            </Select>
          </FieldGroup>
        </div>
        <FieldGroup label="Descrição" htmlFor="descricao" required>
          <Textarea id="descricao" name="descricao" rows={2} required />
        </FieldGroup>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">Fornecedor e documento</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldGroup
            label="Fornecedor cadastrado"
            htmlFor="fornecedor_id"
            hint={categoria?.fornecedor_opcional ? "Opcional nesta categoria." : "Obrigatório nesta categoria."}
          >
            <Select id="fornecedor_id" name="fornecedor_id" defaultValue="">
              <option value="">Nenhum</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label="Ou novo fornecedor (nome)" htmlFor="fornecedor_novo">
            <Input id="fornecedor_novo" name="fornecedor_novo" />
          </FieldGroup>
          <FieldGroup label="Tipo de documento" htmlFor="tipo_documento">
            <Select id="tipo_documento" name="tipo_documento" defaultValue="nota_fiscal">
              {Object.entries(TIPO_DOCUMENTO_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label="Número do documento" htmlFor="numero_documento">
            <Input id="numero_documento" name="numero_documento" />
          </FieldGroup>
          <FieldGroup label="Responsável pela compra" htmlFor="responsavel_compra">
            <Input id="responsavel_compra" name="responsavel_compra" />
          </FieldGroup>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">Pagamento</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FieldGroup label="Valor total (R$)" htmlFor="valor_total" required>
            <Input
              id="valor_total"
              name="valor_total"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={total}
              onChange={(e) => setTotal(e.target.value)}
            />
          </FieldGroup>
          <FieldGroup label="Forma de pagamento" htmlFor="forma_pagamento" required>
            <Select
              id="forma_pagamento"
              name="forma_pagamento"
              value={forma}
              onChange={(e) => {
                const f = e.target.value as FormaPagamento;
                setForma(f);
                if (f === "dinheiro") setQtd(1);
              }}
              required
            >
              {Object.entries(FORMA_PAGAMENTO_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label="Parcelas" htmlFor="qtd_parcelas">
            <Input
              id="qtd_parcelas"
              name="qtd_parcelas"
              type="number"
              min={1}
              max={48}
              value={qtd}
              disabled={forma === "dinheiro"}
              onChange={(e) => setQtd(Math.max(1, Math.min(48, Number(e.target.value) || 1)))}
            />
          </FieldGroup>
        </div>

        {forma === "cartao_credito" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FieldGroup
              label="Cartão"
              htmlFor="cartao_id"
              required
              hint="As parcelas entram nas faturas do cartão, conforme fechamento e vencimento cadastrados."
            >
              <Select id="cartao_id" name="cartao_id" defaultValue="" required>
                <option value="" disabled>
                  Selecione…
                </option>
                {cartoesPermitidos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                    {c.final ? ` (final ${c.final})` : ""}
                  </option>
                ))}
              </Select>
            </FieldGroup>
            {cartoesPermitidos.length === 0 ? (
              <p className="self-end text-xs text-amber-700">Nenhum cartão disponível. Cadastre em Despesas → Cartões.</p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FieldGroup label="Primeiro vencimento" htmlFor="primeiro_vencimento">
                <Input id="primeiro_vencimento" type="date" value={primeiro} onChange={(e) => setPrimeiro(e.target.value)} />
              </FieldGroup>
            </div>
            {linhas.length === 0 ? (
              <p className="text-xs text-gray-500">Informe o valor total para montar as parcelas.</p>
            ) : (
              <div key={chaveLinhas} className="space-y-2">
                {linhas.map((l, i) => (
                  <div key={i} className="grid grid-cols-1 gap-2 rounded-lg border border-gray-200 p-3 sm:grid-cols-6">
                    <p className="text-xs font-medium text-gray-600 sm:col-span-6">
                      Parcela {i + 1} de {linhas.length}
                    </p>
                    <div className="sm:col-span-2">
                      <Input name={`parcela_venc_${i + 1}`} type="date" required defaultValue={l.vencimento} aria-label="Vencimento" />
                    </div>
                    <div className="sm:col-span-1">
                      <Input name={`parcela_valor_${i + 1}`} type="number" step="0.01" min="0.01" required defaultValue={l.valor} aria-label="Valor" />
                    </div>
                    {forma === "boleto" ? (
                      <div className="sm:col-span-3">
                        <Input
                          name={`parcela_linha_${i + 1}`}
                          inputMode="numeric"
                          placeholder="Linha digitável do boleto"
                          className="font-mono"
                          aria-label="Linha digitável"
                        />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <FieldGroup label="Observações" htmlFor="observacoes">
        <Textarea id="observacoes" name="observacoes" rows={2} />
      </FieldGroup>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Lançar despesa"}
        </Button>
      </div>
    </form>
  );
}
