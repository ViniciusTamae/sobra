import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MonthPicker } from "@/components/MonthPicker";
import { SegmentedBar } from "@/components/SegmentedBar";
import { FiltrosGastos } from "@/components/gastos/FiltrosGastos";
import { ListaDeGastos } from "@/components/gastos/ListaDeGastos";
import { NovoGasto } from "@/components/gastos/NovoGasto";
import { ParaRevisar } from "@/components/gastos/ParaRevisar";
import { dataCurta, hojeSP, plural, reais, reaisInteiros } from "@/lib/format";
import { faturaDoMes, type FaturaDoMes } from "@/lib/resumo";
import { descricaoCurta } from "@/lib/padrao";
import { filtrarVisao, resumirExtrato, VISOES, type FiltroConta, type Visao } from "@/lib/visoes";
import {
  aplicarFiltro,
  filtroTransacoes,
  listarCategorias,
  listarContas,
  listarTransacoes,
  mesesComDados,
  resumirFiltro,
  type Transacao,
} from "@/lib/transacoes";

export const metadata: Metadata = { title: "Gastos · Sobra" };

type Params = { mes?: string; categoria?: string; busca?: string; ver?: string; conta?: string };

const ROTULO_VISAO: Record<Visao, string> = { gastos: "Gastos", entradas: "Entradas", extrato: "Extrato da conta" };
const SEM_CATEGORIA_COR = "repeating-linear-gradient(135deg, var(--muted) 0 3px, var(--empty) 3px 6px)";

function urlCom(base: Params, mudar: Partial<Params>) {
  const p = new URLSearchParams();
  const tudo = { ...base, ...mudar };
  for (const [k, v] of Object.entries(tudo)) if (v) p.set(k, v);
  return `/gastos?${p.toString()}`;
}

/** Seletor das visões (links: funciona sem JavaScript e fica na URL). */
function SeletorVisao({ atual, mes }: { atual: Visao; mes: string }) {
  return (
    <nav aria-label="Visão" className="grid grid-cols-3 gap-1 rounded-campo bg-campo p-1 min-[760px]:inline-grid min-[760px]:w-auto">
      {VISOES.map((v) => (
        <Link
          key={v}
          href={urlCom({ mes }, { ver: v === "gastos" ? undefined : v })}
          aria-current={atual === v ? "page" : undefined}
          aria-label={ROTULO_VISAO[v]}
          className={`flex min-h-11 items-center justify-center rounded-[6px] px-3 text-center text-[14px] font-semibold whitespace-nowrap min-[760px]:px-4 ${
            atual === v ? "bg-texto text-fundo" : ""
          }`}
        >
          {v === "extrato" ? (
            <>
              <span className="min-[760px]:hidden">Extrato</span>
              <span className="hidden min-[760px]:inline">{ROTULO_VISAO[v]}</span>
            </>
          ) : (
            ROTULO_VISAO[v]
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Tudo · Cartão · Conta (só na visão Gastos). */
function SeletorConta({ atual, sp, mes }: { atual?: FiltroConta; sp: Params; mes: string }) {
  const opcoes: [FiltroConta | undefined, string][] = [
    [undefined, "Tudo"],
    ["cartao", "Cartão"],
    ["conta", "Conta"],
  ];
  return (
    <nav aria-label="Conta" className="flex gap-2">
      {opcoes.map(([c, rotulo]) => (
        <Link
          key={rotulo}
          href={urlCom({ mes, busca: sp.busca }, { conta: c })}
          aria-current={atual === c ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-[14px] font-semibold min-[1000px]:min-h-9 ${
            atual === c ? "border-texto bg-texto text-fundo" : "border-linha"
          }`}
        >
          {rotulo}
        </Link>
      ))}
    </nav>
  );
}

/** Entradas por categoria (para a barra do painel). */
function entradasPorCategoria(lista: Transacao[]) {
  const m = new Map<number | null, { categoriaId: number | null; nome: string; cor: string; centavos: number }>();
  for (const t of lista) {
    const atual = m.get(t.categoriaId) ?? { categoriaId: t.categoriaId, nome: t.categoriaNome ?? "Sem categoria", cor: t.categoriaCor ?? SEM_CATEGORIA_COR, centavos: 0 };
    atual.centavos += t.valorCentavos;
    m.set(t.categoriaId, atual);
  }
  return [...m.values()].sort((a, b) => b.centavos - a.centavos);
}

/** Quanto saiu num grupo: gastos menos estornos (positivo). */
const saiu = (xs: Transacao[]) => -xs.reduce((s, t) => s + t.valorCentavos, 0);

function periodo(xs: Transacao[]) {
  const datas = xs.map((t) => t.data).sort();
  if (datas.length === 0) return "";
  const [a, b] = [datas[0], datas[datas.length - 1]];
  return a === b ? `em ${dataCurta(a)}` : `de ${dataCurta(a)} a ${dataCurta(b)}`;
}

/** Bloco da lista (Cartão ou Conta), com título, período e total próprios. */
function SecaoGastos({
  id,
  titulo,
  detalhe,
  total,
  children,
}: {
  id: string;
  titulo: string;
  detalhe: string;
  total: number;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-8 first:mt-2">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 rounded-painel bg-campo px-4 py-3">
        <div className="min-w-0">
          <h2 id={id} className="text-[17px] font-bold">{titulo}</h2>
          <p className="text-[13px] text-apagado">{detalhe}</p>
        </div>
        <p className="valor text-[17px] font-bold">{reais(total)}</p>
      </div>
      {children}
    </section>
  );
}

function detalheCartao(xs: Transacao[], fatura: FaturaDoMes) {
  const compras = `compras ${periodo(xs)}`;
  if (!fatura) return compras;
  return `Fatura que vence em ${dataCurta(fatura.vencimento)}${fatura.aberta ? " (ainda aberta)" : ""} · ${compras}`;
}

function LinhaResumo({ rotulo, centavos, sinal, cor }: { rotulo: string; centavos: number; sinal: "+" | "−"; cor?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-linha py-2.5 text-[15px]">
      <dt className="text-apagado">{rotulo}</dt>
      <dd className={`valor font-bold ${cor ?? ""}`}>
        {centavos === 0 ? "—" : `${sinal} ${reais(centavos)}`}
      </dd>
    </div>
  );
}

async function Conteudo({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const [meses, categorias, contas] = await Promise.all([mesesComDados(), listarCategorias(), listarContas()]);

  // Mês pedido (se válido), senão o mais recente com dados, senão o atual.
  const pedido = filtroTransacoes.shape.mes.safeParse(sp.mes);
  const mes = pedido.success ? pedido.data : (meses[0] ?? hojeSP().slice(0, 7));
  const filtro = filtroTransacoes.safeParse({ mes, categoria: sp.categoria || undefined, busca: sp.busca || undefined });
  const f = filtro.success ? filtro.data : { mes };
  const visao: Visao = VISOES.includes(sp.ver as Visao) ? (sp.ver as Visao) : "gastos";
  const conta: FiltroConta | undefined = visao === "gastos" && (sp.conta === "cartao" || sp.conta === "conta") ? sp.conta : undefined;

  const [doMes, fatura] = await Promise.all([listarTransacoes({ mes }), faturaDoMes(mes)]);
  const daVisao = filtrarVisao(doMes, visao, conta);
  const lista = aplicarFiltro(daVisao, f);
  const opcoesCategoria = categorias.map(({ id, nome, cor }) => ({ id, nome, cor }));
  const opcoes = (xs: { id: number; nome: string }[]) => xs.map(({ id, nome }) => ({ id, nome }));

  // "Para revisar": só o que é da visão (gastos sem categoria; nas entradas, entradas sem categoria).
  const pendentes = visao === "extrato" ? [] : daVisao.filter((t) => t.categoriaId === null && !t.ignorarNoTotal);
  const semCategoria = pendentes.length;

  // Chips: categorias desta visão, da maior para a menor.
  const porCategoriaVisao = visao === "entradas" ? entradasPorCategoria(daVisao) : resumirFiltro(daVisao).porCategoria;
  const chips = porCategoriaVisao.filter((c) => c.categoriaId !== null).map((c) => ({ valor: String(c.categoriaId), nome: c.nome, cor: c.cor }));
  if (semCategoria > 0) chips.push({ valor: "sem", nome: "Sem categoria", cor: "" });

  const resumo = resumirFiltro(lista);
  const doCartao = visao === "gastos" ? lista.filter((t) => t.contaTipo === "cartao") : [];
  const daConta = visao === "gastos" ? lista.filter((t) => t.contaTipo === "conta") : [];
  const separar = visao === "gastos";
  const maiorCat = resumo.porCategoria[0];
  const pct = maiorCat && resumo.totalGastosCentavos > 0 ? Math.round((maiorCat.centavos / resumo.totalGastosCentavos) * 100) : 0;
  const entradas = entradasPorCategoria(lista);
  const totalEntradas = entradas.reduce((s, c) => s + c.centavos, 0);
  const extrato = resumirExtrato(lista);
  const nomeConta = conta === "cartao" ? " no cartão" : conta === "conta" ? " na conta" : "";

  const linhaCelular =
    visao === "gastos" ? (
      <>
        <span className="text-apagado">{plural(resumo.quantidadeGastos, "gasto")}{nomeConta}</span>
        <strong className="valor text-[19px]">{reaisInteiros(saiu(lista))} saíram</strong>
      </>
    ) : visao === "entradas" ? (
      <>
        <span className="text-apagado">{plural(lista.length, "entrada")}</span>
        <strong className="valor text-[19px] text-positivo">{reaisInteiros(totalEntradas)} entraram</strong>
      </>
    ) : (
      <>
        <span className="text-apagado">{plural(lista.length, "movimento")} na conta</span>
        <strong className={`valor text-[19px] ${extrato.saldoCentavos < 0 ? "text-estouro" : "text-positivo"}`}>
          {extrato.saldoCentavos < 0 ? "−" : "+"}
          {reaisInteiros(extrato.saldoCentavos)} no saldo
        </strong>
      </>
    );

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

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <SeletorVisao atual={visao} mes={mes} />
        {visao === "gastos" && <SeletorConta atual={conta} sp={sp} mes={mes} />}
      </div>

      <div className="mt-4">
        <FiltrosGastos chips={chips} categoria={sp.categoria} busca={sp.busca} />
      </div>

      <div className="mt-6 flex flex-wrap gap-x-12 gap-y-6">
        <div className="min-w-0 flex-[3_1_520px]">
          {/* Celular: total da visão + aviso de sem categoria */}
          <div className="min-[1000px]:hidden">
            <p className="flex items-baseline justify-between gap-3 text-[16px]">{linhaCelular}</p>
            {semCategoria > 0 && sp.categoria !== "sem" && (
              <Link href={urlCom({ mes, ver: sp.ver, conta: sp.conta }, { categoria: "sem" })} className="mt-4 flex items-center gap-3 rounded-painel bg-revisar px-4 py-4 text-[15px] font-semibold">
                <span className="rounded-[4px] bg-texto px-2 py-0.5 text-[12px] font-extrabold tracking-[0.1em] text-fundo">REVISAR</span>
                <span className="flex-1">
                  {plural(semCategoria, visao === "entradas" ? "entrada sem categoria" : "gasto sem categoria", visao === "entradas" ? "entradas sem categoria" : "gastos sem categoria")}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
          {separar ? (
            <>
              {/* Celular: de onde veio cada parte do total */}
              {!conta && doCartao.length > 0 && daConta.length > 0 && (
                <p className="mt-2 text-[14px] text-apagado min-[1000px]:hidden">
                  cartão {reaisInteiros(saiu(doCartao))} + conta {reaisInteiros(saiu(daConta))}
                </p>
              )}
              {doCartao.length > 0 && (
                <SecaoGastos id="secao-cartao" titulo="Cartão de crédito" detalhe={detalheCartao(doCartao, fatura)} total={saiu(doCartao)}>
                  <ListaDeGastos transacoes={doCartao} categorias={opcoesCategoria} />
                </SecaoGastos>
              )}
              {daConta.length > 0 && (
                <SecaoGastos id="secao-conta" titulo="Conta · débito, Pix e dinheiro" detalhe={`movimentos ${periodo(daConta)}`} total={saiu(daConta)}>
                  <ListaDeGastos transacoes={daConta} categorias={opcoesCategoria} />
                </SecaoGastos>
              )}
              {lista.length === 0 && <ListaDeGastos transacoes={[]} categorias={opcoesCategoria} />}
            </>
          ) : (
            <ListaDeGastos transacoes={lista} categorias={opcoesCategoria} vazio={visao === "entradas" ? "Nenhuma entrada aqui." : "Nenhum movimento da conta neste mês. Importe o extrato da conta."} />
          )}
        </div>

        {/* Computador: painel da visão */}
        <aside className="hidden min-w-0 flex-[2_1_300px] min-[1000px]:block min-[1000px]:max-w-[400px]" aria-label="Resumo do filtro">
          {visao === "gastos" && (
            <>
              <p className="text-[14px] text-apagado">Saíram neste filtro · {plural(resumo.quantidadeGastos, "gasto")}{nomeConta}</p>
              <p className="num-grande mt-2 text-[56px]">{reaisInteiros(saiu(lista))}</p>
              {!conta && doCartao.length > 0 && daConta.length > 0 && (
                <dl className="mt-3 mb-1">
                  <LinhaResumo rotulo={fatura ? `Cartão · fatura de ${dataCurta(fatura.vencimento)}` : "Cartão de crédito"} centavos={saiu(doCartao)} sinal="−" />
                  <LinhaResumo rotulo="Conta · débito, Pix e dinheiro" centavos={saiu(daConta)} sinal="−" />
                </dl>
              )}
              <div className="mt-4">
                <SegmentedBar rotulo="Gastos por categoria" partes={resumo.porCategoria.map((c) => ({ chave: String(c.categoriaId), cor: c.cor, valor: c.centavos, nome: c.nome }))} />
              </div>
              {maiorCat && resumo.maiorGasto && (
                <div className="mt-3 text-[13px] text-apagado">
                  <p className="truncate">Maior categoria: {maiorCat.nome} ({pct}%)</p>
                  <p className="flex min-w-0 gap-1" title={resumo.maiorGasto.descricao}>
                    <span className="shrink-0">Maior gasto:</span>
                    <span className="min-w-0 truncate">{descricaoCurta(resumo.maiorGasto.descricao)}</span>
                    <span className="valor shrink-0">· {reais(resumo.maiorGasto.centavos)}</span>
                  </p>
                </div>
              )}
            </>
          )}

          {visao === "entradas" && (
            <>
              <p className="text-[14px] text-apagado">Entrou na conta · {plural(lista.length, "entrada")}</p>
              <p className="num-grande mt-2 text-[56px] text-positivo">{reaisInteiros(totalEntradas)}</p>
              <div className="mt-4">
                <SegmentedBar rotulo="Entradas por categoria" partes={entradas.map((c) => ({ chave: String(c.categoriaId), cor: c.cor, valor: c.centavos, nome: c.nome }))} />
              </div>
              <p className="mt-3 text-[13px] text-apagado">Resgates da reserva e estornos não contam como entrada.</p>
            </>
          )}

          {visao === "extrato" && (
            <section aria-labelledby="extrato-resumo">
              <h2 id="extrato-resumo" className="text-[14px] text-apagado">Conta Nubank no mês</h2>
              <p className={`num-grande mt-2 text-[56px] ${extrato.saldoCentavos < 0 ? "text-estouro" : "text-positivo"}`}>
                {extrato.saldoCentavos < 0 ? "−" : "+"}
                {reaisInteiros(extrato.saldoCentavos)}
              </p>
              <p className="text-[13px] text-apagado">quanto o saldo da conta mudou</p>
              <dl className="mt-4">
                <LinhaResumo rotulo="Entrou (salário, Pix recebido)" centavos={extrato.entrouCentavos} sinal="+" cor="text-positivo" />
                <LinhaResumo rotulo="Resgatou da reserva" centavos={extrato.resgatadoCentavos} sinal="+" />
                <LinhaResumo rotulo="Gastou (Pix, débito)" centavos={extrato.gastouCentavos} sinal="−" />
                <LinhaResumo rotulo="Pagou a fatura do cartão" centavos={extrato.faturaPagaCentavos} sinal="−" />
                <LinhaResumo rotulo="Guardou na reserva" centavos={extrato.aplicadoCentavos} sinal="−" />
              </dl>
              <p className="mt-3 text-[13px] text-apagado">
                Resgate, aplicação e fatura aparecem aqui, mas não contam como renda ou gasto: os gastos do cartão estão em Gastos → Cartão.
              </p>
            </section>
          )}

          {visao !== "extrato" && (
            <div className="mt-6 border-t border-linha pt-6">
              <ParaRevisar pendentes={pendentes} categorias={opcoesCategoria} />
            </div>
          )}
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
