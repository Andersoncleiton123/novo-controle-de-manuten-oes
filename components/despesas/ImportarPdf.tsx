"use client";

import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import type { DocumentoLido } from "@/lib/leitura-pdf";
import { formatCurrency } from "@/lib/format";

type Props = { onLido: (doc: DocumentoLido) => void };

// Envia a nota fiscal e/ou os boletos em PDF e devolve o que foi lido para preencher o formulário.
export function ImportarPdf({ onLido }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<"livre" | "lendo">("livre");
  const [erro, setErro] = useState<string | null>(null);
  const [resumo, setResumo] = useState<string | null>(null);

  async function enviar(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    setErro(null);
    setResumo(null);
    setEstado("lendo");
    const corpo = new FormData();
    for (const a of Array.from(arquivos)) corpo.append("arquivo", a);
    try {
      const resp = await fetch("/despesas/importar", { method: "POST", body: corpo });
      const dados = await resp.json();
      if (!resp.ok) {
        setErro(dados.error ?? "Não foi possível ler o PDF.");
        return;
      }
      const doc = dados as DocumentoLido;
      const partes = [
        doc.numeroNf ? `NF ${doc.numeroNf}` : null,
        doc.fornecedor,
        doc.valorTotal ? formatCurrency(doc.valorTotal) : null,
        doc.parcelas.length ? `${doc.parcelas.length} boleto(s)` : null,
      ].filter(Boolean);
      setResumo(`Lido: ${partes.join(" · ")}. Confira os campos abaixo e complete o que faltar.`);
      onLido(doc);
    } catch {
      setErro("Falha ao enviar o arquivo. Tente de novo.");
    } finally {
      setEstado("livre");
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-gray-800">Importar PDF</p>
          <p className="text-xs text-gray-500">
            Nota fiscal e/ou boletos. Pode selecionar mais de um arquivo da mesma compra.
          </p>
        </div>
        <label
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 ${
            estado === "lendo" ? "pointer-events-none opacity-60" : ""
          }`}
        >
          <FileUp className="h-4 w-4" />
          {estado === "lendo" ? "Lendo…" : "Escolher PDF"}
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="sr-only"
            onChange={(e) => enviar(e.target.files)}
          />
        </label>
      </div>
      {erro ? <p className="text-sm text-red-700">{erro}</p> : null}
      {resumo ? <p className="text-sm text-green-800">{resumo}</p> : null}
    </div>
  );
}
