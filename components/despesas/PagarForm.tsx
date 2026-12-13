"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { todayISO } from "@/lib/format";

export function PagarForm({
  tipo,
  id,
  action,
}: {
  tipo: "parcela" | "fatura";
  id: string;
  action: (tipo: "parcela" | "fatura", id: string, data: string) => Promise<{ error?: string }>;
}) {
  const router = useRouter();
  const [data, setData] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Input type="date" value={data} max={todayISO()} onChange={(e) => setData(e.target.value)} aria-label="Data do pagamento" className="w-36 py-1" />
        <Button
          size="sm"
          disabled={pending}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              const r = await action(tipo, id, data);
              if (r?.error) setError(r.error);
              else router.refresh();
            });
          }}
        >
          {pending ? "Salvando…" : "Marcar como paga"}
        </Button>
      </div>
      {error ? <p className="max-w-xs text-right text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
