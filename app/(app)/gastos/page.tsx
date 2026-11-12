import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MonthPicker } from "@/components/MonthPicker";
import { SegmentedBar } from "@/components/SegmentedBar";
import { FiltrosGastos } from "@/components/gastos/FiltrosGastos";
import { ListaDeGastos } from "@/components/gastos/ListaDeGastos";
import { NovoGasto } from "@/components/gastos/NovoGasto";
import { hojeSP, plural, reais, reaisInteiros } from "@/lib/format";
import {
  aplicarFiltro,
  filtroTransacoes,
  listarCategorias,
  listarContas,
  listarTransacoes,
  mesesComDados,
  resumirFiltro,
} from "@/lib/transacoes";

export const metadata: Metadata = { title: "Gastos · Sobra" };

type Params = { mes?: string; categoria?: string; busca?: string };

async function Conteudo({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const [meses, categorias, contas] = await Promise.all([mesesComDados(), listarCategorias(), listarContas()]);

  // Mês pedido (se válido), senão o mais recente com dados, senão o atual.
  const pedido = filtroTransacoes.shape.mes.safeParse(sp.mes);
  const mes = pedido.success ? pedido.data : (meses[0] ?? hojeSP().slice(0, 7));
  const filtro = filtroTransacoes.safeParse({ mes, categoria: sp.categoria || undefined, busca: sp.busca || undefined });
  const f = filtro.success ? filtro.data : { mes };

  const doMes = await listarTransacoes({ mes });
  const lista = aplicarFiltro(doMes, f);
  const resumo = resumirFiltro(lista);
  const semCategoria = doMes.filter((t) => t.categoriaId === null && !t.ignorarNoTotal).length;

  // Chips: categorias que aparecem no mês, da que mais gastou para a que menos.
  const chips = resumirFiltro(doMes)
    .porCategoria.filter((c) => c.categoriaId !== null)
    .map((c) => ({ valor: String(c.categoriaId), nome: c.nome, cor: c.cor }));
  if (semCategoria > 0) chips.push({ valor: "sem", nome: "Sem categoria", cor: "" });

  const maiorCat = resumo.porCategoria[0];
  const pct = maiorCat && resumo.totalGastosCentavos > 0 ? Math.round((maiorCat.centavos / resumo.totalGastosCentavos) * 100) : 0;
  const opcoes = (xs: { id: number; nome: string }[]) => xs.map(({ id, nome }) => ({ id, nome }));

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-1 items-baseline justify-between gap-5 min-[760px]:flex-none min-[760px]:justify-start">
          <h1 className="num-grande text-[40px] min-[760px]:text-[48px]">Gastos</h1>
          <MonthPicker mes={mes} meses={meses} />
        </div>
        <div className="hidden gap-3 min-[760px]:flex">
          <Link href="/importar" className="inline-flex min-h-11 items-center rounded-campo border-[1.5px] border-texto px-5 text-[15px] font-semibold">
            Importar extrato
          </Link>
          <NovoGasto categorias={opcoes(categorias)} contas={opcoes(contas)} variante="cabecalho" />
        </div>
      </header>

      <div className="mt-6">
        <FiltrosGastos chips={chips} categoria={sp.categoria} busca={sp.busca} />
      </div>

      <div className="mt-6 flex flex-wrap gap-x-12 gap-y-6">
        <div className="min-w-0 flex-[3_1_520px]">
          {/* Celular: total do filtro + aviso de sem categoria */}
          <div className="min-[1000px]:hidden">
            <p className="flex items-baseline justify-between text-[16px]">
              <span className="text-apagado">{plural(resumo.quantidadeGastos, "gasto")}</span>
              <strong className="valor text-[19px]">{reaisInteiros(resumo.totalGastosCentavos)} saíram</strong>
            </p>
            {semCategoria > 0 && sp.categoria !== "sem" && (
              <Link href={`/gastos?mes=${mes}&categoria=sem`} className="mt-4 flex items-center gap-3 rounded-painel bg-revisar px-4 py-4 text-[15px] font-semibold">
                <span className="rounded-[4px] bg-texto px-2 py-0.5 text-[12px] font-extrabold tracking-[0.1em] text-fundo">REVISAR</span>
                <span className="flex-1">{plural(semCategoria, "gasto sem categoria", "gastos sem categoria")}</span>
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
          <ListaDeGastos transacoes={lista} />
        </div>

        {/* Computador: painel com total, barra e "Para revisar" */}
        <aside className="hidden min-w-0 flex-[2_1_300px] min-[1000px]:block" aria-label="Resumo do filtro">
          <p className="text-[14px] text-apagado">Neste filtro · {plural(resumo.quantidadeGastos, "gasto")}</p>
          <p className="num-grande mt-2 text-[56px]">{reaisInteiros(resumo.totalGastosCentavos)}</p>
          <div className="mt-4">
            <SegmentedBar
              rotulo="Gastos por categoria"
              partes={resumo.porCategoria.map((c) => ({ chave: String(c.categoriaId), cor: c.cor, valor: c.centavos, nome: c.nome }))}
            />
          </div>
          {maiorCat && resumo.maiorGasto && (
            <p className="mt-3 text-[13px] text-apagado">
              Maior categoria: {maiorCat.nome} ({pct}%) · Maior gasto: {resumo.maiorGasto.descricao}, {reais(resumo.maiorGasto.centavos)}
            </p>
          )}
          <div className="mt-6 border-t border-linha pt-6">
            <section className="rounded-painel bg-revisar p-5" aria-labelledby="revisar">
              <div className="flex items-center justify-between">
                <h2 id="revisar" className="text-[17px] font-bold">Para revisar</h2>
                <span className="grid size-7 place-items-center rounded-full bg-texto text-[13px] font-bold text-fundo">{semCategoria}</span>
              </div>
              <p className="mt-1 text-[13px] text-apagado">
                {semCategoria > 0 ? (
                  <>
                    {plural(semCategoria, "gasto ficou", "gastos ficaram")} sem categoria.{" "}
                    <Link href={`/gastos?mes=${mes}&categoria=sem`} className="font-semibold text-texto underline underline-offset-2">Ver</Link>
                    . Escolher a categoria com um clique chega na próxima etapa.
                  </>
                ) : (
                  "Tudo categorizado neste mês."
                )}
              </p>
            </section>
          </div>
        </aside>
      </div>

      <NovoGasto categorias={opcoes(categorias)} contas={opcoes(contas)} variante="flutuante" />
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/gastos">) {
  return (
    <Suspense fallback={<h1 className="num-grande text-[40px] min-[760px]:text-[48px]">Gastos</h1>}>
      <Conteudo searchParams={searchParams as Promise<Params>} />
    </Suspense>
  );
}
