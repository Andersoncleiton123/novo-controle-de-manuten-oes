import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizarTexto } from "@/lib/planilha";
import { erroDoBanco, semToken, tokenDoPedido } from "@/lib/planilha-api";

export const runtime = "nodejs";

// Resultado da gravação da cópia "alterado" no PC.
// { "arquivo": "alterado\\Pagamentos ... (alterado 2026-12-15 1430).xlsx",
//   "resultados": [{ "id": "...", "status": "gravado" | "conflito", "linha": 2486, "mensagem": "..." }] }
export async function POST(request: Request) {
  const token = tokenDoPedido(request);
  if (!token) return semToken();

  let corpo: { arquivo?: unknown; resultados?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ error: "O corpo precisa ser JSON." }, { status: 400 });
  }
  if (!Array.isArray(corpo.resultados)) {
    return NextResponse.json({ error: "Envie \"resultados\"." }, { status: 400 });
  }
  const resultados = corpo.resultados
    .map((r) => {
      const x = (r ?? {}) as Record<string, unknown>;
      const linha = Number(x.linha);
      return {
        id: normalizarTexto(x.id),
        status: x.status === "gravado" ? "gravado" : "conflito",
        linha: Number.isInteger(linha) && linha > 0 ? linha : null,
        mensagem: normalizarTexto(x.mensagem) || null,
      };
    })
    .filter((r) => /^[0-9a-f-]{36}$/i.test(r.id));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirmar_alteracoes_planilha", {
    p_token: token,
    p_arquivo: normalizarTexto(corpo.arquivo) || null,
    p_resultados: resultados,
  });
  if (error) return erroDoBanco(error);
  return NextResponse.json({ ok: true, atualizadas: data?.atualizadas ?? 0 });
}
