import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { ItemPlanilha } from "@/lib/types";

export const runtime = "nodejs";

// Recebe os vencimentos lidos da planilha pela tarefa diária do computador do escritório.
// Autenticação: cabeçalho "Authorization: Bearer <token>". O token é conferido no banco (só o hash fica guardado).
//
// Corpo (JSON):
// {
//   "arquivo": "Controle de compras.xlsx",
//   "data_referencia": "2026-12-14",
//   "itens": [
//     { "vencimento": "14/12/2026", "fornecedor": "...", "descricao": "...", "placa": "TSR9H16",
//       "nf": "101080", "forma_pagamento": "BOLETO 6X", "parcela": "2/6", "valor": "2.160,00" }
//   ]
// }

function data(v: unknown): string | null {
  // Número de série de data do Excel (dias desde 30/12/1899).
  if (typeof v === "number" && v > 20000 && v < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
  }
  if (typeof v !== "string") return null;
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const ano = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${ano}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

function valida(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  if (typeof v !== "string") return null;
  let t = v.replace(/[R$\s]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return t && Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t ? t : null;
}

export async function POST(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return NextResponse.json({ error: "Falta o cabeçalho Authorization: Bearer <token>." }, { status: 401 });

  let corpo: { arquivo?: unknown; data_referencia?: unknown; itens?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ error: "O corpo precisa ser JSON." }, { status: 400 });
  }
  if (!Array.isArray(corpo.itens)) {
    return NextResponse.json({ error: "Envie a lista em \"itens\" (pode ser vazia)." }, { status: 400 });
  }
  if (corpo.itens.length > 2000) {
    return NextResponse.json({ error: "No máximo 2000 itens por envio." }, { status: 400 });
  }

  const itens: ItemPlanilha[] = [];
  const recusados: number[] = [];
  corpo.itens.forEach((bruto, i) => {
    const r = (bruto ?? {}) as Record<string, unknown>;
    const vencimento = valida(data(r.vencimento));
    if (!vencimento) {
      recusados.push(i + 1);
      return;
    }
    itens.push({
      vencimento,
      fornecedor: texto(r.fornecedor),
      descricao: texto(r.descricao),
      placa: texto(r.placa)?.toUpperCase().replace(/[\s-]/g, "") ?? null,
      nf: texto(r.nf),
      forma_pagamento: texto(r.forma_pagamento),
      parcela: texto(r.parcela),
      valor: numero(r.valor),
      observacao: texto(r.observacao),
    });
  });

  const supabase = await createClient();
  const { data: resultado, error } = await supabase.rpc("receber_vencimentos_planilha", {
    p_token: token,
    p_arquivo: texto(corpo.arquivo),
    p_data_referencia: valida(data(corpo.data_referencia)),
    p_itens: itens,
  });

  if (error) {
    if (error.code === "28000") return NextResponse.json({ error: "Token inválido." }, { status: 401 });
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    recebidos: resultado?.itens ?? itens.length,
    recusados_sem_vencimento: recusados,
  });
}
