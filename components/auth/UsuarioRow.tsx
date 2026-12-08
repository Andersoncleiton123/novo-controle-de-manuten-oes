"use client";

import { recarregar } from "@/lib/pagina";
import { useState, useTransition } from "react";
import { Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { formatDate } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { PERFIS } from "@/lib/auth";

export function UsuarioRow({
  usuario: u,
  action,
}: {
  usuario: Profile;
  action: (formData: FormData) => Promise<{ error?: string }>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <li className="px-4 py-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          const fd = new FormData(e.currentTarget);
          startTransition(async () => {
            const r = await action(fd);
            if (r?.error) return setError(r.error);
            recarregar();
          });
        }}
        className="flex flex-wrap items-center gap-3"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-900">{u.nome ?? u.email}</p>
          <p className="truncate text-xs text-gray-500">
            {u.email} · conta criada em {formatDate(u.created_at.slice(0, 10))}
          </p>
        </div>
        <Select name="perfil" defaultValue={u.perfil} className="w-40">
          {PERFIS.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.nome}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-1.5 text-sm text-gray-700">
          <input type="checkbox" name="aprovado" defaultChecked={u.aprovado} />
          Aprovado
        </label>
        <label className="flex items-center gap-1.5 text-sm text-gray-700">
          <input type="checkbox" name="ativo" defaultChecked={u.ativo ?? true} />
          Ativo
        </label>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "…" : "Salvar"}
        </Button>
        {error ? <p className="w-full text-xs text-red-700">{error}</p> : null}
      </form>
    </li>
  );
}
