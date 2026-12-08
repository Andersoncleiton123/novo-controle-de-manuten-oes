import { revalidatePath } from "@/lib/pagina";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin, exigirPerfil } from "@/lib/auth";
import { formatPlaca, isPlacaMercosul } from "@/components/ui/PlacaMercosul";
import type { VehicleStatus, VehicleTipo } from "@/lib/types";

type ActionResult = { error?: string; id?: string };

function str(v: FormDataEntryValue | null): string | null {
  const s = (v ?? "").toString().trim();
  return s === "" ? null : s;
}

function num(v: FormDataEntryValue | null): number | null {
  const s = str(v);
  if (s === null) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

// Só betoneira fica vinculada a um caminhão.
function caminhaoId(formData: FormData): string | null {
  return str(formData.get("tipo")) === "veiculo" ? null : str(formData.get("caminhao_id"));
}

// Caminhão é identificado pela placa, gravada no padrão Mercosul sem hífen (ex.: RHD5H12).
function identificador(formData: FormData): { valor: string; error?: string } {
  const valor = str(formData.get("identificador")) ?? "";
  if (str(formData.get("tipo")) !== "veiculo") return { valor };
  if (!isPlacaMercosul(valor)) {
    return {
      valor,
      error: "Placa inválida. Use o padrão Mercosul: 3 letras, 1 número, 1 letra e 2 números (ex.: RHD5H12).",
    };
  }
  return { valor: formatPlaca(valor) };
}

export async function createVehicle(formData: FormData): Promise<ActionResult> {
  const acesso = await exigirAdmin();
  if (acesso) return { error: acesso };

  const placa = identificador(formData);
  if (placa.error) return { error: placa.error };

  const supabase = await createClient();

  const payload = {
    tipo: (str(formData.get("tipo")) ?? "betoneira") as VehicleTipo,
    identificador: placa.valor,
    nome: str(formData.get("nome")),
    numero_interno: str(formData.get("numero_interno")),
    marca: str(formData.get("marca")),
    modelo: str(formData.get("modelo")),
    ano: num(formData.get("ano")),
    chassi: str(formData.get("chassi")),
    km_atual: num(formData.get("km_atual")) ?? 0,
    horimetro_atual: num(formData.get("horimetro_atual")) ?? 0,
    cliente_atual: str(formData.get("cliente_atual")),
    local_atual: str(formData.get("local_atual")),
    contrato_inicio: str(formData.get("contrato_inicio")),
    contrato_fim: str(formData.get("contrato_fim")),
    status: (str(formData.get("status")) ?? "disponivel") as VehicleStatus,
    observacoes: str(formData.get("observacoes")),
    caminhao_id: caminhaoId(formData),
  };

  const { data, error } = await supabase.from("vehicles").insert(payload).select("id").single();

  if (error) {
    return { error: `Não foi possível cadastrar o veículo: ${error.message}` };
  }

  revalidatePath("/veiculos");
  revalidatePath("/");
  return { id: data!.id };
}

export async function updateVehicle(vehicleId: string, formData: FormData): Promise<ActionResult> {
  const acesso = await exigirAdmin();
  if (acesso) return { error: acesso };

  const placa = identificador(formData);
  if (placa.error) return { error: placa.error };

  const supabase = await createClient();

  const payload = {
    tipo: (str(formData.get("tipo")) ?? "betoneira") as VehicleTipo,
    identificador: placa.valor,
    nome: str(formData.get("nome")),
    numero_interno: str(formData.get("numero_interno")),
    marca: str(formData.get("marca")),
    modelo: str(formData.get("modelo")),
    ano: num(formData.get("ano")),
    chassi: str(formData.get("chassi")),
    cliente_atual: str(formData.get("cliente_atual")),
    local_atual: str(formData.get("local_atual")),
    contrato_inicio: str(formData.get("contrato_inicio")),
    contrato_fim: str(formData.get("contrato_fim")),
    status: (str(formData.get("status")) ?? "disponivel") as VehicleStatus,
    observacoes: str(formData.get("observacoes")),
    caminhao_id: caminhaoId(formData),
  };

  const { error } = await supabase.from("vehicles").update(payload).eq("id", vehicleId);

  if (error) {
    return { error: `Não foi possível salvar o veículo: ${error.message}` };
  }

  revalidatePath("/veiculos");
  revalidatePath(`/veiculos/detalhe?id=${vehicleId}`);
  revalidatePath("/");
  return { id: vehicleId };
}

export async function deleteVehicle(vehicleId: string): Promise<ActionResult> {
  const acesso = await exigirAdmin();
  if (acesso) return { error: acesso };

  const supabase = await createClient();

  const { error } = await supabase.from("vehicles").delete().eq("id", vehicleId);

  if (error) {
    return { error: `Não foi possível excluir o veículo: ${error.message}` };
  }

  revalidatePath("/veiculos");
  revalidatePath("/");
  return {};
}

export async function createMeasurement(vehicleId: string, formData: FormData): Promise<ActionResult> {
  const acesso = await exigirPerfil("admin", "operacional");
  if (acesso) return { error: acesso };
  if (formData.get("correcao") === "on" && (await exigirAdmin())) {
    return { error: "Somente o administrador pode lançar correção administrativa." };
  }

  const supabase = await createClient();

  const payload = {
    vehicle_id: vehicleId,
    km: num(formData.get("km")),
    horas: num(formData.get("horas")),
    data_leitura: str(formData.get("data_leitura")) ?? new Date().toISOString().slice(0, 10),
    observacao: str(formData.get("observacao")),
    correcao: formData.get("correcao") === "on",
  };

  if (payload.km === null && payload.horas === null) {
    return { error: "Informe pelo menos o KM ou o horímetro." };
  }

  const { error } = await supabase.from("measurements").insert(payload);

  if (error) {
    return { error: `Não foi possível registrar a leitura: ${error.message}` };
  }

  revalidatePath(`/veiculos/detalhe?id=${vehicleId}`);
  revalidatePath("/");
  return { id: vehicleId };
}

// Correção de medição passada pelo administrador: grava como correção (sem a checagem de ordem)
// e o banco recalcula a leitura atual do veículo pela medição mais recente.
export async function updateMeasurement(
  vehicleId: string,
  measurementId: string,
  formData: FormData,
): Promise<ActionResult> {
  const acesso = await exigirAdmin();
  if (acesso) return { error: acesso };


  const payload = {
    data_leitura: str(formData.get("data_leitura")),
    km: num(formData.get("km")),
    horas: num(formData.get("horas")),
    observacao: str(formData.get("observacao")),
    correcao: true,
  };
  if (!payload.data_leitura) return { error: "Informe a data da leitura." };
  if (payload.km === null && payload.horas === null) return { error: "Informe pelo menos o KM ou o horímetro." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("measurements")
    .update({ ...payload, data_leitura: payload.data_leitura })
    .eq("id", measurementId)
    .eq("vehicle_id", vehicleId);
  if (error) return { error: `Não foi possível corrigir a medição: ${error.message}` };

  revalidatePath(`/veiculos/detalhe?id=${vehicleId}`);
  revalidatePath("/veiculos");
  revalidatePath("/");
  return { id: vehicleId };
}

export async function deleteMeasurement(
  vehicleId: string,
  measurementId: string,
  formData: FormData,
): Promise<ActionResult> {
  const acesso = await exigirAdmin();
  if (acesso) return { error: acesso };


  const supabase = await createClient();
  const { error } = await supabase.from("measurements").delete().eq("id", measurementId).eq("vehicle_id", vehicleId);
  if (error) return { error: `Não foi possível excluir a medição: ${error.message}` };

  revalidatePath(`/veiculos/detalhe?id=${vehicleId}`);
  revalidatePath("/veiculos");
  revalidatePath("/");
  return { id: vehicleId };
}
