"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Transacao } from "@/lib/transacoes";
import { ehMovimentoInvestimento } from "@/lib/parse/normalize";
import { descricaoCurta } from "@/lib/padrao";
import { dataCurta, diaComSemana, nomeMes, reais, valor } from "@/lib/format";
import { CategoryDot } from "@/components/CategoryDot";
import { Dialogo } from "./Dialogo";
import { TrocarCategoria, type OpcaoCategoria } from "./TrocarCategoria";

function sinal(t: Transacao) {
  return t.valorCentavos > 0 ? "+" : "";
}

function NomeCategoria({ t, convite = false }: { t: Transacao; convite?: boolean }) {
  if (t.ignorarNoTotal) {
    if (ehMovimentoInvestimento(t.descricaoOriginal)) return <span className="text-apagado">{t.categoriaNome ?? "Investimento"} · fora do total</span>;
    return <span className="text-apagado">Pagamento da fatura</span>;
  }
  if (!t.categoriaNome) return <span className="font-semibold text-texto">Sem categoria{convite && " — tocar para escolher"}</span>;
  if (t.precisaRevisao) return <span className="font-semibold text-texto">{t.categoriaNome}? <span className="font-normal text-apagado">· palpite da IA</span></span>;
  return <>{t.categoriaNome}</>;
}

function cor(t: Transacao) {
  return t.ignorarNoTotal ? "var(--rule)" : t.categoriaCor;
}

/** Lista por dia (celular) e tabela (computador). Tocar num gasto abre os detalhes: categoria e Excluir. */
export function ListaDeGastos({
  transacoes,
  categorias,
  vazio = "Nenhum gasto aqui.",
  iaLigada = false,
}: {
  transacoes: Transacao[];
  categorias: OpcaoCategoria[];
  vazio?: string;
  iaLigada?: boolean;
}) {
  const router = useRouter();
  const [aberta, setAberta] = useState<Transacao | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function abrir(t: Transacao) {
    setAviso(null);
    setAberta(t);
    setConfirmar(false);
    setErro(null);
  }

  async function excluir() {
    if (!aberta) return;
    setExcluindo(true);
    const res = await fetch(`/api/transacoes/${aberta.id}`, { method: "DELETE" });
    setExcluindo(false);
    if (res.status === 401) return router.push("/entrar?next=/gastos");
    if (!res.ok && res.status !== 404) return setErro("Não deu para excluir. Tente de novo.");
    setAberta(null);
    router.refresh();
  }

  /** Bloco "Excluir" (renderizado em lugares diferentes no celular e no computador). */
  function blocoExcluir() {
    if (!aberta) return null;
    return (
      <>
        {erro && <p role="alert" className="mt-4 text-[14px] font-semibold text-estouro">{erro}</p>}
        <div className="mt-6 flex gap-3">
          {!confirmar ? (
            <button type="button" onClick={() => setConfirmar(true)} className="min-h-12 flex-1 rounded-campo border-[1.5px] border-estouro font-bold text-estouro">
              Excluir
            </button>
          ) : (
            <>
              <button type="button" onClick={() => void excluir()} disabled={excluindo} className="min-h-12 flex-1 rounded-campo bg-estouro font-bold text-white disabled:opacity-60">
                {excluindo ? "Excluindo…" : "Excluir de vez"}
              </button>
              <button type="button" onClick={() => setConfirmar(false)} className="min-h-12 px-4 font-semibold text-apagado">
                Manter
              </button>
            </>
          )}
        </div>
        {confirmar && aberta.origem !== "manual" && <p className="mt-3 text-[13px] text-apagado">Se importar este extrato de novo, o gasto volta.</p>}
      </>
    );
  }

  if (transacoes.length === 0) {
    return <p className="py-10 text-center text-apagado">{vazio}</p>;
  }

  const porDia = new Map<string, Transacao[]>();
  for (const t of transacoes) porDia.set(t.data, [...(porDia.get(t.data) ?? []), t]);

  return (
    <>
      {aviso && (
        <p role="status" className="mt-4 rounded-campo bg-campo px-4 py-3 text-[14px] font-semibold">
          {aviso}
        </p>
      )}
      {/* Celular: agrupado por dia */}
      <div className="min-[1000px]:hidden">
        {[...porDia.entries()].map(([dia, lista]) => {
          const totalDia = lista.filter((t) => t.valorCentavos < 0 && !t.ignorarNoTotal).reduce((s, t) => s - t.valorCentavos, 0);
          return (
            <section key={dia} aria-label={diaComSemana(dia)} className="mt-6 first:mt-2">
              <div className="flex justify-between border-b-[1.5px] border-texto pb-2 text-[14px] font-extrabold tracking-[0.08em]">
                <h3>{diaComSemana(dia)}</h3>
                {totalDia > 0 && <span className="valor">{reais(totalDia)}</span>}
              </div>
              <ul>
                {lista.map((t) => (
                  <li key={t.id} className={`border-b border-linha ${(!t.categoriaId || t.precisaRevisao) && !t.ignorarNoTotal ? "bg-revisar -mx-5 px-5" : ""}`}>
                    <button type="button" onClick={() => abrir(t)} className="flex w-full items-center gap-4 py-4 text-left">
                      <CategoryDot cor={cor(t)} tamanho={14} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-semibold uppercase" title={t.descricaoOriginal}>{descricaoCurta(t.descricaoOriginal)}</span>
                        <span className="block text-[14px] text-apagado">
                          <NomeCategoria t={t} convite />
                        </span>
                      </span>
                      <span className={`valor text-[17px] font-bold ${t.valorCentavos > 0 ? "text-positivo" : ""} ${t.ignorarNoTotal ? "text-apagado" : ""}`}>
                        {sinal(t)}
                        {valor(t.valorCentavos)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {/* Computador: tabela */}
      {/* table-fixed: as colunas nunca passam da largura da tabela (descrições longas são cortadas com "…") */}
      <table className="hidden w-full table-fixed text-[14px] min-[1000px]:table">
        <colgroup>
          <col className="w-[72px]" />
          <col />
          <col className="w-[30%]" />
          <col className="w-[84px]" />
          <col className="w-[132px]" />
        </colgroup>
        <thead>
          <tr className="border-b-[1.5px] border-texto text-left text-[12px] tracking-[0.08em]">
            <th className="py-2 pr-3 pl-4 font-extrabold">DATA</th>
            <th className="py-2 pr-4 font-extrabold">DESCRIÇÃO</th>
            <th className="py-2 pr-4 font-extrabold">CATEGORIA</th>
            <th className="py-2 pr-3 font-extrabold">CONTA</th>
            <th className="py-2 pr-4 text-right font-extrabold whitespace-nowrap">VALOR (R$)</th>
          </tr>
        </thead>
        <tbody>
          {transacoes.map((t) => (
            <tr
              key={t.id}
              onClick={() => abrir(t)}
              className={`cursor-pointer border-b border-linha hover:bg-campo ${(!t.categoriaId || t.precisaRevisao) && !t.ignorarNoTotal ? "bg-revisar" : ""}`}
            >
              <td className="valor py-3.5 pr-3 pl-4 text-apagado">{dataCurta(t.data)}</td>
              <td className="py-3.5 pr-4" title={t.descricaoOriginal}>
                <button type="button" onClick={(e) => (e.stopPropagation(), abrir(t))} className="block w-full truncate text-left uppercase">
                  {descricaoCurta(t.descricaoOriginal)}
                </button>
              </td>
              <td className="py-3.5 pr-4">
                <span className="flex min-w-0 items-center gap-2">
                  <CategoryDot cor={cor(t)} />
                  <span className="min-w-0 truncate">
                    <NomeCategoria t={t} />
                  </span>
                </span>
              </td>
              <td className="truncate py-3.5 pr-3 text-apagado">{t.contaTipo === "cartao" ? "Cartão" : t.contaNome === "Dinheiro" ? "Dinheiro" : "Conta"}</td>
              <td className={`valor py-3.5 pr-4 text-right font-bold ${t.valorCentavos > 0 ? "text-positivo" : ""} ${t.ignorarNoTotal ? "text-apagado" : ""}`}>
                {sinal(t)}
                {valor(t.valorCentavos)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <Dialogo aberto={aberta !== null} aoFechar={() => setAberta(null)} titulo="Detalhes do gasto" tamanho="largo">
        {aberta && (
          <div className="min-[900px]:grid min-[900px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] min-[900px]:gap-10">
            {/* Esquerda: o gasto */}
            <div className="min-w-0">
              <p className="text-[17px] font-bold uppercase [overflow-wrap:anywhere] min-[900px]:text-[18px]">{aberta.descricaoOriginal}</p>
              <p className={`num-grande mt-3 text-[44px] min-[900px]:text-[56px] ${aberta.valorCentavos > 0 ? "text-positivo" : ""}`}>
                {sinal(aberta)}
                {reais(aberta.valorCentavos)}
              </p>
              <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-[15px]">
                <dt className="text-apagado">Data</dt>
                <dd>{diaComSemana(aberta.data).toLowerCase()}</dd>
                {aberta.mes !== aberta.data.slice(0, 7) && (
                  <>
                    <dt className="text-apagado">Conta em</dt>
                    <dd>{nomeMes(aberta.mes, true)} (vencimento da fatura)</dd>
                  </>
                )}
                <dt className="text-apagado">Categoria</dt>
                <dd className="flex min-w-0 items-center gap-2">
                  <CategoryDot cor={cor(aberta)} />
                  <span className="min-w-0">
                    <NomeCategoria t={aberta} />
                  </span>
                </dd>
                <dt className="text-apagado">Conta</dt>
                <dd>{aberta.contaNome}</dd>
                <dt className="text-apagado">Origem</dt>
                <dd>
                  {aberta.origem === "manual"
                    ? "Lançado na mão"
                    : aberta.origem === "ia"
                      ? "Importado · categoria pela IA"
                      : "Importado do extrato"}
                </dd>
              </dl>
              {aberta.ignorarNoTotal && (
                <p className="mt-4 text-[14px] text-apagado">
                  {ehMovimentoInvestimento(aberta.descricaoOriginal)
                    ? "Movimento de investimento: o dinheiro só foi entre a sua conta e o investimento. Fica guardado, mas não é gasto nem renda."
                    : "Pagamento da fatura: fica guardado, mas não conta nos totais (os gastos já estão na fatura)."}
                </p>
              )}

              {/* Excluir: no computador fica embaixo dos dados; no celular, no fim */}
              <div className="hidden min-[900px]:block">
                {blocoExcluir()}
              </div>
            </div>

            {/* Direita: categoria (com "Perguntar à IA") */}
            {!aberta.ignorarNoTotal && (
              <div className="mt-5 min-w-0 border-t border-linha pt-5 min-[900px]:mt-0 min-[900px]:border-t-0 min-[900px]:border-l min-[900px]:pt-0 min-[900px]:pl-10">
                <TrocarCategoria
                  key={aberta.id}
                  transacaoId={aberta.id}
                  descricao={aberta.descricaoOriginal}
                  categoriaAtual={aberta.categoriaId}
                  palpite={aberta.precisaRevisao ? { alternativas: aberta.alternativasIA, confianca: aberta.confiancaIA } : undefined}
                  iaLigada={iaLigada}
                  categorias={categorias}
                  aoTerminar={(m) => {
                    setAberta(null);
                    setAviso(m);
                  }}
                />
              </div>
            )}

            <div className="min-[900px]:hidden">
              {blocoExcluir()}
            </div>
          </div>
        )}
      </Dialogo>
    </>
  );
}
