"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FieldGroup, Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { formatCurrency } from "@/lib/format";
import { parcelasDaCondicao, type Condicao } from "@/lib/planilha";
import type { PlanilhaLinhaView } from "@/lib/types";

type Resultado = { error?: string; ok?: boolean };

type Props = {
  linha: PlanilhaLinhaView;
  condicoes: Condicao[];
  listas: { centros: string[]; fornecedores: string[]; condicoes: string[]; bancos: string[] };
  hoje: string;
  salvar: (id: string, formData: FormData) => Promise<Resultado>;
  pagar: (id: string, data: string, banco: string) => Promise<Resultado>;
  desfazer: (id: string) => Promise<Resultado>;
};

function Lista({ id, itens }: { id: string; itens: string[] }) {
  return (
    <datalist id={id}>
      {itens.map((i) => (
        <option key={i} value={i} />
      ))}
    </datalist>
  );
}

export function LinhaForm({ linha, condicoes, listas, hoje, salvar, pagar, desfazer }: Props) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [pago, setPago] = useState(linha.pago ? "SIM" : "NÃO");
  const [valor, setValor] = useState(linha.valor_compra?.toFixed(2) ?? "");
  const [cond, setCond] = useState(linha.cond_pgto ?? "");
  const [dataPg, setDataPg] = useState(linha.data_pagamento ?? hoje);
  const [banco, setBanco] = useState(linha.banco ?? "");

  const n = cond ? parcelasDaCondicao(cond, condicoes) : 1;
  const valorParcela = Number(valor) > 0 ? Number(valor) / n : 0;

  function executar(acao: () => Promise<Resultado>) {
    setErro(null);
    startTransition(async () => {
      const r = await acao();
      if (r.error) {
        setErro(r.error);
        return;
      }
      router.push("/despesas?ok=1");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {erro ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div> : null}

      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
        {linha.pago ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-700">
              Marcado como pago{linha.banco ? ` · ${linha.banco}` : ""}
              {linha.data_pagamento ? ` · em ${linha.data_pagamento.split("-").reverse().join("/")}` : ""}.
            </p>
            <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => executar(() => desfazer(linha.id))}>
              Desfazer pagamento
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <FieldGroup label="Data do pagamento" htmlFor="pg_data">
              <Input id="pg_data" type="date" value={dataPg} onChange={(e) => setDataPg(e.target.value)} />
            </FieldGroup>
            <FieldGroup label="Banco" htmlFor="pg_banco">
              <Input id="pg_banco" list="lista-bancos" value={banco} onChange={(e) => setBanco(e.target.value.toUpperCase())} />
            </FieldGroup>
            <Button type="button" disabled={pending} onClick={() => executar(() => pagar(linha.id, dataPg, banco))}>
              Marcar como pago
            </Button>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          executar(() => salvar(linha.id, fd));
        }}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FieldGroup label="Tipo" htmlFor="tipo">
            <Select id="tipo" name="tipo" defaultValue={linha.tipo ?? "D"}>
              <option value="D">D (despesa)</option>
              <option value="E">E (entrada)</option>
            </Select>
          </FieldGroup>
          <FieldGroup label="Data da compra" htmlFor="data">
            <Input id="data" name="data" type="date" defaultValue={linha.data ?? ""} />
          </FieldGroup>
          <FieldGroup label="Custos / entrada (placa)" htmlFor="centro">
            <Input id="centro" name="centro" list="lista-centros" defaultValue={linha.centro ?? ""} className="uppercase" />
          </FieldGroup>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FieldGroup label="NF" htmlFor="nf" hint="Número ou SEM NOTA.">
            <Input id="nf" name="nf" defaultValue={linha.nf ?? ""} className="uppercase" />
          </FieldGroup>
          <div className="sm:col-span-2">
            <FieldGroup label="Fornecedor / local da compra" htmlFor="fornecedor" required>
              <Input id="fornecedor" name="fornecedor" list="lista-fornecedores" required defaultValue={linha.fornecedor ?? ""} className="uppercase" />
            </FieldGroup>
          </div>
        </div>
        <FieldGroup label="Serviços executados" htmlFor="servico">
          <Input id="servico" name="servico" defaultValue={linha.servico ?? ""} className="uppercase" />
        </FieldGroup>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <FieldGroup label="Valor da compra (R$)" htmlFor="valor_compra">
            <Input id="valor_compra" name="valor_compra" type="number" step="0.01" min="0" value={valor} onChange={(e) => setValor(e.target.value)} />
          </FieldGroup>
          <FieldGroup label="Condição de pagamento" htmlFor="cond_pgto">
            <Input id="cond_pgto" name="cond_pgto" list="lista-condicoes" value={cond} onChange={(e) => setCond(e.target.value.toUpperCase())} />
          </FieldGroup>
          <FieldGroup label="Valor da parcela" htmlFor="vp" hint="Calculado pela planilha.">
            <Input id="vp" readOnly value={valorParcela ? formatCurrency(valorParcela) : ""} className="bg-gray-100" />
          </FieldGroup>
          <FieldGroup label="Parcela" htmlFor="parcela" hint="Ex.: 2/6">
            <Input id="parcela" name="parcela" defaultValue={linha.parcela ?? ""} />
          </FieldGroup>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <FieldGroup label="Vencimento" htmlFor="vencimento">
            <Input id="vencimento" name="vencimento" type="date" defaultValue={linha.vencimento ?? ""} />
          </FieldGroup>
          <FieldGroup label="Despesa" htmlFor="despesa">
            <Select id="despesa" name="despesa" defaultValue={linha.despesa ?? "SAÍDA"}>
              <option value="SAÍDA">SAÍDA</option>
              <option value="ENTRADA">ENTRADA</option>
            </Select>
          </FieldGroup>
          <FieldGroup label="Pago / recebido" htmlFor="pago">
            <Select id="pago" name="pago" value={pago} onChange={(e) => setPago(e.target.value)}>
              <option value="NÃO">NÃO</option>
              <option value="SIM">SIM</option>
            </Select>
          </FieldGroup>
          <FieldGroup label="Banco" htmlFor="banco">
            <Input id="banco" name="banco" list="lista-bancos" defaultValue={linha.banco ?? ""} className="uppercase" />
          </FieldGroup>
        </div>
        {pago === "SIM" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <FieldGroup label="Data do pagamento" htmlFor="data_pagamento" required>
              <Input id="data_pagamento" name="data_pagamento" type="date" required defaultValue={linha.data_pagamento ?? hoje} />
            </FieldGroup>
          </div>
        ) : (
          <input type="hidden" name="data_pagamento" value="" />
        )}

        <Lista id="lista-centros" itens={listas.centros} />
        <Lista id="lista-fornecedores" itens={listas.fornecedores} />
        <Lista id="lista-condicoes" itens={listas.condicoes} />
        <Lista id="lista-bancos" itens={listas.bancos} />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => router.back()}>
            Voltar
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Salvando…" : "Salvar alterações"}
          </Button>
        </div>
      </form>
    </div>
  );
}
