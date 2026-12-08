"use client";

import { recarregar } from "@/lib/pagina";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FieldGroup, Input } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { PlanosAtendidos } from "@/components/orders/PlanosAtendidos";
import { todayISO } from "@/lib/format";

type ActionResult = { error?: string; id?: string };

export function CloseOrderForm({
  km,
  horas,
  planos,
  planosMarcados,
  preventiva,
  trocouOleo,
  planosOleoIds,
  action,
}: {
  km: number | null;
  horas: number | null;
  planos: { id: string; nome: string }[];
  planosMarcados: string[];
  preventiva: boolean;
  trocouOleo: boolean;
  planosOleoIds: string[];
  action: (formData: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<string[]>(
    planosMarcados.length > 0 ? planosMarcados : preventiva && planos.length === 1 ? [planos[0].id] : [],
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Preventiva precisa apontar o plano atendido, senão a contagem para a próxima troca não reinicia.
  // Só exige plano quando a OS tem troca de óleo lançada: sem o item, o plano de óleo não pode ser marcado.
  const exigePlano = preventiva && trocouOleo && planosOleoIds.length > 0;
  const planosBloqueados = trocouOleo ? [] : planosOleoIds;
  // Corretiva não mexe na contagem dos planos: sem seleção de plano, sem aviso e sem confirmação.

  if (!aberto) {
    return (
      <Button onClick={() => setAberto(true)}>Fechar ordem de serviço</Button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        if (exigePlano && marcados.length === 0) {
          setError("Esta OS tem troca de óleo do motor: marque o plano de troca de óleo para reiniciar a contagem.");
          return;
        }
        const formData = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await action(formData);
          if (result?.error) {
            setError(result.error);
            return;
          }
          setAberto(false);
          recarregar();
        });
      }}
      className="space-y-3"
    >
      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FieldGroup label="Data de conclusão" htmlFor="data_conclusao" required>
          <Input id="data_conclusao" name="data_conclusao" type="date" required defaultValue={todayISO()} />
        </FieldGroup>
        <FieldGroup label="KM na execução" htmlFor="close_km">
          <Input id="close_km" name="km" type="number" step="1" min={0} defaultValue={km ?? ""} />
        </FieldGroup>
        <FieldGroup label="Horímetro na execução" htmlFor="close_horas">
          <Input id="close_horas" name="horas" type="number" step="1" min={0} defaultValue={horas ?? ""} />
        </FieldGroup>
      </div>
      {preventiva ? (
        <PlanosAtendidos
          planos={planos}
          marcados={marcados}
          onChange={setMarcados}
          obrigatorio={exigePlano}
          desabilitados={planosBloqueados}
          motivoDesabilitado="lance o item de óleo do motor na OS"
          hint="A data, o KM e o horímetro acima passam a ser a última execução de cada plano marcado e reiniciam a contagem para a próxima"
        />
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Fechando…" : "Confirmar fechamento"}
        </Button>
        <Button variant="ghost" onClick={() => setAberto(false)} disabled={pending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
