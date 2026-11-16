import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ConferirDuplicados } from "@/components/gastos/ConferirDuplicados";
import { listarDuplicados } from "@/lib/duplicados-db";

export const metadata: Metadata = { title: "Conferir duplicados · Sobra" };

async function Conteudo() {
  await connection(); // dados do banco: sempre na hora do pedido
  return <ConferirDuplicados grupos={await listarDuplicados()} />;
}

export default function Page() {
  return (
    <>
      <header>
        <Link href="/gastos" className="inline-flex min-h-11 items-center text-[15px] font-semibold">
          ← Gastos
        </Link>
        <h1 className="num-grande mt-1 text-[36px] min-[760px]:text-[48px]">Conferir duplicados</h1>
      </header>
      <div className="mt-6 max-w-[760px]">
        <Suspense fallback={<p className="text-apagado">Procurando lançamentos repetidos…</p>}>
          <Conteudo />
        </Suspense>
      </div>
    </>
  );
}
