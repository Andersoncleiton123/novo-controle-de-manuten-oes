import { createClient } from "@/lib/supabase/server";
import type { PlanilhaEnvio, PlanilhaLinhaView } from "@/lib/types";

// Data de hoje em Natal (o servidor roda em UTC).
export function hojeNatal(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
}

export function somaDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export async function envioCompletoAtual(): Promise<PlanilhaEnvio | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("planilha_envios")
    .select("*")
    .eq("tipo", "completo")
    .order("recebido_em", { ascending: false })
    .limit(1)
    .maybeSingle<PlanilhaEnvio>();
  return data ?? null;
}

// Todas as linhas da planilha (com as alterações do sistema), em blocos de 1.000 (limite do banco).
export async function carregarLinhas(): Promise<PlanilhaLinhaView[]> {
  const supabase = await createClient();
  const linhas: PlanilhaLinhaView[] = [];
  for (let de = 0; de < 50000; de += 1000) {
    const { data, error } = await supabase
      .from("v_planilha")
      .select("*")
      .order("id")
      .range(de, de + 999)
      .returns<PlanilhaLinhaView[]>();
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return linhas;
}

// Saída = despesa (tipo D / SAÍDA); entrada = recebimento (tipo E / ENTRADA).
export function ehEntrada(l: Pick<PlanilhaLinhaView, "tipo" | "despesa">): boolean {
  const t = (l.tipo ?? "").toUpperCase();
  const d = (l.despesa ?? "").toUpperCase();
  return t === "E" || d.startsWith("ENTRADA");
}

export type Situacao = "pago" | "vencido" | "hoje" | "aberto";

export function situacaoDe(l: Pick<PlanilhaLinhaView, "pago" | "vencimento">, hoje: string): Situacao {
  if (l.pago) return "pago";
  if (!l.vencimento) return "aberto";
  if (l.vencimento < hoje) return "vencido";
  if (l.vencimento === hoje) return "hoje";
  return "aberto";
}
