"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/Button";

export function CancelarAlteracao({ id, cancelar }: { id: string; cancelar: (id: string) => Promise<{ error?: string }> }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => {
        if (!window.confirm("Cancelar esta alteração? Ela não vai mais para a cópia da planilha.")) return;
        startTransition(async () => {
          const r = await cancelar(id);
          if (r.error) window.alert(r.error);
          router.refresh();
        });
      }}
    >
      Cancelar
    </Button>
  );
}
