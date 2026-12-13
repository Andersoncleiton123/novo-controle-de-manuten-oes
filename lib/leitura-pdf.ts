// Leitura de nota fiscal (DANFE / NFS-e) e boleto a partir do texto de um PDF.
// Tudo é sugestão: o lançamento só é gravado depois que o usuário confere e salva.

export type ParcelaLida = { linha: string; valor: number; vencimento: string | null };

export type DocumentoLido = {
  parcelas: ParcelaLida[];
  numeroNf: string | null;
  cnpj: string | null;
  fornecedor: string | null;
  dataEmissao: string | null;
  valorTotal: number | null;
};

const DIA = 24 * 60 * 60 * 1000;
const BASE_FATOR = Date.UTC(1997, 9, 7); // 07/10/1997, base do fator de vencimento

// Fator de vencimento: reiniciou em 22/02/2025 (fator 1000), ciclo de 9000 dias.
// Usa a data do ciclo mais próxima de hoje.
export function vencimentoDoFator(fator: number, hoje: string): string | null {
  if (!fator) return null;
  const ref = Date.parse(`${hoje}T00:00:00Z`);
  let melhor = BASE_FATOR + fator * DIA;
  for (let ciclo = 1; ciclo <= 3; ciclo++) {
    const candidato = BASE_FATOR + (fator + 9000 * ciclo) * DIA;
    if (Math.abs(candidato - ref) < Math.abs(melhor - ref)) melhor = candidato;
  }
  return new Date(melhor).toISOString().slice(0, 10);
}

// Dígito verificador módulo 10 de cada campo da linha digitável.
function modulo10(campo: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = campo.length - 1; i >= 0; i--) {
    const n = Number(campo[i]) * peso;
    soma += n > 9 ? n - 9 : n;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

// Linha digitável de boleto bancário (47 dígitos): vencimento e valor ficam no último campo.
export function lerLinhaDigitavel(digitos: string, hoje: string): ParcelaLida | null {
  if (!/^\d{47}$/.test(digitos)) return null;
  const camposOk =
    modulo10(digitos.slice(0, 9)) === Number(digitos[9]) &&
    modulo10(digitos.slice(10, 20)) === Number(digitos[20]) &&
    modulo10(digitos.slice(21, 31)) === Number(digitos[31]);
  if (!camposOk) return null;
  const fator = Number(digitos.slice(33, 37));
  const valor = Number(digitos.slice(37, 47)) / 100;
  const formatada = `${digitos.slice(0, 5)}.${digitos.slice(5, 10)} ${digitos.slice(10, 15)}.${digitos.slice(15, 21)} ${digitos.slice(21, 26)}.${digitos.slice(26, 32)} ${digitos.slice(32, 33)} ${digitos.slice(33)}`;
  return { linha: formatada, valor, vencimento: vencimentoDoFator(fator, hoje) };
}

function paraNumero(texto: string): number {
  return Number(texto.replace(/\./g, "").replace(",", "."));
}

function paraISO(ddmmaaaa: string): string {
  const [d, m, a] = ddmmaaaa.split("/");
  return `${a}-${m}-${d}`;
}

// Procura o primeiro valor em reais que aparece logo depois de um dos rótulos.
function valorAposRotulo(texto: string, rotulos: RegExp[]): number | null {
  for (const r of rotulos) {
    const m = texto.match(new RegExp(r.source + String.raw`[^\d]{0,40}?(\d{1,3}(?:\.\d{3})*,\d{2})`, "i"));
    if (m) return paraNumero(m[1]);
  }
  return null;
}

export function lerDocumento(textoBruto: string, hoje: string): DocumentoLido {
  const texto = textoBruto.replace(/ /g, " ");

  // Boletos: linhas digitáveis com ou sem pontos e espaços.
  const parcelas: ParcelaLida[] = [];
  const vistos = new Set<string>();
  const padrao = /\d{5}[.\s]?\d{5}\s*\d{5}[.\s]?\d{6}\s*\d{5}[.\s]?\d{6}\s*\d\s*\d{14}/g;
  for (const m of texto.matchAll(padrao)) {
    const digitos = m[0].replace(/\D/g, "");
    if (vistos.has(digitos)) continue;
    const p = lerLinhaDigitavel(digitos, hoje);
    if (p) {
      vistos.add(digitos);
      parcelas.push(p);
    }
  }
  parcelas.sort((a, b) => (a.vencimento ?? "").localeCompare(b.vencimento ?? ""));

  const nf =
    texto.match(/N[º°o]\.?\s*:?\s*(\d{3}\.\d{3}\.\d{3})/i)?.[1] ??
    texto.match(/(?:NF-?e|NFS-?e|Nota Fiscal)[^\d]{0,30}?N[º°úu]m?(?:ero)?\.?\s*:?\s*(\d{1,12})/i)?.[1] ??
    null;
  const numeroNf = nf ? String(Number(nf.replace(/\D/g, ""))) : null;

  const cnpj = texto.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/)?.[0] ?? null;

  const fornecedor =
    texto.match(/RECEBEMOS DE\s+(.+?)\s+OS PRODUTOS/i)?.[1]?.trim() ??
    texto.match(/(?:Benefici[áa]rio|Cedente)\s*:?\s*([A-ZÀ-Ú0-9][A-ZÀ-Ú0-9 .&\-]{3,80}?)(?:\s+-?\s*CNPJ|\s{2,}|\n)/)?.[1]?.trim() ??
    null;

  const dataTexto =
    texto.match(/DATA\s+D[AE]\s+EMISS[ÃA]O[^\d]{0,40}?(\d{2}\/\d{2}\/\d{4})/i)?.[1] ??
    texto.match(/Emiss[ãa]o[^\d]{0,40}?(\d{2}\/\d{2}\/\d{4})/i)?.[1] ??
    null;

  const valorNota = valorAposRotulo(texto, [
    /VALOR\s+TOTAL\s+DA\s+NOTA/,
    /VALOR\s+TOTAL\s+DO\s+SERVI[ÇC]O/,
    /VALOR\s+L[ÍI]QUIDO/,
    /VALOR\s+DO\s+DOCUMENTO/,
  ]);
  const somaParcelas = parcelas.length ? Math.round(parcelas.reduce((a, p) => a + p.valor, 0) * 100) / 100 : null;

  return {
    parcelas,
    numeroNf,
    cnpj,
    fornecedor: fornecedor ? fornecedor.replace(/\s+/g, " ").toUpperCase() : null,
    dataEmissao: dataTexto ? paraISO(dataTexto) : null,
    valorTotal: valorNota ?? somaParcelas,
  };
}
