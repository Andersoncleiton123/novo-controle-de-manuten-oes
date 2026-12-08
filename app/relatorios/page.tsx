"use client";

import { PaginaCliente } from "@/lib/pagina";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Field";
import { StatCard } from "@/components/ui/StatCard";
import { PrintButton } from "@/components/reports/PrintButton";
import { formatCurrency, formatDate, todayISO } from "@/lib/format";
import {
  CORRECTIVE_STATUS_LABEL,
  ORDER_STATUS_COLOR,
  ORDER_STATUS_LABEL,
  PRIORIDADE_COLOR,
  PRIORIDADE_LABEL,
} from "@/lib/labels";
import type { CorrectiveIssue, MaintenanceOrder, MaintenanceOrderItem, Vehicle } from "@/lib/types";


type VehicleInfo = Pick<Vehicle, "id" | "nome" | "identificador" | "numero_interno">;

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function parseMes(valor: string | undefined): { ano: number; mes: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(valor ?? "");
  if (match && Number(match[2]) >= 1 && Number(match[2]) <= 12) {
    return { ano: Number(match[1]), mes: Number(match[2]) };
  }
  const hoje = todayISO();
  return { ano: Number(hoje.slice(0, 4)), mes: Number(hoje.slice(5, 7)) };
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function rotuloVeiculo(v: VehicleInfo | undefined) {
  if (!v) return "—";
  return `${v.numero_interno ?? v.nome ?? v.identificador} (${v.identificador})`;
}

async function renderRelatoriosPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; veiculo?: string }>;
}) {
  const { mes: mesParam, veiculo } = await searchParams;
  const { ano, mes } = parseMes(mesParam);
  const mesValor = `${ano}-${pad(mes)}`;
  const inicio = `${mesValor}-01`;
  const fim = `${mesValor}-${pad(new Date(Date.UTC(ano, mes, 0)).getUTCDate())}`;

  const supabase = await createClient();

  let issuesQuery = supabase
    .from("corrective_issues")
    .select("*")
    .gte("data_registro", inicio)
    .lte("data_registro", fim)
    .order("data_registro");
  let ordersQuery = supabase
    .from("maintenance_orders")
    .select("*")
    .or(
      `and(data_abertura.gte.${inicio},data_abertura.lte.${fim}),and(data_conclusao.gte.${inicio},data_conclusao.lte.${fim})`,
    )
    .neq("status", "cancelada")
    .order("data_abertura");
  if (veiculo) {
    issuesQuery = issuesQuery.eq("vehicle_id", veiculo);
    ordersQuery = ordersQuery.eq("vehicle_id", veiculo);
  }

  const [{ data: vehiclesData }, { data: issuesData }, { data: ordersData }] = await Promise.all([
    supabase
      .from("vehicles")
      .select("id, nome, identificador, numero_interno")
      .order("numero_interno")
      .returns<VehicleInfo[]>(),
    issuesQuery.returns<CorrectiveIssue[]>(),
    ordersQuery.returns<MaintenanceOrder[]>(),
  ]);

  const vehicles = vehiclesData ?? [];
  const issues = issuesData ?? [];
  const orders = ordersData ?? [];
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));

  const { data: itemsData } = orders.length
    ? await supabase
        .from("maintenance_order_items")
        .select("order_id, valor_total")
        .in(
          "order_id",
          orders.map((o) => o.id),
        )
        .returns<Pick<MaintenanceOrderItem, "order_id" | "valor_total">[]>()
    : { data: [] as Pick<MaintenanceOrderItem, "order_id" | "valor_total">[] };

  const custoPorOrdem = new Map<string, number>();
  for (const item of itemsData ?? []) {
    custoPorOrdem.set(item.order_id, (custoPorOrdem.get(item.order_id) ?? 0) + Number(item.valor_total));
  }
  const custoOrdem = (o: MaintenanceOrder) => (custoPorOrdem.get(o.id) ?? 0) + Number(o.outros_custos);

  const corretivas = orders.filter((o) => o.tipo === "corretiva");
  const preventivas = orders.filter((o) => o.tipo === "preventiva");
  const concluidaNoMes = (o: MaintenanceOrder) =>
    o.status === "concluida" && !!o.data_conclusao && o.data_conclusao >= inicio && o.data_conclusao <= fim;

  const corretivasConcluidas = corretivas.filter(concluidaNoMes);
  const preventivasConcluidas = preventivas.filter(concluidaNoMes);
  const custoTotal = orders.reduce((acc, o) => acc + custoOrdem(o), 0);
  const veiculoSelecionado = veiculo ? vehicleById.get(veiculo) : undefined;

  function TabelaOrdens({ lista }: { lista: MaintenanceOrder[] }) {
    return (
      <ul className="divide-y divide-gray-100">
        {lista.map((o) => (
          <li key={o.id} className="flex items-start justify-between gap-3 px-4 py-3 break-inside-avoid">
            <div className="min-w-0">
              <Link href={`/ordens/detalhe?id=${o.id}`} className="text-sm font-medium text-gray-900 hover:text-brand-700">
                {o.numero_os} · {rotuloVeiculo(vehicleById.get(o.vehicle_id))}
              </Link>
              <p className="text-sm text-gray-700">{o.problema_servico}</p>
              <p className="text-xs text-gray-500">
                Aberta em {formatDate(o.data_abertura)}
                {o.data_conclusao ? ` · Concluída em ${formatDate(o.data_conclusao)}` : ""}
                {o.responsavel ? ` · ${o.responsavel}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Badge className={ORDER_STATUS_COLOR[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
              <span className="text-sm font-medium text-gray-700">{formatCurrency(custoOrdem(o))}</span>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">
            Relatório mensal de manutenção — {MESES[mes - 1]} de {ano}
          </h1>
          <p className="text-sm text-gray-500">
            {veiculoSelecionado ? rotuloVeiculo(veiculoSelecionado) : "Todos os veículos"} · {formatDate(inicio)} a{" "}
            {formatDate(fim)}
          </p>
        </div>
        <PrintButton />
      </div>

      <Card className="p-4 print:hidden">
        <form className="flex flex-col gap-3 sm:flex-row" method="get">
          <Input name="mes" type="month" defaultValue={mesValor} aria-label="Mês" className="sm:w-48" />
          <Select name="veiculo" defaultValue={veiculo ?? ""} aria-label="Veículo" className="sm:w-72">
            <option value="">Todos os veículos</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {rotuloVeiculo(v)}
              </option>
            ))}
          </Select>
          <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            Gerar
          </button>
        </form>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Quebras registradas" value={issues.length} tone={issues.length ? "red" : "default"} />
        <StatCard label="Correções concluídas" value={corretivasConcluidas.length} tone="blue" />
        <StatCard label="Preventivas concluídas" value={preventivasConcluidas.length} tone="green" />
        <StatCard label="Custo das ordens" value={formatCurrency(custoTotal)} />
      </div>

      <Card className="p-0">
        <CardHeader title="Quebras (problemas registrados no mês)" subtitle={`${issues.length} registro(s)`} />
        {issues.length === 0 ? (
          <EmptyState title="Nenhuma quebra registrada no período" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {issues.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-3 px-4 py-3 break-inside-avoid">
                <div className="min-w-0">
                  <Link href={`/problemas/detalhe?id=${i.id}`} className="text-sm font-medium text-gray-900 hover:text-brand-700">
                    {rotuloVeiculo(vehicleById.get(i.vehicle_id))}
                  </Link>
                  <p className="text-sm text-gray-700">{i.descricao}</p>
                  <p className="text-xs text-gray-500">
                    {formatDate(i.data_registro)} · {CORRECTIVE_STATUS_LABEL[i.status]}
                    {i.responsavel ? ` · ${i.responsavel}` : ""}
                  </p>
                </div>
                <Badge className={PRIORIDADE_COLOR[i.prioridade]}>{PRIORIDADE_LABEL[i.prioridade]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-0">
        <CardHeader
          title="Correções (ordens corretivas)"
          subtitle={`${corretivas.length} ordem(ns) abertas ou concluídas no mês`}
        />
        {corretivas.length === 0 ? (
          <EmptyState title="Nenhuma ordem corretiva no período" />
        ) : (
          <TabelaOrdens lista={corretivas} />
        )}
      </Card>

      <Card className="p-0">
        <CardHeader
          title="Manutenção preventiva"
          subtitle={`${preventivas.length} ordem(ns) abertas ou concluídas no mês`}
        />
        {preventivas.length === 0 ? (
          <EmptyState title="Nenhuma ordem preventiva no período" />
        ) : (
          <TabelaOrdens lista={preventivas} />
        )}
      </Card>

      <p className="hidden text-xs text-gray-500 print:block">
        Emitido em {formatDate(todayISO())} · Unic Service — Controle de Manutenção
      </p>
    </div>
  );
}

export default function RelatoriosPage() {
  return <PaginaCliente render={renderRelatoriosPage as never} />;
}
