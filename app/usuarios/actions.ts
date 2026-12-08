import { revalidatePath } from "@/lib/pagina";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin, getUsuarioAtual, PERFIS, type Perfil } from "@/lib/auth";

type ActionResult = { error?: string };

export async function atualizarUsuario(userId: string, formData: FormData): Promise<ActionResult> {
  const erro = await exigirAdmin();
  if (erro) return { error: erro };

  const atual = await getUsuarioAtual();
  const valor = String(formData.get("perfil") ?? "");
  const perfil = (PERFIS.some((p) => p.valor === valor) ? valor : "operacional") as Perfil;
  const aprovado = formData.get("aprovado") === "on";
  const ativo = formData.get("ativo") === "on";
  if (atual?.id === userId && (perfil !== "admin" || !aprovado || !ativo)) {
    return { error: "Você não pode remover o seu próprio acesso de administrador." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ perfil, aprovado, ativo }).eq("id", userId);
  if (error) return { error: `Não foi possível salvar: ${error.message}` };

  revalidatePath("/usuarios");
  return {};
}
