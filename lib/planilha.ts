// Planilha "Pagamentos e Recebimentos - lançamentos", aba DESPESAS, Tabela1.
// O sistema trabalha com chaves canônicas; os títulos reais das colunas vêm do PC em cada envio.

export const CAMPOS = [
  "tipo",
  "centro",
  "data",
  "nf",
  "fornecedor",
  "servico",
  "valor_compra",
  "cond_pgto",
  "valor_parcela",
  "vencimento",
  "parcela",
  "despesa",
  "pago",
  "banco",
  "data_pagamento",
] as const;
export type Campo = (typeof CAMPOS)[number];
export type Valores = Partial<Record<Campo, string>>;

export const CAMPO_LABEL: Record<Campo, string> = {
  tipo: "Tipo (D/E)",
  centro: "Custos / entrada (placa)",
  data: "Data",
  nf: "NF",
  fornecedor: "Fornecedor / local da compra",
  servico: "Serviços executados",
  valor_compra: "Valor da compra",
  cond_pgto: "Condição de pagamento",
  valor_parcela: "Valor da parcela",
  vencimento: "Vencimento",
  parcela: "Parcela",
  despesa: "Despesa (saída/entrada)",
  pago: "Pago / recebido",
  banco: "Banco",
  data_pagamento: "Data do pagamento",
};

export const CAMPOS_DATA: Campo[] = ["data", "vencimento", "data_pagamento"];
export const CAMPOS_NUMERO: Campo[] = ["valor_compra", "valor_parcela"];
// Identificam a linha original quando ela é alterada pelo sistema.
export const CAMPOS_CHAVE: Campo[] = [
  "tipo",
  "centro",
  "data",
  "nf",
  "fornecedor",
  "servico",
  "valor_compra",
  "cond_pgto",
  "vencimento",
  "parcela",
];
// Calculados pela própria planilha: o PC não grava.
export const CAMPOS_CALCULADOS: Campo[] = ["valor_parcela"];

function semAcento(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}

// Título da coluna na planilha -> chave canônica.
export function campoDoTitulo(titulo: string): Campo | null {
  const t = semAcento(titulo);
  if (!t) return null;
  if (t === "TIPO") return "tipo";
  if (t.includes("DATA") && (t.includes("PAGAMENTO") || t.includes("PAGTO") || t.includes("PGTO"))) return "data_pagamento";
  if (t.includes("VENC")) return "vencimento";
  if (t.includes("COND")) return "cond_pgto";
  if (t.includes("VALOR") && t.includes("PARC")) return "valor_parcela";
  if (t.includes("PARC")) return "parcela";
  if (t.includes("COMPRA") && (t.includes("VL") || t.includes("VALOR"))) return "valor_compra";
  if (t.includes("PAGO") || t.includes("RECEBIDO")) return "pago";
  if (t.includes("BANCO")) return "banco";
  if (t.includes("CUSTO")) return "centro";
  if (t.includes("FORNEC") || t.includes("LOCAL")) return "fornecedor";
  if (t.includes("SERVI") || t.includes("DESCRI")) return "servico";
  if (/(^|[^A-Z])NF([^A-Z]|$)/.test(t) || t.includes("NOTA")) return "nf";
  if (t === "DESPESA" || t.startsWith("DESPESA")) return "despesa";
  if (t === "DATA" || t.startsWith("DATA ")) return "data";
  return null;
}

export function normalizarData(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number" && v > 20000 && v < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
  }
  const t = String(v).trim();
  let iso: string | null = null;
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) iso = `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!iso && m) iso = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (!iso && /^\d{5}(\.\d+)?$/.test(t)) return normalizarData(Number(t));
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? "" : iso;
}

export function normalizarNumero(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  let n: number;
  if (typeof v === "number") n = v;
  else {
    let t = String(v).replace(/[R$\s]/g, "");
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    n = Number(t);
    if (!t) return "";
  }
  return Number.isFinite(n) ? (Math.round(n * 100) / 100).toFixed(2) : "";
}

export function normalizarTexto(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

export function normalizar(campo: Campo, v: unknown): string {
  if (CAMPOS_DATA.includes(campo)) return normalizarData(v);
  if (CAMPOS_NUMERO.includes(campo)) return normalizarNumero(v);
  const t = normalizarTexto(v);
  return campo === "pago" ? (semAcento(t) === "SIM" ? "SIM" : t ? "NÃO" : "") : t;
}

// Remove campos vazios (a planilha também não guarda nada neles).
export function compactar(v: Valores): Valores {
  const out: Valores = {};
  for (const c of CAMPOS) if (v[c]) out[c] = v[c];
  return out;
}

export function chaveDe(v: Valores): Valores {
  const out: Valores = {};
  for (const c of CAMPOS_CHAVE) if (v[c]) out[c] = v[c];
  return out;
}

export type Condicao = { nome: string; parcelas: number };

// Quantidade de parcelas de uma condição (lista DADOS VARIAVEIS; senão, o "6X" do nome).
export function parcelasDaCondicao(cond: string, condicoes: Condicao[] | null | undefined): number {
  const c = (condicoes ?? []).find((x) => semAcento(x.nome) === semAcento(cond));
  if (c && c.parcelas > 0) return c.parcelas;
  const m = semAcento(cond).match(/(\d+)\s*X/);
  return m ? Number(m[1]) : 1;
}
