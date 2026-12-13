"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldGroup, Input } from "@/components/ui/Field";

export function CartaoForm({ action }: { action: (formData: FormData) => Promise<{ error?: string }> }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const form = e.currentTarget;
        const formData = new FormData(form);
        startTransition(async () => {
          const r = await action(formData);
          if (r?.error) {
            setError(r.error);
            return;
          }
          form.reset();
          router.refresh();
        });
      }}
      className="space-y-4"
    >
      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FieldGroup label="Nome do cartão" htmlFor="nome" required>
          <Input id="nome" name="nome" required placeholder="Ex.: Cartão empresa" />
        </FieldGroup>
        <FieldGroup label="Instituição" htmlFor="instituicao" required>
          <Input id="instituicao" name="instituicao" required />
        </FieldGroup>
        <FieldGroup label="Final (4 últimos dígitos)" htmlFor="final" hint="O sistema não guarda número completo, validade nem código de segurança.">
          <Input id="final" name="final" inputMode="numeric" maxLength={4} pattern="\d{4}" />
        </FieldGroup>
        <FieldGroup label="Titular" htmlFor="titular">
          <Input id="titular" name="titular" />
        </FieldGroup>
        <FieldGroup label="Dia do fechamento da fatura" htmlFor="dia_fechamento" required>
          <Input id="dia_fechamento" name="dia_fechamento" type="number" min={1} max={31} required />
        </FieldGroup>
        <FieldGroup label="Dia do vencimento da fatura" htmlFor="dia_vencimento" required>
          <Input id="dia_vencimento" name="dia_vencimento" type="number" min={1} max={31} required />
        </FieldGroup>
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" name="uso_diretoria" className="h-4 w-4 rounded border-gray-300" />
        Cartão de uso da diretoria (só aparece para a diretoria e o administrador)
      </label>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Cadastrar cartão"}
        </Button>
      </div>
    </form>
  );
}
