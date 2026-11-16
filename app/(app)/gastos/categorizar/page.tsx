import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { CategorizarEmLote } from "@/components/gastos/CategorizarEmLote";
import { gruposPendentes, listarCategorias } from "@/lib/transacoes";

export const metadata: Metadata = { title: "Categorizar em lote · Sobra" };

function Titulo() {
  return (
    <header>
      <Link href="/gastos" className="inline-flex min-h-11 items-center text-[15px] font-semibold">
        ← Gastos
      </Link>
      <h1 className="num-grande mt-1 text-[36px] min-[760px]:text-[48px]">Categorizar em lote</h1>
    </header>
  );
}

async function Conteudo() {
  await connection(); // dados do banco: sempre na hora do pedido
  const [grupos, categorias] = await Promise.all([gruposPendentes(), listarCategorias()]);
  return (
    <div className="mt-6 max-w-[760px]">
      <CategorizarEmLote grupos={grupos} categorias={categorias.map(({ id, nome, cor }) => ({ id, nome, cor }))} />
    </div>
  );
}

export default function Page() {
  return (
    <>
      <Titulo />
      <Suspense fallback={<p className="mt-6 text-apagado">Juntando os gastos sem categoria…</p>}>
        <Conteudo />
      </Suspense>
    </>
  );
}
