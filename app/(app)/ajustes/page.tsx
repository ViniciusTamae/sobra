import type { Metadata } from "next";
import { ChaveDoMes } from "@/components/ChaveDoMes";
import { Suspense } from "react";
import { connection } from "next/server";
import { SairButton } from "@/components/SairButton";
import { Aparencia } from "@/components/ajustes/Aparencia";
import { Categorias } from "@/components/ajustes/Categorias";
import { Importacoes } from "@/components/ajustes/Importacoes";
import { MetaReserva } from "@/components/ajustes/MetaReserva";
import { Regras } from "@/components/ajustes/Regras";
import { GastosFixos } from "@/components/ajustes/GastosFixos";
import { listarFixos } from "@/lib/fixos";
import { createClient } from "@/lib/supabase/server";
import { CORES, listarCategoriasCompletas } from "@/lib/categorias";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { listarRegras } from "@/lib/regras";
import { resumoParaTela } from "@/lib/resumo";
import { filtroTransacoes, ultimasImportacoes } from "@/lib/transacoes";
import { hojeSP } from "@/lib/format";

export const metadata: Metadata = { title: "Ajustes · Sobra" };

async function EmailLogado() {
  await connection(); // sessão é dado do pedido: nunca entra no pré-render
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return <span className="[overflow-wrap:anywhere]">{user?.email}</span>;
}

function Titulo() {
  return <h1 className="num-grande text-[40px] min-[760px]:text-[48px]">Ajustes</h1>;
}

async function Conteudo({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await connection();
  const pedido = filtroTransacoes.shape.mes.safeParse((await searchParams).mes);
  const mes = pedido.success ? pedido.data : hojeSP().slice(0, 7); // orçamento do mês de hoje
  const [categorias, resumo, cfg, regras, importacoes, fixos] = await Promise.all([
    listarCategoriasCompletas(),
    resumoParaTela(mes),
    lerConfiguracoes(),
    listarRegras(),
    ultimasImportacoes(1000),
    listarFixos(),
  ]);
  const gasto = new Map(resumo.porCategoria.map((f) => [f.categoriaId, f.centavos]));
  const linhas = categorias.map((c) => ({ ...c, gastoMesCentavos: gasto.get(c.id) ?? 0 }));

  return (
    <>
      <Titulo />
      {/* Uma instância de cada bloco. Celular: na ordem do HTML. Computador: categorias à esquerda, o resto à direita. */}
      <div className="mt-8 grid gap-8 min-[760px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] min-[760px]:grid-rows-[auto_auto_auto_1fr] min-[760px]:items-start min-[760px]:gap-x-12">
        <div className="min-w-0 min-[760px]:col-start-2 min-[760px]:row-start-1">
          <MetaReserva
            metaCentavos={resumo.reserva.metaCentavos}
            fixoMedioCentavos={resumo.reserva.fixoMedioCentavos}
            meses={cfg.mesesReserva}
            guardadoCentavos={cfg.reservaAtualCentavos}
            baseData={cfg.reservaBaseData}
            movimento={cfg.movimentoReservaCentavos}
          />
        </div>
        <div className="min-w-0 min-[760px]:col-start-1 min-[760px]:row-span-4 min-[760px]:row-start-1">
          <Categorias key={categorias.map((c) => `${c.id}:${c.tipo}`).join()} categorias={linhas} mes={mes} cores={CORES} />
        </div>
        <div className="min-w-0 min-[760px]:col-start-2 min-[760px]:row-start-2">
          <Regras regras={regras} />
          <GastosFixos fixos={fixos} />
        </div>
        <div className="min-w-0 min-[760px]:col-start-2 min-[760px]:row-start-4">
          <Outros importacoes={importacoes} />
        </div>
        <div className="min-w-0 min-[760px]:col-start-2 min-[760px]:row-start-3">
          <Aparencia />
        </div>
      </div>

      <section className="mt-10 border-t border-linha pt-6" aria-labelledby="conta">
        <h2 id="conta" className="text-[17px] font-bold">Conta</h2>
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

function Outros({ importacoes }: { importacoes: Awaited<ReturnType<typeof ultimasImportacoes>> }) {
  return (
    <div>
      <Importacoes importacoes={importacoes} />
      <a href="/api/exportar" download className="flex w-full items-center justify-between border-b border-linha py-4">
        <span className="text-[16px] font-bold">Exportar meus dados (CSV)</span>
        <span aria-hidden="true" className="text-[20px]">→</span>
      </a>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/ajustes">) {
  return (
    <Suspense fallback={<Titulo />}>
      <ChaveDoMes searchParams={searchParams}>
        <Conteudo searchParams={searchParams as Promise<{ mes?: string }>} />
      </ChaveDoMes>
    </Suspense>
  );
}
