"use client";

import { recarregar } from "@/lib/pagina";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FieldGroup, Input, Select, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { VEHICLE_STATUS_LABEL, VEHICLE_TIPO_LABEL } from "@/lib/labels";
import type { Vehicle } from "@/lib/types";

type ActionResult = { error?: string; id?: string };

export function VehicleForm({
  action,
  defaultValues,
  submitLabel = "Salvar",
  showReadings = false,
  caminhoes = [],
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  defaultValues?: Partial<Vehicle>;
  submitLabel?: string;
  showReadings?: boolean;
  caminhoes?: Pick<Vehicle, "id" | "identificador" | "nome">[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [tipo, setTipo] = useState(defaultValues?.tipo ?? "betoneira");
  const isBetoneira = tipo === "betoneira";
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const formData = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await action(formData);
          if (result?.error) {
            setError(result.error);
            return;
          }
          router.push(`/veiculos/detalhe?id=${result?.id ?? ""}`);
          recarregar();
        });
      }}
      className="space-y-4"
    >
      {error ? (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FieldGroup label="Categoria" htmlFor="tipo" required>
          <Select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Vehicle["tipo"])}>
            {Object.entries(VEHICLE_TIPO_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FieldGroup>
        <FieldGroup label="Número interno" htmlFor="numero_interno" hint='Ex: "BT 13"'>
          <Input id="numero_interno" name="numero_interno" defaultValue={defaultValues?.numero_interno ?? ""} />
        </FieldGroup>
        <FieldGroup
          label={isBetoneira ? "Identificação / nº de série" : "Placa"}
          htmlFor="identificador"
          required
          hint={
            isBetoneira
              ? 'Ex: "BT 14" ou o número de série do equipamento'
              : "Padrão Mercosul: 3 letras, 1 número, 1 letra e 2 números, sem hífen"
          }
        >
          <Input
            key={isBetoneira ? "identificacao" : "placa"}
            id="identificador"
            name="identificador"
            required
            defaultValue={defaultValues?.identificador ?? ""}
            placeholder={isBetoneira ? "BT 14" : "RHD5H12"}
            {...(isBetoneira
              ? {}
              : {
                  maxLength: 8,
                  pattern: "[A-Za-z]{3}-?[0-9][A-Za-z][0-9]{2}",
                  title: "Placa Mercosul, ex.: RHD5H12",
                  className: "font-mono uppercase",
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                    e.currentTarget.value = e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
                  },
                })}
          />
        </FieldGroup>
        {isBetoneira ? (
          <FieldGroup label="Montada no caminhão" htmlFor="caminhao_id" hint="Km e horímetro vêm do caminhão">
            <Select id="caminhao_id" name="caminhao_id" defaultValue={defaultValues?.caminhao_id ?? ""}>
              <option value="">Nenhum</option>
              {caminhoes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.identificador}
                  {c.nome ? ` — ${c.nome}` : ""}
                </option>
              ))}
            </Select>
          </FieldGroup>
        ) : null}
        <FieldGroup label="Nome / apelido" htmlFor="nome" hint='Ex: "BT 13 - Convicta"'>
          <Input id="nome" name="nome" defaultValue={defaultValues?.nome ?? ""} />
        </FieldGroup>
        <FieldGroup label="Status" htmlFor="status" required>
          <Select id="status" name="status" defaultValue={defaultValues?.status ?? "disponivel"}>
            {Object.entries(VEHICLE_STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FieldGroup>
        <FieldGroup label="Marca" htmlFor="marca">
          <Input id="marca" name="marca" defaultValue={defaultValues?.marca ?? ""} />
        </FieldGroup>
        <FieldGroup label="Modelo" htmlFor="modelo">
          <Input id="modelo" name="modelo" defaultValue={defaultValues?.modelo ?? ""} />
        </FieldGroup>
        <FieldGroup label="Ano" htmlFor="ano">
          <Input id="ano" name="ano" type="number" min={1980} max={2100} defaultValue={defaultValues?.ano ?? ""} />
        </FieldGroup>
        <FieldGroup label="Chassi" htmlFor="chassi">
          <Input id="chassi" name="chassi" defaultValue={defaultValues?.chassi ?? ""} />
        </FieldGroup>
        <FieldGroup label="Cliente atual" htmlFor="cliente_atual" hint="Preenchimento livre — módulo de contratos chega em versão futura">
          <Input id="cliente_atual" name="cliente_atual" defaultValue={defaultValues?.cliente_atual ?? ""} />
        </FieldGroup>
        <FieldGroup label="Local onde está locado" htmlFor="local_atual" hint='Ex: "Parque Eólico Ventos do Sul — Caetité/BA"'>
          <Input id="local_atual" name="local_atual" defaultValue={defaultValues?.local_atual ?? ""} />
        </FieldGroup>
        <FieldGroup label="Início do contrato" htmlFor="contrato_inicio">
          <Input
            id="contrato_inicio"
            name="contrato_inicio"
            type="date"
            defaultValue={defaultValues?.contrato_inicio ?? ""}
          />
        </FieldGroup>
        <FieldGroup label="Fim do contrato" htmlFor="contrato_fim">
          <Input id="contrato_fim" name="contrato_fim" type="date" defaultValue={defaultValues?.contrato_fim ?? ""} />
        </FieldGroup>

        {showReadings ? (
          <>
            <FieldGroup label="KM inicial" htmlFor="km_atual">
              <Input id="km_atual" name="km_atual" type="number" step="1" min={0} defaultValue={defaultValues?.km_atual ?? 0} />
            </FieldGroup>
            <FieldGroup label="Horímetro inicial" htmlFor="horimetro_atual">
              <Input
                id="horimetro_atual"
                name="horimetro_atual"
                type="number"
                step="1"
                min={0}
                defaultValue={defaultValues?.horimetro_atual ?? 0}
              />
            </FieldGroup>
          </>
        ) : null}
      </div>

      <FieldGroup label="Observações" htmlFor="observacoes">
        <Textarea id="observacoes" name="observacoes" rows={3} defaultValue={defaultValues?.observacoes ?? ""} />
      </FieldGroup>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
