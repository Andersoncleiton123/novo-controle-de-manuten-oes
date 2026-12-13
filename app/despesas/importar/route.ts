import { NextResponse } from "next/server";
import { extractText, getDocumentProxy } from "unpdf";
import { exigirFinanceiro } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { lerDocumento } from "@/lib/leitura-pdf";
import { todayISO } from "@/lib/format";

export const runtime = "nodejs";

const LIMITE = 10 * 1024 * 1024;

// Recebe um ou mais PDFs (nota fiscal e/ou boleto), lê o texto e devolve os campos encontrados.
// Nada é gravado aqui: o formulário é preenchido e o usuário confere antes de salvar.
export async function POST(request: Request) {
  const erroAcesso = await exigirFinanceiro();
  if (erroAcesso) return NextResponse.json({ error: erroAcesso }, { status: 403 });

  const form = await request.formData();
  const arquivos = form.getAll("arquivo").filter((a): a is File => a instanceof File && a.size > 0);
  if (!arquivos.length) return NextResponse.json({ error: "Selecione um arquivo PDF." }, { status: 400 });

  let texto = "";
  for (const arquivo of arquivos) {
    if (arquivo.size > LIMITE) {
      return NextResponse.json({ error: `${arquivo.name}: arquivo maior que 10 MB.` }, { status: 400 });
    }
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") {
      return NextResponse.json({ error: `${arquivo.name}: não é um PDF.` }, { status: 400 });
    }
    try {
      const pdf = await getDocumentProxy(bytes);
      const { text } = await extractText(pdf, { mergePages: true });
      texto += `\n${text}`;
    } catch {
      return NextResponse.json({ error: `${arquivo.name}: não foi possível ler o PDF.` }, { status: 400 });
    }
  }

  if (texto.replace(/\s/g, "").length < 20) {
    return NextResponse.json(
      { error: "O PDF não tem texto (parece ser uma imagem escaneada). Preencha os campos manualmente." },
      { status: 422 },
    );
  }

  const lido = lerDocumento(texto, todayISO());

  // Se o fornecedor já estiver cadastrado com nome parecido, usa o nome do cadastro.
  let fornecedor = lido.fornecedor;
  if (fornecedor) {
    const supabase = await createClient();
    const primeiraPalavra = fornecedor.split(" ").find((p) => p.length >= 3);
    if (primeiraPalavra) {
      const { data } = await supabase
        .from("suppliers")
        .select("nome")
        .ilike("nome", `%${primeiraPalavra}%`)
        .limit(5)
        .returns<{ nome: string }[]>();
      const igual = (data ?? []).find((s) => fornecedor!.startsWith(s.nome.toUpperCase()) || s.nome.toUpperCase().startsWith(fornecedor!));
      if (igual) fornecedor = igual.nome;
    }
  }

  const encontrou =
    lido.parcelas.length > 0 || Boolean(lido.numeroNf || lido.valorTotal || lido.fornecedor || lido.dataEmissao);
  if (!encontrou) {
    return NextResponse.json(
      { error: "Não encontrei nota fiscal nem boleto neste PDF. Preencha os campos manualmente." },
      { status: 422 },
    );
  }

  return NextResponse.json({ ...lido, fornecedor });
}
