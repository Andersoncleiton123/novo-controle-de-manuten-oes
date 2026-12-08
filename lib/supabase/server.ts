import { createClient as createBrowser } from "@/lib/supabase/client";

// Com a hospedagem estática não há servidor de aplicação: as consultas rodam no navegador,
// com a sessão do usuário logado. As regras de acesso por perfil ficam no banco (RLS).
// Mantido com o mesmo nome para as telas existentes (await createClient()).
export async function createClient() {
  return createBrowser();
}
