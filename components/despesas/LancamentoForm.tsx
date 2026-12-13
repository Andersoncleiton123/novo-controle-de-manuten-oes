"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { FieldGroup, Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { ImportarPdf } from "@/components/despesas/ImportarPdf";
import { formatCurrency } from "@/lib/format";
import { parcelasDaCondicao, type Condicao } from "@/lib/planilha";
import type { DocumentoLido } from "@/lib/leitura-pdf";

type Resultado = { error?: string; ok?: boolean };

export type LancamentoPadroes = {
  tipo?: string;
  data?: string;
  centro?: string;
  nf?: string;
  fornecedor?: string;
  cond?: string;
};

type Props = {
  condicoes: Condicao[];
  listas: { centros: string[]; fornecedores: string[]; condicoes: string[]; bancos: string[] };
  hoje: string;
  padroes: LancamentoPadroes;
  action: (formData: FormData) => Promise<Resultado>;
};

function somaMeses(iso: string, meses: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

function somaDias(iso: string, dias: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Parcelas iguais; a última leva a diferença de centavos.
function dividir(total: number, n: number) {
  const base = Math.floor((total / n) * 100) / 100;
  const resto = Math.round((total - base * n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? base + resto : base).toFixed(2));
}

function Lista({ id, itens }: { id: string; itens: string[] }) {
  return (
    <datalist id={id}>
      {itens.map((i) => (
        <option key={i} value={i} />
      ))}
    </datalist>
  );
}

export function LancamentoForm({ condicoes, listas, hoje, padroes, action }: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const outro = useRef(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [tipo, setTipo] = useState(padroes.tipo === "E" ? "E" : "D");
  const [data, setData] = useState(padroes.data ?? hoje);
  const [nf, setNf] = useState(padroes.nf ?? "");
  const [fornecedor, setFornecedor] = useState(padroes.fornecedor ?? "");
  const [valor, setValor] = useState("");
  const [cond, setCond] = useState(padroes.cond ?? "");
  const [primeiro, setPrimeiro] = useState(somaDias(padroes.data ?? hoje, 30));
  const [importadas, setImportadas] = useState<{ vencimento: string; valor: string }[] | null>(null);
  const [pago, setPago] = useState("NÃO");

  const n = cond ? parcelasDaCondicao(cond, condicoes) : 1;
  const total = Number(valor);
  const linhas = useMemo(() => {
    if (!(total > 0)) return [];
    if (importadas && importadas.length === n) return importadas;
    const valores = dividir(total, n);
    return valores.map((v, i) => ({ vencimento: somaMeses(primeiro, i), valor: v }));
  }, [total, n, primeiro, importadas]);

  function aplicarPdf(doc: DocumentoLido) {
    if (doc.numeroNf) setNf(doc.numeroNf);
    if (doc.fornecedor) setFornecedor(doc.fornecedor);
    if (doc.dataEmissao) setData(doc.dataEmissao);
    const soma = doc.parcelas.reduce((a, p) => a + p.valor, 0);
    const valorTotal = doc.valorTotal ?? (soma || null);
    if (valorTotal) setValor(valorTotal.toFixed(2));
    if (doc.parcelas.length) {
      const qtd = doc.parcelas.length;
      const opcao = listas.condicoes.find((c) => /BOLETO/i.test(c) && parcelasDaCondicao(c, condicoes) === qtd);
      if (opcao) setCond(opcao);
      if (doc.parcelas[0].vencimento) setPrimeiro(doc.parcelas[0].vencimento);
      const batem = valorTotal !== null && Math.abs(soma - valorTotal) < 0.005;
      setImportadas(
        batem && doc.parcelas.every((p) => p.vencimento)
          ? doc.parcelas.map((p) => ({ vencimento: p.vencimento!, valor: p.valor.toFixed(2) }))
          : null,
      );
      setAviso(
        opcao
          ? null
          : `O PDF tem ${qtd} boleto(s). Escolha a condição de pagamento correspondente para gerar as parcelas.`,
      );
    }
  }

  return (
    <div className="space-y-5">
      <ImportarPdf onLido={aplicarPdf} />
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          const fd = new FormData(e.currentTarget);
          const lancarOutro = outro.current;
          startTransition(async () => {
            const r = await action(fd);
            if (r.error) {
              setErro(r.error);
              return;
            }
            if (lancarOutro) {
              const q = new URLSearchParams({ ok: "1" });
              for (const [k, v] of [["tipo", tipo], ["data", data], ["centro", String(fd.get("centro") ?? "")], ["nf", nf], ["fornecedor", fornecedor], ["cond", cond]]) {
                if (v) q.set(k, v);
              }
              window.location.href = `/despesas/nova?${q.toString()}`;
              return;
            }
            router.push("/despesas?ok=1");
            router.refresh();
          });
        }}
        className="space-y-4"
      >
        {erro ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div> : null}
        {aviso ? <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{aviso}</div> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <FieldGroup label="Tipo" htmlFor="tipo">
            <Select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="D">D (despesa)</option>
              <option value="E">E (entrada)</option>
            </Select>
          </FieldGroup>
          <FieldGroup label="Data" htmlFor="data" required>
            <Input id="data" name="data" type="date" required value={data} onChange={(e) => setData(e.target.value)} />
          </FieldGroup>
          <FieldGroup label="Custos / entrada" htmlFor="centro" hint="Placa, ADMINISTRATIVO, DIRETORIA…">
            <Input id="centro" name="centro" list="lista-centros" defaultValue={padroes.centro ?? ""} autoComplete="off" />
          </FieldGroup>
          <FieldGroup label="NF" htmlFor="nf" hint="Número ou SEM NOTA.">
            <Input id="nf" name="nf" value={nf} onChange={(e) => setNf(e.target.value.toUpperCase())} />
          </FieldGroup>
        </div>

        <FieldGroup label="Fornecedor / local da compra" htmlFor="fornecedor" required>
          <Input
            id="fornecedor"
            name="fornecedor"
            list="lista-fornecedores"
            autoComplete="off"
            required
            value={fornecedor}
            onChange={(e) => setFornecedor(e.target.value.toUpperCase())}
          />
        </FieldGroup>
        <FieldGroup label="Serviços executados / descrição da compra" htmlFor="servico" required>
          <Input id="servico" name="servico" required />
        </FieldGroup>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FieldGroup label="Valor da compra (R$)" htmlFor="valor_compra" required>
            <Input
              id="valor_compra"
              name="valor_compra"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={valor}
              onChange={(e) => {
                setValor(e.target.value);
                setImportadas(null);
              }}
            />
          </FieldGroup>
          <FieldGroup label="Condição de pagamento" htmlFor="cond_pgto" required hint={n > 1 ? `${n} parcelas` : "À vista"}>
            <Select
              id="cond_pgto"
              name="cond_pgto"
              required
              value={cond}
              onChange={(e) => {
                setCond(e.target.value);
                setImportadas(null);
                setAviso(null);
              }}
            >
              <option value="" disabled>
                Selecione…
              </option>
              {listas.condicoes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </FieldGroup>
          <FieldGroup label={n > 1 ? "1º vencimento" : "Vencimento"} htmlFor="primeiro">
            <Input
              id="primeiro"
              type="date"
              value={primeiro}
              onChange={(e) => {
                setPrimeiro(e.target.value);
                setImportadas(null);
              }}
            />
          </FieldGroup>
        </div>

        {linhas.length ? (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-gray-500">
              Uma linha por parcela na planilha, como já é feito hoje. Ajuste vencimento ou valor se precisar.
            </p>
            <input type="hidden" name="qtd_parcelas" value={linhas.length} />
            <div key={`${total}-${n}-${primeiro}-${importadas ? "pdf" : "auto"}`} className="space-y-2">
              {linhas.map((l, i) => (
                <div key={i} className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-2 text-xs font-medium text-gray-600">
                    {linhas.length > 1 ? `${i + 1}/${linhas.length}` : "Única"}
                  </span>
                  <div className="col-span-6 sm:col-span-4">
                    <Input name={`parcela_venc_${i + 1}`} type="date" required defaultValue={l.vencimento} aria-label="Vencimento" />
                  </div>
                  <div className="col-span-4 sm:col-span-3">
                    <Input name={`parcela_valor_${i + 1}`} type="number" step="0.01" min="0.01" required defaultValue={l.valor} aria-label="Valor da parcela" />
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">Total: {formatCurrency(total)}</p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FieldGroup label={tipo === "E" ? "Recebido?" : "Pago?"} htmlFor="pago">
            <Select id="pago" name="pago" value={pago} onChange={(e) => setPago(e.target.value)}>
              <option value="NÃO">NÃO</option>
              <option value="SIM">SIM (todas as parcelas)</option>
            </Select>
          </FieldGroup>
          {pago === "SIM" ? (
            <>
              <FieldGroup label="Banco" htmlFor="banco">
                <Input id="banco" name="banco" list="lista-bancos" autoComplete="off" />
              </FieldGroup>
              <FieldGroup label="Data do pagamento" htmlFor="data_pagamento" required>
                <Input id="data_pagamento" name="data_pagamento" type="date" required defaultValue={hoje} />
              </FieldGroup>
            </>
          ) : null}
        </div>

        <Lista id="lista-centros" itens={listas.centros} />
        <Lista id="lista-fornecedores" itens={listas.fornecedores} />
        <Lista id="lista-bancos" itens={listas.bancos} />

        <div className="flex flex-col-reverse justify-end gap-2 pt-1 sm:flex-row">
          <Button type="submit" variant="secondary" disabled={pending} onClick={() => (outro.current = true)}>
            Salvar e lançar outro item da mesma nota
          </Button>
          <Button type="submit" disabled={pending} onClick={() => (outro.current = false)}>
            {pending ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </form>
    </div>
  );
}
