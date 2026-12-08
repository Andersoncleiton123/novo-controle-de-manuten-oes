import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/types";

let cliente: ReturnType<typeof createBrowserClient<Database>> | null = null;

// Um único cliente por aba (mantém a sessão e evita várias conexões).
export function createClient() {
  if (!cliente) {
    cliente = createBrowserClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return cliente;
}
