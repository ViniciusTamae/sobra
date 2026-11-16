import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MonthPicker } from "@/components/MonthPicker";
import { ChaveDoMes } from "@/components/ChaveDoMes";
import { NumeroAnimado } from "@/components/NumeroAnimado";
import { BarraELegenda } from "@/components/mes/BarraELegenda";
import { ReservaBloco } from "@/components/mes/ReservaBloco";
import { SobraPorMes } from "@/components/mes/SobraPorMes";
import { DicaDoMes } from "@/components/mes/DicaDoMes";
import { NasContas } from "@/components/mes/NasContas";
import { ProximosMeses } from "@/components/mes/ProximosMeses";
import { lerPlanejamento } from "@/lib/planejamento-tela";
import { gastosDaContaPorBanco, linhasDasContas } from "@/lib/contas";
import { saldosDasContas } from "@/lib/sync";
import { listarTransacoes } from "@/lib/transacoes";
import { dataCurta, hojeSP, nomeMes, reaisInteiros, valor } from "@/lib/format";
import { descricaoCurta } from "@/lib/padrao";
import { mesesComDados } from "@/lib/transacoes";
import { resumoParaTela } from "@/lib/resumo";
import { filtroTransacoes } from "@/lib/transacoes";

export const metadata: Metadata = { title: "Mês · Sobra" };

function Variacao({ pct, mesAnterior }: { pct: number | null; mesAnterior: string }) {
  if (pct === null) return null;
  const cor = pct >= 0 ? "text-positivo" : "text-estouro";
  return (
    <>
      {" · "}
      <strong className={`surgir-depois ${cor}`}>
        {pct >= 0 ? "+" : "−"}
        {Math.abs(pct)}% que {nomeMes(mesAnterior, true)}
      </strong>
    </>
  );
}

async function Conteudo({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const meses = await mesesComDados();
  const pedido = filtroTransacoes.shape.mes.safeParse(sp.mes);
  const mes = pedido.success ? pedido.data : hojeSP().slice(0, 7); // sempre abre no mês de hoje (São Paulo)
  const hoje = hojeSP();
  const ehMesDeHoje = mes === hoje.slice(0, 7);
  const [r, saldos, doMes, plano] = await Promise.all([
    resumoParaTela(mes),
    saldosDasContas(),
    listarTransacoes({ mes }),
    ehMesDeHoje ? lerPlanejamento(hoje) : Promise.resolve(null),
  ]);
  const contas = linhasDasContas(saldos, gastosDaContaPorBanco(doMes, mes));
  const { entrouCentavos, saiuCentavos, sobrouCentavos } = r.totais;
  const faltou = sobrouCentavos < 0;

  const cabecalho = (
    <div className="mb-6 flex items-center justify-between">
      <MonthPicker mes={mes} meses={meses} />
      <Link href="/importar" className="hidden min-h-11 items-center rounded-campo bg-texto px-5 text-[15px] font-bold text-fundo min-[760px]:inline-flex">
        Importar extrato
      </Link>
    </div>
  );

  if (!r.temDados) {
    return (
      <>
        {cabecalho}
        <section className="max-w-md">
          <h1 className="text-[22px] font-bold">Nada em {nomeMes(mes, true)} ainda</h1>
          <p className="mt-3 text-apagado">Importe a fatura do cartão e o extrato da conta para ver quanto sobrou e para onde foi o dinheiro.</p>
          <Link href="/importar" className="mt-6 inline-flex min-h-12 items-center rounded-campo bg-cta px-6 font-extrabold text-cta-texto">
            Importar extrato
          </Link>
        </section>
      </>
    );
  }

  return (
    <>
      {cabecalho}
      <div className="flex flex-wrap gap-x-12 gap-y-8">
        {/* Coluna esquerda (3/5): sobra, barra e legenda */}
        <section aria-labelledby="sobra" className="min-w-0 flex-[3_1_420px]">
          <h1 id="sobra" className="flex items-center gap-3 text-[16px] text-apagado">
            {faltou ? "Faltou este mês" : "Sobrou este mês"}
            {r.provisorio && (
              <span title="A fatura deste mês ainda está aberta" className="rounded-[4px] border border-apagado px-1.5 py-0.5 text-[11px] font-extrabold tracking-[0.1em]">
                PROVISÓRIO
              </span>
            )}
          </h1>
          <p className={`num-grande mt-2 text-[76px] min-[760px]:text-[104px] ${faltou ? "text-estouro" : ""}`}>
            <NumeroAnimado valor={sobrouCentavos} formato="reaisInteiros" />
          </p>
          <p className="mt-3 text-[15px] text-apagado">
            {entrouCentavos > 0 ? (
              <>de {reaisInteiros(entrouCentavos)} que entraram</>
            ) : (
              <>
                nada entrou na conta ·{" "}
                <Link href="/importar" className="font-semibold text-texto underline underline-offset-2">importe o extrato da conta</Link>
              </>
            )}
            <span className="hidden min-[760px]:inline"> · saíram {reaisInteiros(saiuCentavos)}</span>
            <Variacao pct={r.variacaoSobraPct} mesAnterior={r.mesAnterior} />
          </p>

          <BarraELegenda
            rotulo={`Para onde foi o dinheiro: ${r.legenda.map((f) => `${f.nome} ${reaisInteiros(f.centavos)}`).join(", ")}`}
            fatias={r.legenda.map((f) => ({ chave: `${f.categoriaId}-${f.nome}`, nome: f.nome, cor: f.cor, centavos: f.centavos }))}
          />
        </section>

        {/* Coluna direita (2/5): reserva e dica (Parte 4) */}
        <div className="min-w-0 flex-[2_1_300px] border-t border-linha pt-8 min-[760px]:border-0 min-[760px]:pt-0">
          <ReservaBloco reserva={r.reserva} mesesReserva={r.mesesReserva} baseData={r.reservaBaseData} movimento={r.movimentoReservaCentavos} />
          <NasContas linhas={contas.linhas} totalCentavos={contas.totalCentavos} mostrarSaldo={ehMesDeHoje} mes={mes} hoje={hoje} />
          <DicaDoMes key={mes} mes={mes} />
        </div>
      </div>

      {/* Embaixo: histórico (esquerda) e maiores gastos (direita) */}
      <div className="mt-10 flex flex-wrap gap-x-12 gap-y-10 border-t border-linha pt-8">
        <div className="min-w-0 flex-[3_1_420px]">
          <SobraPorMes pontos={r.historico} mesAtual={mes} />
        </div>
        <div className="hidden min-w-0 flex-[2_1_300px] min-[760px]:block">
          {r.maioresGastos.length > 0 && (
            <section aria-labelledby="maiores">
              <h2 id="maiores" className="text-[17px] font-bold">Maiores gastos</h2>
              <ul className="mt-3">
                {r.maioresGastos.map((g, i) => (
                  <li key={i} className="flex items-center gap-3 border-b border-linha py-3 text-[15px]">
                    <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: g.cor }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate" title={g.descricao}>{descricaoCurta(g.descricao)}</span>
                    <span className="valor text-[13px] text-apagado">{dataCurta(g.data)}</span>
                    <span className="valor w-[88px] text-right font-bold">{valor(g.centavos)}</span>
                  </li>
                ))}
              </ul>
              <Link href={`/gastos?mes=${mes}`} className="mt-3 inline-flex min-h-11 items-center text-[14px] font-semibold underline underline-offset-4">
                Ver todos os gastos
              </Link>
            </section>
          )}
        </div>
      </div>

      {plano && <ProximosMeses p={plano} hoje={hoje} />}
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-apagado">Carregando o mês…</p>}>
      <ChaveDoMes searchParams={searchParams}>
        <Conteudo searchParams={searchParams as Promise<{ mes?: string }>} />
      </ChaveDoMes>
    </Suspense>
  );
}
