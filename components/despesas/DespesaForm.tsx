"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { FieldGroup, Input, Select, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { FORMA_PAGAMENTO_LABEL, GRUPO_LABEL } from "@/lib/labels";
import { formatCurrency, todayISO } from "@/lib/format";
import type { DocumentoLido, ParcelaLida } from "@/lib/leitura-pdf";
import { ImportarPdf } from "@/components/despesas/ImportarPdf";
import type { Cartao, Categoria, CentroCusto, FormaPagamento, GrupoCategoria, Vehicle } from "@/lib/types";

type ActionResult = { error?: string; id?: string; aviso?: string };

export type DespesaPadroes = {
  data?: string;
  veiculoId?: string;
  fornecedor?: string;
  nf?: string;
  categoriaId?: string;
  descricao?: string;
  observacoes?: string;
  valor?: number;
  forma?: FormaPagamento;
  parcelas?: ParcelaLida[];
};

type Props = {
  categorias: Categoria[];
  centros: CentroCusto[];
  cartoes: Pick<Cartao, "id" | "nome" | "final" | "uso_diretoria">[];
  fornecedores: string[];
  veiculos: Pick<Vehicle, "id" | "nome" | "identificador" | "numero_interno">[];
  padroes: DespesaPadroes;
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
    return { vencimento: alvo.toISOString().slice(0, 10), valor: (i === qtd - 1 ? base + resto : base).toFixed(2) };
  });
}

function somaDias(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const GRUPOS = Object.keys(GRUPO_LABEL) as GrupoCategoria[];

// Monta os valores iniciais do formulário a partir do PDF lido, sem perder o que já foi escolhido.
function padroesDoPdf(doc: DocumentoLido, atual: DespesaPadroes, form: HTMLFormElement | null): DespesaPadroes {
  const campo = (nome: string) => {
    const el = form?.elements.namedItem(nome) as HTMLInputElement | HTMLSelectElement | null;
    return el?.value || undefined;
  };
  const obs = [campo("observacoes"), doc.cnpj ? `CNPJ do fornecedor: ${doc.cnpj}` : null].filter(Boolean).join("\n");
  return {
    ...atual,
    data: doc.dataEmissao ?? campo("data_compra") ?? atual.data,
    veiculoId: campo("veiculo_id") ?? atual.veiculoId,
    categoriaId: campo("categoria_id") ?? atual.categoriaId,
    descricao: campo("descricao") ?? atual.descricao,
    fornecedor: doc.fornecedor ?? campo("fornecedor_nome") ?? atual.fornecedor,
    nf: doc.numeroNf ?? campo("numero_documento") ?? atual.nf,
    valor: doc.valorTotal ?? undefined,
    forma: doc.parcelas.length ? "boleto" : ((campo("forma_pagamento") as FormaPagamento | undefined) ?? atual.forma),
    parcelas: doc.parcelas,
    observacoes: obs || undefined,
  };
}

export function DespesaForm(props: Props) {
  const [padroes, setPadroes] = useState<DespesaPadroes>(props.padroes);
  const [versao, setVersao] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <div className="space-y-5">
      <ImportarPdf
        onLido={(doc) => {
          setPadroes((atual) => padroesDoPdf(doc, atual, formRef.current));
          setVersao((v) => v + 1);
        }}
      />
      <FormularioDespesa key={versao} {...props} padroes={padroes} formRef={formRef} />
    </div>
  );
}

function FormularioDespesa({
  categorias,
  centros,
  cartoes,
  fornecedores,
  veiculos,
  padroes,
  action,
  formRef,
}: Props & { formRef: React.RefObject<HTMLFormElement> }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const outra = useRef(false);

  const [categoriaId, setCategoriaId] = useState(padroes.categoriaId ?? "");
  const importadas = padroes.parcelas ?? [];
  const somaImportadas = Math.round(importadas.reduce((a, p) => a + p.valor, 0) * 100) / 100;
  const [forma, setForma] = useState<FormaPagamento>(padroes.forma ?? "boleto");
  const [total, setTotal] = useState(padroes.valor ? padroes.valor.toFixed(2) : "");
  const [qtd, setQtd] = useState(Math.min(Math.max(importadas.length, 1), 12));
  const [primeiro, setPrimeiro] = useState(importadas[0]?.vencimento ?? somaDias(padroes.data ?? todayISO(), 30));
  // Boletos lidos do PDF valem enquanto o usuário não mexe em valor, parcelas, vencimento ou forma.
  const [usarImportadas, setUsarImportadas] = useState(importadas.length > 0);

  const categoria = categorias.find((c) => c.id === categoriaId);
  const centro = centros.find((c) => c.id === categoria?.centro_custo_padrao_id);
  const cartoesPermitidos = cartoes.filter((c) => !c.uso_diretoria || centro?.restrito_diretoria);

  const totalNumero = Number(total.replace(",", "."));
  const importadasBatem = usarImportadas && importadas.length <= 12 && Math.abs(somaImportadas - totalNumero) < 0.005;
  const linhas = useMemo(() => {
    if (forma === "cartao_credito" || !(totalNumero > 0)) return [];
    if (importadasBatem) {
      return importadas.map((p) => ({ vencimento: p.vencimento ?? primeiro, valor: p.valor.toFixed(2), linha: p.linha }));
    }
    return gerarParcelas(totalNumero, qtd, primeiro).map((l, i) => ({
      ...l,
      linha: usarImportadas ? (importadas[i]?.linha ?? "") : "",
    }));
  }, [forma, totalNumero, qtd, primeiro, importadasBatem, importadas, usarImportadas]);
  const avisoSoma =
    importadas.length > 0 && usarImportadas && !importadasBatem && totalNumero > 0
      ? `Os boletos do PDF somam ${formatCurrency(somaImportadas)} e o valor da compra é ${formatCurrency(totalNumero)}. Confira as parcelas.`
      : null;

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const formData = new FormData(e.currentTarget);
        const lancarOutra = outra.current;
        startTransition(async () => {
          const result = await action(formData);
          if (result?.error) {
            setError(result.error);
            return;
          }
          if (lancarOutra) {
            // Próximo item da mesma nota: mantém data, placa, fornecedor, NF e categoria.
            const q = new URLSearchParams({ ok: "1" });
            for (const k of ["data_compra", "veiculo_id", "fornecedor_nome", "numero_documento", "categoria_id"]) {
              const v = String(formData.get(k) ?? "");
              if (v) q.set(k, v);
            }
            if (result.aviso) q.set("aviso", result.aviso);
            window.location.href = `/despesas/nova?${q.toString()}`;
            return;
          }
          router.push(result?.aviso ? `/despesas?aviso=${encodeURIComponent(result.aviso)}` : "/despesas?ok=1");
          router.refresh();
        });
      }}
      className="space-y-5"
    >
      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <FieldGroup label="Data" htmlFor="data_compra" required>
          <Input id="data_compra" name="data_compra" type="date" required defaultValue={padroes.data ?? todayISO()} />
        </FieldGroup>
        <FieldGroup
          label="Caminhão (placa)"
          htmlFor="veiculo_id"
          required={categoria?.exige_veiculo}
          hint={categoria && !categoria.exige_veiculo ? "Opcional nesta categoria." : undefined}
        >
          <Select id="veiculo_id" name="veiculo_id" defaultValue={padroes.veiculoId ?? ""} required={categoria?.exige_veiculo}>
            <option value="">Nenhum</option>
            {veiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.identificador}
                {v.numero_interno ? ` — ${v.numero_interno}` : v.nome ? ` — ${v.nome}` : ""}
              </option>
            ))}
          </Select>
        </FieldGroup>
        <FieldGroup label="NF" htmlFor="numero_documento" hint="Deixe vazio se for sem nota.">
          <Input id="numero_documento" name="numero_documento" defaultValue={padroes.nf ?? ""} />
        </FieldGroup>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FieldGroup
          label="Fornecedor"
          htmlFor="fornecedor_nome"
          required={!categoria?.fornecedor_opcional}
          hint="Digite o nome. Se ainda não existir, o sistema cadastra."
        >
          <Input
            id="fornecedor_nome"
            name="fornecedor_nome"
            list="lista-fornecedores"
            autoComplete="off"
            defaultValue={padroes.fornecedor ?? ""}
            required={!categoria?.fornecedor_opcional}
          />
          <datalist id="lista-fornecedores">
            {fornecedores.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </FieldGroup>
        <FieldGroup
          label="Categoria"
          htmlFor="categoria_id"
          required
          hint={centro ? `Centro de custo: ${centro.nome}` : undefined}
        >
          <Select id="categoria_id" name="categoria_id" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} required>
            <option value="" disabled>
              Selecione…
            </option>
            {GRUPOS.map((g) => (
              <optgroup key={g} label={GRUPO_LABEL[g]}>
                {categorias
                  .filter((c) => c.grupo === g)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
          <input type="hidden" name="centro_custo_id" value={centro?.id ?? ""} />
        </FieldGroup>
      </div>

      <FieldGroup label="Serviço executado / descrição" htmlFor="descricao" required>
        <Input id="descricao" name="descricao" required defaultValue={padroes.descricao ?? ""} />
      </FieldGroup>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <FieldGroup label="Valor da compra (R$)" htmlFor="valor_total" required>
          <Input
            id="valor_total"
            name="valor_total"
            type="number"
            step="0.01"
            min="0.01"
            required
            value={total}
            onChange={(e) => {
              setTotal(e.target.value);
              setUsarImportadas(false);
            }}
          />
        </FieldGroup>
        <FieldGroup label="Pagamento" htmlFor="forma_pagamento" required>
          <Select
            id="forma_pagamento"
            name="forma_pagamento"
            value={forma}
            onChange={(e) => {
              const f = e.target.value as FormaPagamento;
              setForma(f);
              setUsarImportadas(false);
              if (f !== "boleto" && f !== "cartao_credito") setQtd(1);
            }}
          >
            {Object.entries(FORMA_PAGAMENTO_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FieldGroup>
        <FieldGroup label="Parcelas" htmlFor="qtd_parcelas">
          <Select
            id="qtd_parcelas"
            name="qtd_parcelas"
            value={qtd}
            disabled={forma !== "boleto" && forma !== "cartao_credito"}
            onChange={(e) => {
              setQtd(Number(e.target.value));
              setUsarImportadas(false);
            }}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}x
              </option>
            ))}
          </Select>
        </FieldGroup>
      </div>

      {forma === "cartao_credito" ? (
        <FieldGroup
          label="Cartão"
          htmlFor="cartao_id"
          required
          hint={
            <>
              As parcelas entram nas faturas do cartão.{" "}
              <a href="/despesas/cartoes" className="underline">
                Cadastrar cartão
              </a>
            </>
          }
        >
          <Select id="cartao_id" name="cartao_id" defaultValue={cartoesPermitidos.length === 1 ? cartoesPermitidos[0].id : ""} required>
            <option value="" disabled>
              {cartoesPermitidos.length ? "Selecione…" : "Nenhum cartão cadastrado"}
            </option>
            {cartoesPermitidos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
                {c.final ? ` (final ${c.final})` : ""}
              </option>
            ))}
          </Select>
        </FieldGroup>
      ) : linhas.length ? (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <div className="flex flex-wrap items-end gap-3">
            <FieldGroup label={qtd > 1 ? "1º vencimento" : "Vencimento"} htmlFor="primeiro_vencimento">
              <Input id="primeiro_vencimento" type="date" value={primeiro} onChange={(e) => {
                  setPrimeiro(e.target.value);
                  setUsarImportadas(false);
                }} />
            </FieldGroup>
            <p className="pb-2 text-xs text-gray-500">As demais parcelas vencem no mesmo dia dos meses seguintes. Ajuste abaixo se precisar.</p>
          </div>
          {avisoSoma ? <p className="text-xs text-amber-700">{avisoSoma}</p> : null}
          <div key={`${forma}-${totalNumero}-${qtd}-${primeiro}-${importadasBatem}`} className="space-y-2">
            {linhas.map((l, i) => (
              <div key={i} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
                <span className="text-xs font-medium text-gray-600 sm:col-span-1">
                  {i + 1}/{linhas.length}
                </span>
                <div className="sm:col-span-3">
                  <Input name={`parcela_venc_${i + 1}`} type="date" required defaultValue={l.vencimento} aria-label="Vencimento" />
                </div>
                <div className="sm:col-span-2">
                  <Input name={`parcela_valor_${i + 1}`} type="number" step="0.01" min="0.01" required defaultValue={l.valor} aria-label="Valor" />
                </div>
                {forma === "boleto" ? (
                  <div className="sm:col-span-6">
                    <Input
                      name={`parcela_linha_${i + 1}`}
                      inputMode="numeric"
                      placeholder="Linha digitável (opcional)"
                      className="font-mono"
                      aria-label="Linha digitável"
                      defaultValue={l.linha}
                    />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <details className="rounded-lg border border-gray-200 px-3 py-2">
        <summary className="cursor-pointer text-sm text-gray-600">Mais detalhes (opcional)</summary>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldGroup label="Responsável pela compra" htmlFor="responsavel_compra">
            <Input id="responsavel_compra" name="responsavel_compra" />
          </FieldGroup>
          <FieldGroup label="Natureza" htmlFor="natureza">
            <Select id="natureza" name="natureza" defaultValue="variavel">
              <option value="variavel">Variável</option>
              <option value="fixa">Fixa (todo mês)</option>
            </Select>
          </FieldGroup>
          <div className="sm:col-span-2">
            <FieldGroup label="Observações" htmlFor="observacoes">
              <Textarea id="observacoes" name="observacoes" rows={2} defaultValue={padroes.observacoes ?? ""} />
            </FieldGroup>
          </div>
        </div>
      </details>

      <div className="flex flex-col-reverse justify-end gap-2 pt-1 sm:flex-row">
        <Button type="submit" variant="secondary" disabled={pending} onClick={() => (outra.current = true)}>
          {pending && outra.current ? "Salvando…" : "Salvar e lançar outra da mesma nota"}
        </Button>
        <Button type="submit" disabled={pending} onClick={() => (outra.current = false)}>
          {pending && !outra.current ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </form>
  );
}
