"use client";

import { PaginaCliente } from "@/lib/pagina";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Field";
import { formatPlaca } from "@/components/ui/PlacaMercosul";
import { formatDate } from "@/lib/format";
import {
  ORDER_STATUS_COLOR,
  ORDER_STATUS_LABEL,
  ORDER_TIPO_LABEL,
  PRIORIDADE_COLOR,
  PRIORIDADE_LABEL,
  VEHICLE_TIPO_LABEL,
} from "@/lib/labels";
import type { MaintenanceOrder, OrderStatus, OrderTipo, Vehicle, VehicleTipo } from "@/lib/types";


type OrderWithVehicle = MaintenanceOrder & { vehicles: Pick<Vehicle, "nome" | "identificador" | "numero_interno"> | null };

async function renderOrdensPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; tipo?: string; categoria?: string; placa?: string }>;
}) {
  const { status, tipo, categoria: categoriaParam, placa: placaParam } = await searchParams;
  const placa = placaParam ? formatPlaca(placaParam) : "";
  const categoria = categoriaParam === "betoneira" || categoriaParam === "veiculo" ? categoriaParam : undefined;
  const supabase = await createClient();

  // Com categoria, o join vira inner para trazer só as OS de betoneiras (ou só de caminhões).
  let query = supabase
    .from("maintenance_orders")
    .select(
      categoria
        ? "*, vehicles!inner(nome, identificador, numero_interno, tipo)"
        : "*, vehicles(nome, identificador, numero_interno, tipo)",
    )
    .order("data_abertura", { ascending: false });

  if (status) query = query.eq("status", status as OrderStatus);
  if (tipo) query = query.eq("tipo", tipo as OrderTipo);
  if (categoria) query = query.eq("vehicles.tipo", categoria as VehicleTipo);

  // Placa (completa ou parte dela): OS do caminhão e da betoneira montada nele.
  let placaSemResultado = false;
  if (placa) {
    const { data: caminhoes } = await supabase
      .from("vehicles")
      .select("id")
      .eq("tipo", "veiculo")
      .ilike("identificador", `%${placa}%`);
    const caminhaoIds = (caminhoes ?? []).map((c) => c.id);
    const { data: betoneiras } = caminhaoIds.length
      ? await supabase.from("vehicles").select("id").in("caminhao_id", caminhaoIds)
      : { data: [] as { id: string }[] };
    const ids = [...caminhaoIds, ...(betoneiras ?? []).map((b) => b.id)];
    if (ids.length) query = query.in("vehicle_id", ids);
    else placaSemResultado = true;
  }

  const titulo =
    categoria === "betoneira"
      ? "Ordens de manutenção — Betoneiras"
      : categoria === "veiculo"
        ? "Ordens de manutenção — Caminhões"
        : "Ordens de manutenção";

  const { data: ordersData } = placaSemResultado ? { data: [] } : await query.returns<OrderWithVehicle[]>();
  const orders = ordersData as OrderWithVehicle[] | null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">{titulo}</h1>
          <p className="text-sm text-gray-500">Preventivas e corretivas.</p>
        </div>
        <LinkButton href={categoria ? `/ordens/nova?categoria=${categoria}` : "/ordens/nova"}>+ Nova ordem</LinkButton>
      </div>

      <Card className="p-4">
        <form className="flex flex-col gap-3 sm:flex-row" method="get">
          <Input
            name="placa"
            defaultValue={placa}
            placeholder="Placa (ex.: RQL4D33)"
            aria-label="Buscar por placa"
            className="font-mono uppercase sm:w-48"
          />
          <Select name="status" defaultValue={status ?? ""} className="sm:w-56">
            <option value="">Todos os status</option>
            {Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select name="categoria" defaultValue={categoria ?? ""} className="sm:w-56">
            <option value="">Todas as categorias</option>
            {Object.entries(VEHICLE_TIPO_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select name="tipo" defaultValue={tipo ?? ""} className="sm:w-56">
            <option value="">Todos os tipos</option>
            {Object.entries(ORDER_TIPO_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            Filtrar
          </button>
        </form>
      </Card>

      {!orders || orders.length === 0 ? (
        <EmptyState title={placa ? `Nenhuma ordem encontrada para a placa ${placa}` : "Nenhuma ordem encontrada"} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-gray-100">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/ordens/detalhe?id=${o.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">
                      {o.numero_os} · {o.vehicles?.numero_interno ?? o.vehicles?.nome}{" "}
                      <span className="font-normal text-gray-400">({o.vehicles?.identificador})</span> —{" "}
                      {o.problema_servico}
                    </p>
                    <p className="text-xs text-gray-500">
                      {ORDER_TIPO_LABEL[o.tipo]} · Aberta em {formatDate(o.data_abertura)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge className={PRIORIDADE_COLOR[o.prioridade]}>{PRIORIDADE_LABEL[o.prioridade]}</Badge>
                    <Badge className={ORDER_STATUS_COLOR[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function OrdensPage() {
  return <PaginaCliente render={renderOrdensPage as never} />;
}
