import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CAMPOS_CALCULADOS, CAMPOS_NUMERO, CAMPO_LABEL, type Campo, type Valores } from "@/lib/planilha";
import { erroDoBanco, semToken, tokenDoPedido } from "@/lib/planilha-api";

export const runtime = "nodejs";

type Alteracao = { id: string; tipo: "editar" | "novo"; linha: number | null; chave: Valores; campos: Valores; status: string };

// Alterações feitas no sistema que ainda não estão na planilha original.
// O PC aplica todas numa cópia da planilha (pasta "alterado") e confirma em /api/planilha/alteracoes/confirmar.
// Campos vêm com o título da coluna na planilha. Datas em "AAAA-MM-DD"; valores como número.
export async function GET(request: Request) {
  const token = tokenDoPedido(request);
  if (!token) return semToken();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_alteracoes_planilha", { p_token: token });
  if (error) return erroDoBanco(error);

  const colunas = (data?.colunas ?? {}) as Partial<Record<Campo, string>>;
  // Coluna nova que a cópia "alterado" ganha no fim da tabela, se ainda não existir.
  const titulo = (c: Campo) => colunas[c] ?? (c === "data_pagamento" ? "DATA PAGAMENTO" : CAMPO_LABEL[c].toUpperCase());
  const traduzir = (v: Valores, semCalculados: boolean) => {
    const out: Record<string, string | number> = {};
    for (const [k, val] of Object.entries(v) as [Campo, string][]) {
      if (semCalculados && CAMPOS_CALCULADOS.includes(k)) continue;
      out[titulo(k)] = CAMPOS_NUMERO.includes(k) && val !== "" ? Number(val) : val;
    }
    return out;
  };

  const alteracoes = ((data?.alteracoes ?? []) as Alteracao[]).map((a) => ({
    id: a.id,
    tipo: a.tipo,
    linha: a.linha,
    status_atual: a.status,
    chave: traduzir(a.chave, false),
    campos: traduzir(a.campos, true),
  }));

  return NextResponse.json({
    tem_novas: Boolean(data?.tem_novas),
    coluna_data_pagamento: titulo("data_pagamento"),
    coluna_data_pagamento_existe: Boolean(colunas.data_pagamento),
    alteracoes,
  });
}
