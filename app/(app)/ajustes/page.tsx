import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyTab } from "@/components/EmptyTab";
import { SairButton } from "@/components/SairButton";
import { createClient } from "@/lib/supabase/server";

async function EmailLogado() {
  await connection(); // sessão é dado do pedido: nunca entra no pré-render
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return <span className="[overflow-wrap:anywhere]">{user?.email}</span>;
}

export default function Page() {
  return (
    <>
      <EmptyTab titulo="Ajustes" texto="Meta da reserva, categorias, regras e aparência ficam aqui." />

      <section className="mt-10 border-t border-linha pt-6" aria-labelledby="conta">
        <h2 id="conta" className="text-[17px] font-bold">
          Conta
        </h2>
        <div className="mt-3 flex items-center justify-between gap-4">
          <p className="min-w-0 text-apagado">
            Entrou como{" "}
            <Suspense fallback="…">
              <EmailLogado />
            </Suspense>
          </p>
          <SairButton className="shrink-0 rounded-campo border-[1.5px] border-texto px-5 text-[15px] font-semibold" />
        </div>
      </section>
    </>
  );
}
