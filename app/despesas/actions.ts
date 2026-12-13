"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiro } from "@/lib/auth";
import {
  CAMPOS,
  chaveDe,
  compactar,
  normalizar,
  parcelasDaCondicao,
  type Campo,
  type Condicao,
  type Valores,
} from "@/lib/planilha";
import { envioCompletoAtual } from "@/lib/planilha-dados";

type Resultado = { error?: string; ok?: boolean };

const CAMPOS_TEXTO_MAIUSCULO: Campo[] = ["tipo", "centro", "nf", "fornecedor", "servico", "cond_pgto", "parcela", "despesa", "banco"];

function lerCampos(formData: FormData, campos: readonly Campo[]): Valores {
  const out: Valores = {};
  for (const c of campos) {
    const bruto = formData.get(c);
    if (bruto === null) continue;
    let v = normalizar(c, bruto.toString());
    if (CAMPOS_TEXTO_MAIUSCULO.includes(c)) v = v.toUpperCase();
    out[c] = v;
  }
  return out;
}

function valorParcela(valores: Valores, condicoes: Condicao[] | null): string {
  const total = Number(valores.valor_compra);
  if (!valores.valor_compra || !Number.isFinite(total)) return "";
  const n = valores.cond_pgto ? parcelasDaCondicao(valores.cond_pgto, condicoes) : 1;
  return (Math.round((total / n) * 100) / 100).toFixed(2);
}

function revalidar() {
  revalidatePath("/despesas");
  revalidatePath("/despesas/alteracoes");
  revalidatePath("/");
}

// Diferença entre o que está na planilha e o que foi digitado ("" = limpar a célula).
// Valor que o formulário mostra quando a célula está vazia: não conta como alteração.
const PADRAO: Partial<Record<Campo, string>> = { pago: "NÃO", tipo: "D", despesa: "SAÍDA" };

function diferenca(original: Valores, novo: Valores): Valores {
  const out: Valores = {};
  for (const c of CAMPOS) {
    if (!(c in novo)) continue;
    const antes = original[c] ?? "";
    const depois = novo[c] ?? "";
    if (antes === depois) continue;
    if (!antes && depois === PADRAO[c]) continue;
    if (CAMPOS_TEXTO_MAIUSCULO.includes(c) && antes.toUpperCase() === depois.toUpperCase()) continue;
    out[c] = depois;
  }
  return out;
}

// Guarda a alteração de uma linha: da planilha (id "l-...") ou lançada no sistema (id "a-...").
async function gravarAlteracao(id: string, novo: Valores): Promise<Resultado> {
  const supabase = await createClient();
  const agora = new Date().toISOString();

  if (id.startsWith("a-")) {
    const altId = id.slice(2);
    const { data: alt } = await supabase.from("planilha_alteracoes").select("*").eq("id", altId).maybeSingle();
    if (!alt) return { error: "Lançamento não encontrado." };
    const campos = compactar({ ...(alt.campos as Valores), ...novo });
    const { error } = await supabase
      .from("planilha_alteracoes")
      .update({ campos, status: "pendente", mensagem: null, atualizado_em: agora })
      .eq("id", altId);
    return error ? { error: error.message } : { ok: true };
  }

  if (!id.startsWith("l-")) return { error: "Linha inválida." };
  const { data: linha } = await supabase
    .from("planilha_linhas")
    .select("id, linha, valores")
    .eq("id", id.slice(2))
    .maybeSingle<{ id: string; linha: number; valores: Valores }>();
  if (!linha) return { error: "Linha não encontrada. A planilha pode ter sido atualizada; abra a lista de novo." };

  const { data: atual } = await supabase.from("v_planilha").select("alteracao_id").eq("id", id).maybeSingle();
  const existente = atual?.alteracao_id
    ? (await supabase.from("planilha_alteracoes").select("*").eq("id", atual.alteracao_id).maybeSingle()).data
    : null;

  const campos = diferenca(linha.valores, { ...((existente?.campos as Valores) ?? {}), ...novo });
  // Valor da parcela é calculado pela planilha: só acompanha mudança de valor ou condição.
  if (!("valor_compra" in campos) && !("cond_pgto" in campos)) delete campos.valor_parcela;
  if (existente) {
    const vazio = Object.keys(campos).length === 0;
    const { error } = await supabase
      .from("planilha_alteracoes")
      .update(
        vazio
          ? { status: "cancelada", atualizado_em: agora }
          : { campos, status: "pendente", mensagem: null, atualizado_em: agora },
      )
      .eq("id", existente.id);
    return error ? { error: error.message } : { ok: true };
  }
  if (Object.keys(campos).length === 0) return { ok: true };
  const { error } = await supabase
    .from("planilha_alteracoes")
    .insert({ tipo: "editar", linha: linha.linha, chave: chaveDe(linha.valores), campos });
  return error ? { error: error.message } : { ok: true };
}

const CAMPOS_EDITAVEIS: Campo[] = CAMPOS.filter((c) => c !== "valor_parcela");

export async function salvarLinha(id: string, formData: FormData): Promise<Resultado> {
  const erroAcesso = await exigirFinanceiro();
  if (erroAcesso) return { error: erroAcesso };
  const novo = lerCampos(formData, CAMPOS_EDITAVEIS);
  if (!novo.fornecedor) return { error: "Informe o fornecedor." };
  if (novo.pago === "SIM" && !novo.data_pagamento) return { error: "Informe a data do pagamento." };
  const envio = await envioCompletoAtual();
  novo.valor_parcela = valorParcela(novo, envio?.condicoes ?? null);
  const r = await gravarAlteracao(id, novo);
  if (!r.error) revalidar();
  return r;
}

export async function pagarLinha(id: string, data: string, banco: string): Promise<Resultado> {
  const erroAcesso = await exigirFinanceiro();
  if (erroAcesso) return { error: erroAcesso };
  const dataPg = normalizar("data_pagamento", data);
  if (!dataPg) return { error: "Informe a data do pagamento." };
  const r = await gravarAlteracao(id, { pago: "SIM", data_pagamento: dataPg, banco: normalizar("banco", banco).toUpperCase() });
  if (!r.error) revalidar();
  return r;
}

export async function desfazerPagamento(id: string): Promise<Resultado> {
  const erroAcesso = await exigirFinanceiro();
  if (erroAcesso) return { error: erroAcesso };
  const r = await gravarAlteracao(id, { pago: "NÃO", data_pagamento: "", banco: "" });
  if (!r.error) revalidar();
  return r;
}

// Lançamento novo: uma linha por parcela, como na planilha (mesma NF e valor da compra em todas).
export async function lancarNovo(formData: FormData): Promise<Resultado> {
  const erroAcesso = await exigirFinanceiro();
  if (erroAcesso) return { error: erroAcesso };
  const base = lerCampos(formData, ["tipo", "centro", "data", "nf", "fornecedor", "servico", "valor_compra", "cond_pgto", "despesa", "pago", "banco", "data_pagamento"]);
  if (!base.data) return { error: "Informe a data." };
  if (!base.fornecedor) return { error: "Informe o fornecedor." };
  if (!base.servico) return { error: "Descreva o serviço ou a compra." };
  if (!base.valor_compra || Number(base.valor_compra) <= 0) return { error: "Informe o valor da compra." };
  if (base.pago === "SIM" && !base.data_pagamento) return { error: "Informe a data do pagamento." };
  if (base.pago !== "SIM") {
    base.banco = "";
    base.data_pagamento = "";
  }
  base.tipo = base.tipo === "E" ? "E" : "D";
  base.despesa = base.tipo === "E" ? "ENTRADA" : "SAÍDA";

  const qtd = Math.max(1, Math.min(60, Number(formData.get("qtd_parcelas")) || 1));
  const linhas: Valores[] = [];
  let soma = 0;
  for (let i = 1; i <= qtd; i++) {
    const venc = normalizar("vencimento", formData.get(`parcela_venc_${i}`)?.toString() ?? "");
    const val = normalizar("valor_parcela", formData.get(`parcela_valor_${i}`)?.toString() ?? "");
    if (!venc || !val) return { error: `Preencha vencimento e valor da parcela ${i}.` };
    soma += Number(val);
    linhas.push(compactar({ ...base, vencimento: venc, valor_parcela: val, parcela: qtd > 1 ? `${i}/${qtd}` : "" }));
  }
  if (Math.round(soma * 100) !== Math.round(Number(base.valor_compra) * 100)) {
    return { error: "A soma das parcelas precisa ser igual ao valor da compra." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("planilha_alteracoes").insert(linhas.map((campos) => ({ tipo: "novo" as const, campos })));
  if (error) return { error: error.message };
  revalidar();
  return { ok: true };
}

export async function cancelarAlteracao(alteracaoId: string): Promise<Resultado> {
  const erroAcesso = await exigirFinanceiro();
  if (erroAcesso) return { error: erroAcesso };
  const supabase = await createClient();
  const { error } = await supabase
    .from("planilha_alteracoes")
    .update({ status: "cancelada", atualizado_em: new Date().toISOString() })
    .eq("id", alteracaoId);
  if (error) return { error: error.message };
  revalidar();
  return { ok: true };
}
