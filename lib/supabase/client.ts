import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/types";

/** Cliente do Supabase para o navegador. Só a chave anon; os dados são protegidos pelo RLS. */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
