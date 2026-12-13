"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirFinanceiro } from "@/lib/auth";
import type { FormaPagamento } from "@/lib/types";

type ActionResult = { error?: string; id?: string; aviso?: string };

const FORMAS: FormaPagamento[] = ["boleto", "cartao_credito", "pix", "transferencia", "dinheiro", "outros"];

function str(v: FormDataEntryValue | null): string | null {
  const s = (v ?? "").toString().trim();
  return s === "" ? null : s;
}

function num(v: FormDataEntryValue | null): number | null {
  const s = str(v);
  if (s === null) return null;
  const n = Number(s.replace(/\./g, "").replace(",", ".")) ;
  return Number.isFinite(n) ? n : null;
}

// Valor digitado em campo numérico (ponto decimal) ou com vírgula.
function valor(v: FormDataEntryValue | null): number | null {
  const s = str(v);
  if (s === null) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : null;
}

const exigirLogin = exigirFinanceiro;

// Encerra a sessão do administrador e volta ao sistema (que continua sem login).
export async function sairDespesas() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

async function resolveSupplierId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  nome: string | null,
): Promise<{ id: string | null; error?: string }> {
  if (!nome) return { id: null };
  const { data: existing } = await supabase.from("suppliers").select("id").ilike("nome", nome).limit(1).maybeSingle();
  if (existing) return { id: existing.id };
  const { data: created, error } = await supabase.from("suppliers").insert({ nome }).select("id").single();
  if (error) return { id: null, error: `Não foi possível cadastrar o fornecedor: ${error.message}` };
  return { id: created.id };
}

export async function createDespesa(formData: FormData): Promise<ActionResult> {
  const acesso = await exigirLogin();
  if (acesso) return { error: acesso };
  const supabase = await createClient();

  const descricao = str(formData.get("descricao"));
  const categoriaId = str(formData.get("categoria_id"));
  const centroId = str(formData.get("centro_custo_id"));
  const dataCompra = str(formData.get("data_compra"));
  const total = valor(formData.get("valor_total"));
  const forma = str(formData.get("forma_pagamento")) as FormaPagamento | null;

  if (!descricao) return { error: "Informe a descrição." };
  if (!categoriaId || !centroId) return { error: "Escolha a categoria e o centro de custo." };
  if (!dataCompra) return { error: "Informe a data." };
  if (total === null || total <= 0) return { error: "Informe o valor total, maior que zero." };
  if (!forma || !FORMAS.includes(forma)) return { error: "Escolha a forma de pagamento." };

  const cartaoId = forma === "cartao_credito" ? str(formData.get("cartao_id")) : null;
  if (forma === "cartao_credito" && !cartaoId) return { error: "Escolha o cartão de crédito." };

  const qtd = Math.max(1, Math.min(48, Math.floor(num(formData.get("qtd_parcelas")) ?? 1)));

  // Parcelas informadas na tela (boleto, PIX, transferência): vencimento, valor e linha digitável.
  const parcelas: { numero: number; valor: number; vencimento: string; linha: string | null }[] = [];
  if (forma !== "cartao_credito") {
    for (let i = 1; i <= qtd; i++) {
      const venc = str(formData.get(`parcela_venc_${i}`));
      const val = valor(formData.get(`parcela_valor_${i}`));
      if (!venc || val === null || val <= 0) return { error: `Preencha vencimento e valor da parcela ${i}.` };
      const linha = str(formData.get(`parcela_linha_${i}`));
      parcelas.push({ numero: i, valor: val, vencimento: venc, linha: linha ? linha.replace(/\s+/g, " ") : null });
    }
    const soma = Math.round(parcelas.reduce((acc, p) => acc + p.valor, 0) * 100);
    if (soma !== Math.round(total * 100)) {
      return { error: "A soma das parcelas precisa ser igual ao valor total." };
    }
  }

  const fornecedorSelecionado = str(formData.get("fornecedor_id"));
  const fornecedorNovo = str(formData.get("fornecedor_novo"));
  let fornecedorId = fornecedorSelecionado;
  if (!fornecedorId && fornecedorNovo) {
    const r = await resolveSupplierId(supabase, fornecedorNovo);
    if (r.error) return { error: r.error };
    fornecedorId = r.id;
  }

  const { data: despesa, error } = await supabase
    .from("despesas")
    .insert({
      data_compra: dataCompra,
      descricao,
      categoria_id: categoriaId,
      centro_custo_id: centroId,
      fornecedor_id: fornecedorId,
      tipo_documento: str(formData.get("tipo_documento")) ?? "nota_fiscal",
      numero_documento: str(formData.get("numero_documento")),
      valor_total: total,
      forma_pagamento: forma,
      cartao_id: cartaoId,
      qtd_parcelas: forma === "cartao_credito" ? qtd : parcelas.length,
      primeiro_vencimento: forma === "cartao_credito" ? null : parcelas[0].vencimento,
      natureza: str(formData.get("natureza")) === "fixa" ? "fixa" : "variavel",
      veiculo_id: str(formData.get("veiculo_id")),
      responsavel_compra: str(formData.get("responsavel_compra")),
      observacoes: str(formData.get("observacoes")),
    })
    .select("id")
    .single();
  if (error) return { error: `Não foi possível lançar a despesa: ${error.message}` };

  let aviso: string | undefined;
  if (forma !== "cartao_credito") {
    // O banco gera as parcelas em partes iguais; aqui ajusta aos valores e vencimentos digitados.
    const { error: ajusteError } = await supabase.rpc("ajustar_parcelas", {
      p_despesa: despesa.id,
      p_parcelas: parcelas.map((p) => ({ numero: p.numero, valor: p.valor, vencimento: p.vencimento })),
    });
    if (ajusteError) aviso = `Despesa lançada, mas as parcelas não foram ajustadas: ${ajusteError.message}`;

    for (const p of parcelas.filter((x) => x.linha)) {
      const { error: linhaError } = await supabase
        .from("parcelas")
        .update({ linha_digitavel: p.linha })
        .eq("despesa_id", despesa.id)
        .eq("numero", p.numero);
      if (linhaError) {
        aviso = `Despesa lançada, mas a linha digitável não foi gravada: ${linhaError.message}`;
        break;
      }
    }
  }

  revalidatePath("/despesas");
  revalidatePath("/despesas/contas");
  return { id: despesa.id, aviso };
}

export async function pagarConta(tipo: "parcela" | "fatura", id: string, data: string): Promise<ActionResult> {
  const acesso = await exigirLogin();
  if (acesso) return { error: acesso };
  if (!data) return { error: "Informe a data do pagamento." };

  const supabase = await createClient();
  const { error } =
    tipo === "fatura"
      ? await supabase.rpc("pagar_fatura", { p_fatura: id, p_data: data })
      : await supabase.rpc("pagar_parcela", { p_parcela: id, p_data: data });
  if (error) return { error: `Não foi possível registrar o pagamento: ${error.message}` };

  revalidatePath("/despesas");
  revalidatePath("/despesas/contas");
  return { id };
}

export async function createCartao(formData: FormData): Promise<ActionResult> {
  const acesso = await exigirLogin();
  if (acesso) return { error: acesso };

  const nome = str(formData.get("nome"));
  const instituicao = str(formData.get("instituicao"));
  const final = str(formData.get("final"));
  const fechamento = num(formData.get("dia_fechamento"));
  const vencimento = num(formData.get("dia_vencimento"));

  if (!nome || !instituicao) return { error: "Informe o nome e a instituição do cartão." };
  // Só os 4 últimos dígitos: o sistema nunca guarda número completo, validade ou código de segurança.
  if (final && !/^\d{4}$/.test(final)) return { error: "Informe apenas os 4 últimos dígitos do cartão." };
  if (!fechamento || fechamento < 1 || fechamento > 31 || !vencimento || vencimento < 1 || vencimento > 31) {
    return { error: "Informe os dias de fechamento e de vencimento da fatura (1 a 31)." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cartoes")
    .insert({
      nome,
      instituicao,
      final,
      titular: str(formData.get("titular")),
      dia_fechamento: fechamento,
      dia_vencimento: vencimento,
      uso_diretoria: formData.get("uso_diretoria") === "on",
    })
    .select("id")
    .single();
  if (error) return { error: `Não foi possível cadastrar o cartão: ${error.message}` };

  revalidatePath("/despesas/cartoes");
  return { id: data.id };
}
