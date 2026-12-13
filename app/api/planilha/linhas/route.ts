import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { campoDoTitulo, compactar, normalizar, normalizarTexto, type Campo, type Condicao, type Valores } from "@/lib/planilha";
import { erroDoBanco, semToken, tokenDoPedido } from "@/lib/planilha-api";

export const runtime = "nodejs";
export const maxDuration = 60;

// Envio completo da aba DESPESAS (Tabela1), feito pelo agendamento do PC.
// {
//   "arquivo": "Pagamentos e Recebimentos - lançamentos.xlsx",
//   "colunas": ["TIPO", "CUSTOS/ENTRADA", "DATA", ...],          // títulos do cabeçalho, na ordem
//   "condicoes": [{ "nome": "BOLETO 6X", "parcelas": 6 }, ...],   // aba DADOS VARIAVEIS (B:C)
//   "linhas": [{ "linha": 8, "valores": ["D", "TSR9H16", "2026-04-08", ...] }, ...]
// }
// Datas: "AAAA-MM-DD", "DD/MM/AAAA" ou número de série do Excel. Valores: número ou "2.160,00".
export async function POST(request: Request) {
  const token = tokenDoPedido(request);
  if (!token) return semToken();

  let corpo: { arquivo?: unknown; colunas?: unknown; condicoes?: unknown; linhas?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ error: "O corpo precisa ser JSON." }, { status: 400 });
  }
  if (!Array.isArray(corpo.colunas) || !Array.isArray(corpo.linhas)) {
    return NextResponse.json({ error: "Envie \"colunas\" e \"linhas\"." }, { status: 400 });
  }

  const titulos = corpo.colunas.map((c) => normalizarTexto(c));
  const mapa: (Campo | null)[] = titulos.map((t) => campoDoTitulo(t));
  const colunas: Partial<Record<Campo, string>> = {};
  mapa.forEach((c, i) => {
    if (c && !colunas[c]) colunas[c] = titulos[i];
    else mapa[i] = null; // título repetido: vai para extras
  });
  if (!colunas.vencimento || !colunas.fornecedor) {
    return NextResponse.json(
      { error: "Não encontrei as colunas de vencimento e fornecedor no cabeçalho.", colunas_recebidas: titulos },
      { status: 400 },
    );
  }

  const condicoes: Condicao[] = Array.isArray(corpo.condicoes)
    ? corpo.condicoes
        .map((c) => {
          const r = (c ?? {}) as Record<string, unknown>;
          return { nome: normalizarTexto(r.nome), parcelas: Number(r.parcelas) || 0 };
        })
        .filter((c) => c.nome)
    : [];

  const linhas: { linha: number; valores: Valores; extras: Record<string, string> | null }[] = [];
  for (const bruto of corpo.linhas) {
    const r = (bruto ?? {}) as { linha?: unknown; valores?: unknown };
    const linha = Number(r.linha);
    if (!Number.isInteger(linha) || !Array.isArray(r.valores)) continue;
    const valores: Valores = {};
    const extras: Record<string, string> = {};
    r.valores.forEach((v, i) => {
      const campo = mapa[i];
      if (campo) valores[campo] = normalizar(campo, v);
      else if (titulos[i]) {
        const t = normalizarTexto(v);
        if (t) extras[titulos[i]] = t;
      }
    });
    const compacto = compactar(valores);
    // Linhas em branco da tabela (sem fornecedor, valor e vencimento) ficam de fora.
    if (!compacto.fornecedor && !compacto.valor_compra && !compacto.valor_parcela && !compacto.vencimento) continue;
    linhas.push({ linha, valores: compacto, extras: Object.keys(extras).length ? extras : null });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("receber_planilha_completa", {
    p_token: token,
    p_arquivo: normalizarTexto(corpo.arquivo) || null,
    p_colunas: colunas,
    p_condicoes: condicoes,
    p_linhas: linhas,
  });
  if (error) return erroDoBanco(error);

  return NextResponse.json({
    ok: true,
    linhas_recebidas: data?.linhas ?? linhas.length,
    alteracoes_incorporadas: data?.incorporadas ?? 0,
    colunas_reconhecidas: colunas,
    colunas_extras: titulos.filter((t, i) => t && !mapa[i]),
  });
}
