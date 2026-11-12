import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { Importador } from "@/components/importar/Importador";
import { listarCategorias, ultimasImportacoes } from "@/lib/transacoes";
import { dataCurta, plural } from "@/lib/format";

export const metadata: Metadata = { title: "Importar · Sobra" };

async function UltimasImportacoes() {
  const lista = await ultimasImportacoes(5);
  if (lista.length === 0) return null;
  return (
    <section aria-labelledby="ultimas">
      <div className="flex justify-between border-b-[1.5px] border-texto pb-2 text-[12px] font-extrabold tracking-[0.08em]">
        <h2 id="ultimas">ÚLTIMAS IMPORTAÇÕES</h2>
        <span>NOVOS</span>
      </div>
      <ul>
        {lista.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-4 border-b border-linha py-3">
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold">{i.arquivo}</p>
              <p className="text-[12px] text-apagado">
                {dataCurta(i.criadoEm.slice(0, 10))} · {i.contaTipo === "cartao" ? "fatura do cartão" : "extrato da conta"}
              </p>
            </div>
            <span className="valor text-[14px] font-bold" title={plural(i.linhasNovas, "transação nova", "transações novas")}>
              +{i.linhasNovas}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Conteudo() {
  await connection();
  const categorias = await listarCategorias();
  return (
    <Importador
      categorias={categorias.map(({ id, nome, cor }) => ({ id, nome, cor }))}
      historico={
        <Suspense>
          <UltimasImportacoes />
        </Suspense>
      }
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<h1 className="num-grande text-[40px] min-[760px]:text-[48px]">Importar</h1>}>
      <Conteudo />
    </Suspense>
  );
}
