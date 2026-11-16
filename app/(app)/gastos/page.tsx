import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MonthPicker } from "@/components/MonthPicker";
import { ChaveDoMes } from "@/components/ChaveDoMes";
import { SegmentedBar } from "@/components/SegmentedBar";
import { NumeroAnimado } from "@/components/NumeroAnimado";
import { FiltrosGastos } from "@/components/gastos/FiltrosGastos";
import { ListaDeGastos } from "@/components/gastos/ListaDeGastos";
import { NovoGasto } from "@/components/gastos/NovoGasto";
import { ParaRevisar } from "@/components/gastos/ParaRevisar";
import { SecaoRecolhivel } from "@/components/gastos/SecaoRecolhivel";
import { dataCurta, hojeSP, plural, reais, reaisInteiros } from "@/lib/format";
import { faturaDoMes, type FaturaDoMes } from "@/lib/resumo";
import { iaLigada } from "@/lib/ai";
import { contarDuplicados } from "@/lib/duplicados-db";
import { descricaoCurta } from "@/lib/padrao";
import { bancosDa, doBanco, filtrarVisao, resumirExtrato, VISOES, type FiltroConta, type Visao } from "@/lib/visoes";
import {
  aplicarFiltro,
  filtroTransacoes,
  listarCategorias,
  listarContas,
  listarTransacoes,
  mesesComDados,
  resumirFiltro,
  totalPendentes,
  type Transacao,
} from "@/lib/transacoes";

export const metadata: Metadata = { title: "Gastos · Sobra" };

type Params = { mes?: string; categoria?: string; busca?: string; ver?: string; conta?: string; banco?: string };

const ROTULO_VISAO: Record<Visao, string> = { gastos: "Gastos", entradas: "Entradas", extrato: "Extrato da conta" };
const SEM_CATEGORIA_COR = "repeating-linear-gradient(135deg, var(--muted) 0 3px, var(--empty) 3px 6px)";

function urlCom(base: Params, mudar: Partial<Params>) {
  const p = new URLSearchParams();
  const tudo = { ...base, ...mudar };
  for (const [k, v] of Object.entries(tudo)) if (v) p.set(k, v);
  return `/gastos?${p.toString()}`;
}

/** Seletor das visões (links: funciona sem JavaScript e fica na URL). */
function SeletorVisao({ atual, mes, banco }: { atual: Visao; mes: string; banco?: string }) {
  return (
    <nav aria-label="Visão" className="grid grid-cols-3 gap-1 rounded-campo bg-campo p-1 min-[760px]:inline-grid min-[760px]:w-auto">
      {VISOES.map((v) => (
        <Link
          key={v}
          href={urlCom({ mes, banco }, { ver: v === "gastos" ? undefined : v })}
          aria-current={atual === v ? "page" : undefined}
          aria-label={ROTULO_VISAO[v]}
          className={`flex min-h-11 items-center justify-center rounded-[6px] px-3 text-center text-[14px] font-semibold whitespace-nowrap min-[760px]:px-4 ${
            atual === v ? "bg-texto text-fundo" : "hover:bg-fundo"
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
          href={urlCom({ mes, busca: sp.busca, banco: sp.banco }, { conta: c })}
          aria-current={atual === c ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-[14px] font-semibold min-[1000px]:min-h-9 ${
            atual === c ? "border-texto bg-texto text-fundo" : "border-linha hover:border-texto hover:bg-campo"
          }`}
        >
          {rotulo}
        </Link>
      ))}
    </nav>
  );
}

/** Todos · Nubank · Itaú (aparece com mais de um banco; vale nas três visões). */
function SeletorBanco({ bancos, atual, sp, mes }: { bancos: string[]; atual?: string; sp: Params; mes: string }) {
  const opcoes: [string | undefined, string][] = [[undefined, "Todos os bancos"], ...bancos.map((b): [string, string] => [b, b])];
  return (
    <nav aria-label="Banco" className="flex flex-wrap gap-2">
      {opcoes.map(([b, rotulo]) => (
        <Link
          key={rotulo}
          href={urlCom({ mes, busca: sp.busca, ver: sp.ver, conta: sp.conta }, { banco: b })}
          aria-current={atual === b ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-[14px] font-semibold min-[1000px]:min-h-9 ${
            atual === b ? "border-texto bg-texto text-fundo" : "border-linha hover:border-texto hover:bg-campo"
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

function detalheCartao(xs: Transacao[], fatura: FaturaDoMes) {
  const compras = `compras ${periodo(xs)}`;
  if (!fatura) return compras;
  const situacao = fatura.aberta ? `aberta, fecha em ${dataCurta(fatura.fechamento)}` : `fechou em ${dataCurta(fatura.fechamento)}`;
  return `Fatura que vence em ${dataCurta(fatura.vencimento)} (${situacao}) · ${compras}`;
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

  // Mês pedido (se válido), senão o mês de hoje.
  const pedido = filtroTransacoes.shape.mes.safeParse(sp.mes);
  const mes = pedido.success ? pedido.data : hojeSP().slice(0, 7); // sempre abre no mês de hoje (São Paulo)
  const filtro = filtroTransacoes.safeParse({ mes, categoria: sp.categoria || undefined, busca: sp.busca || undefined });
  const f = filtro.success ? filtro.data : { mes };
  const visao: Visao = VISOES.includes(sp.ver as Visao) ? (sp.ver as Visao) : "gastos";
  const conta: FiltroConta | undefined = visao === "gastos" && (sp.conta === "cartao" || sp.conta === "conta") ? sp.conta : undefined;

  const [doMes, fatura, pendentesTodos, duplicados] = await Promise.all([listarTransacoes({ mes }), faturaDoMes(mes), totalPendentes(), contarDuplicados()]);
  const bancos = bancosDa(doMes);
  const banco = sp.banco && bancos.includes(sp.banco) ? sp.banco : undefined;
  const daVisao = doBanco(filtrarVisao(doMes, visao, conta), banco);
  const lista = aplicarFiltro(daVisao, f);
  const opcoesCategoria = categorias.map(({ id, nome, cor }) => ({ id, nome, cor }));
  const comIA = iaLigada();
  const opcoes = (xs: { id: number; nome: string }[]) => xs.map(({ id, nome }) => ({ id, nome }));

  // "Para revisar": só o que é da visão (gastos sem categoria; nas entradas, entradas sem categoria).
  const pendentes = visao === "extrato" ? [] : daVisao.filter((t) => (t.categoriaId === null || t.precisaRevisao) && !t.ignorarNoTotal);
  const semCategoria = pendentes.length;

  // Chips: categorias desta visão, da maior para a menor.
  const porCategoriaVisao = visao === "entradas" ? entradasPorCategoria(daVisao) : resumirFiltro(daVisao).porCategoria;
  const chips = porCategoriaVisao.filter((c) => c.categoriaId !== null).map((c) => ({ valor: String(c.categoriaId), nome: c.nome, cor: c.cor }));
  if (semCategoria > 0) chips.push({ valor: "sem", nome: "Para revisar", cor: "" });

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
        <span className="text-apagado">
          {plural(lista.length, "movimento")} {banco ? `na conta ${banco}` : bancos.length > 1 ? "nas suas contas" : "na conta"}
        </span>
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
        <SeletorVisao atual={visao} mes={mes} banco={banco} />
        {visao === "gastos" && <SeletorConta atual={conta} sp={sp} mes={mes} />}
        {bancos.length > 1 && <SeletorBanco bancos={bancos} atual={banco} sp={sp} mes={mes} />}
        {duplicados > 0 && (
          <Link href="/gastos/duplicados" className="inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-estouro px-4 text-[14px] font-semibold min-[1000px]:min-h-9">
            ⚠ {duplicados === 1 ? "1 possível duplicado" : `${duplicados} possíveis duplicados`} para conferir
          </Link>
        )}
        {pendentesTodos > 0 && (
          <Link href="/gastos/categorizar" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-revisar px-4 text-[14px] font-semibold min-[1000px]:min-h-9">
            Categorizar em lote <span className="valor rounded-[4px] bg-texto px-1.5 text-[12px] font-extrabold text-fundo">{pendentesTodos}</span>
          </Link>
        )}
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
                  {plural(semCategoria, visao === "entradas" ? "entrada para revisar" : "gasto para revisar", visao === "entradas" ? "entradas para revisar" : "gastos para revisar")}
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
                <SecaoRecolhivel id="cartao" titulo="Cartão de crédito" detalhe={detalheCartao(doCartao, fatura)} total={saiu(doCartao)}>
                  <ListaDeGastos transacoes={doCartao} categorias={opcoesCategoria} iaLigada={comIA} />
                </SecaoRecolhivel>
              )}
              {daConta.length > 0 && (
                <SecaoRecolhivel id="conta" titulo="Conta · débito, Pix e dinheiro" detalhe={`movimentos ${periodo(daConta)}`} total={saiu(daConta)}>
                  <ListaDeGastos transacoes={daConta} categorias={opcoesCategoria} iaLigada={comIA} />
                </SecaoRecolhivel>
              )}
              {lista.length === 0 && <ListaDeGastos transacoes={[]} categorias={opcoesCategoria} />}
            </>
          ) : (
            <ListaDeGastos transacoes={lista} categorias={opcoesCategoria} iaLigada={comIA} vazio={visao === "entradas" ? "Nenhuma entrada aqui." : "Nenhum movimento da conta neste mês. Importe o extrato da conta."} />
          )}
        </div>

        {/* Computador: painel da visão */}
        <aside className="hidden min-w-0 flex-[2_1_300px] min-[1000px]:block min-[1000px]:max-w-[400px]" aria-label="Resumo do filtro">
          {visao === "gastos" && (
            <>
              <p className="text-[14px] text-apagado">Saíram neste filtro · {plural(resumo.quantidadeGastos, "gasto")}{nomeConta}</p>
              <p className="num-grande mt-2 text-[56px]">
                <NumeroAnimado valor={saiu(lista)} formato="reaisInteiros" />
              </p>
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
              <p className="num-grande mt-2 text-[56px] text-positivo">
                <NumeroAnimado valor={totalEntradas} formato="reaisInteiros" />
              </p>
              <div className="mt-4">
                <SegmentedBar rotulo="Entradas por categoria" partes={entradas.map((c) => ({ chave: String(c.categoriaId), cor: c.cor, valor: c.centavos, nome: c.nome }))} />
              </div>
              <p className="mt-3 text-[13px] text-apagado">Resgates da reserva e estornos não contam como entrada.</p>
            </>
          )}

          {visao === "extrato" && (
            <section aria-labelledby="extrato-resumo">
              <h2 id="extrato-resumo" className="text-[14px] text-apagado">
                {banco ? `Conta ${banco} no mês` : bancos.length > 1 ? "Suas contas no mês" : `Conta ${bancos[0] ?? "Nubank"} no mês`}
              </h2>
              <p className={`num-grande mt-2 text-[56px] ${extrato.saldoCentavos < 0 ? "text-estouro" : "text-positivo"}`}>
                {extrato.saldoCentavos < 0 ? "−" : "+"}
                <NumeroAnimado valor={Math.abs(extrato.saldoCentavos)} formato="reaisInteiros" />
              </p>
              <p className="text-[13px] text-apagado">quanto o saldo da conta mudou</p>
              <dl className="mt-4">
                <LinhaResumo rotulo="Entrou (salário, Pix recebido)" centavos={extrato.entrouCentavos} sinal="+" cor="text-positivo" />
                <LinhaResumo rotulo="Resgatou da reserva" centavos={extrato.resgatadoCentavos} sinal="+" />
                <LinhaResumo rotulo="Gastou (Pix, débito)" centavos={extrato.gastouCentavos} sinal="−" />
                <LinhaResumo rotulo="Pagou a fatura do cartão" centavos={extrato.faturaPagaCentavos} sinal="−" />
                <LinhaResumo rotulo="Guardou na reserva" centavos={extrato.aplicadoCentavos} sinal="−" />
                {extrato.entreContasCentavos !== 0 && (
                  <LinhaResumo
                    rotulo={extrato.entreContasCentavos > 0 ? "Veio de outra conta sua" : "Foi para outra conta sua"}
                    centavos={Math.abs(extrato.entreContasCentavos)}
                    sinal={extrato.entreContasCentavos > 0 ? "+" : "−"}
                  />
                )}
              </dl>
              <p className="mt-3 text-[13px] text-apagado">
                Resgate, aplicação, fatura e transferências entre suas contas aparecem aqui, mas não contam como renda ou gasto: os gastos do cartão estão em Gastos → Cartão.
              </p>
            </section>
          )}

          {visao !== "extrato" && (
            <div className="mt-6 border-t border-linha pt-6">
              <ParaRevisar pendentes={pendentes} categorias={opcoesCategoria} mes={mes} iaLigada={visao === "gastos" && comIA} />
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
      <ChaveDoMes searchParams={searchParams}>
        <Conteudo searchParams={searchParams as Promise<Params>} />
      </ChaveDoMes>
    </Suspense>
  );
}
