"use client";

import { NumeroAnimado, semMovimento } from "@/components/NumeroAnimado";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Transacao } from "@/lib/transacoes";
import { ehMovimentoInvestimento } from "@/lib/parse/normalize";
import { descricaoCurta } from "@/lib/padrao";
import { bancosDa, rotuloConta } from "@/lib/visoes";
import { dataCurta, diaComSemana, nomeMes, reais, valor } from "@/lib/format";
import { CategoryDot } from "@/components/CategoryDot";
import { Dialogo } from "./Dialogo";
import { TrocarCategoria, type OpcaoCategoria } from "./TrocarCategoria";

function sinal(t: Transacao) {
  return t.valorCentavos > 0 ? "+" : "";
}

/** Conta no custo fixo (categoria fixa ou marcado como fixo)? Só para gastos. */
function contaComoFixo(t: Transacao) {
  return !t.ignorarNoTotal && t.valorCentavos < 0 && (t.marcadoFixo || t.categoriaTipo === "fixo");
}

function SeloFixo() {
  return (
    <span className="ml-1.5 inline-block rounded-[3px] border border-texto px-1 align-[1px] text-[10px] leading-[14px] font-extrabold tracking-[0.06em] text-texto">
      FIXO
    </span>
  );
}

function NomeCategoria({ t, convite = false }: { t: Transacao; convite?: boolean }) {
  return (
    <>
      <NomeCategoriaTexto t={t} convite={convite} />
      {contaComoFixo(t) && <SeloFixo />}
    </>
  );
}

function NomeCategoriaTexto({ t, convite = false }: { t: Transacao; convite?: boolean }) {
  if (t.entreContas) return <span className="text-apagado">Entre suas contas · fora do total</span>;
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
  // Com mais de um banco na lista, cada linha diz de qual é ("Conta Itaú").
  const variosBancos = bancosDa(transacoes).length > 1;
  const [confirmar, setConfirmar] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salvandoFixo, setSalvandoFixo] = useState(false);
  // Resposta às ações: linha que sai antes de sumir; cor que troca com um "pop" quando a categoria muda
  const [saindo, setSaindo] = useState<number | null>(null);
  const [mudou, setMudou] = useState<{ id: number; de: number | null } | null>(null);
  const pop = (t: Transacao) => (mudou && mudou.id === t.id && mudou.de !== t.categoriaId ? "pop" : "");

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
    const id = aberta.id;
    setAberta(null);
    setSaindo(id); // a linha desliza e encolhe; depois a lista recarrega sem ela
    setTimeout(() => router.refresh(), semMovimento() ? 0 : 420);
  }

  async function alternarFixo() {
    if (!aberta) return;
    const antes = aberta;
    const novo = !aberta.marcadoFixo;
    setAberta({ ...aberta, marcadoFixo: novo }); // muda na hora; volta se der erro
    setSalvandoFixo(true);
    setErro(null);
    const res = await fetch(`/api/transacoes/${aberta.id}/fixo`, { method: novo ? "PUT" : "DELETE" }).catch(() => null);
    setSalvandoFixo(false);
    if (res?.status === 401) return router.push("/entrar?next=/gastos");
    if (!res?.ok) {
      setAberta(antes);
      return setErro("Não deu para mudar agora. Tente de novo.");
    }
    setAviso(
      novo
        ? `${descricaoCurta(aberta.descricaoOriginal)} agora é gasto fixo, junto com os iguais (inclusive os próximos meses).`
        : `${descricaoCurta(aberta.descricaoOriginal)} deixou de ser gasto fixo.`,
    );
    router.refresh();
  }

  /** Interruptor "Gasto fixo": marca este gasto e os iguais. Categoria fixa já conta como fixo. */
  function blocoFixo() {
    if (!aberta || aberta.ignorarNoTotal || aberta.valorCentavos >= 0) return null;
    const pelaCategoria = aberta.categoriaTipo === "fixo";
    const ligado = pelaCategoria || aberta.marcadoFixo;
    return (
      <div className="mt-5 rounded-campo border border-linha p-4">
        <label className={`flex items-center justify-between gap-4 ${pelaCategoria ? "" : "cursor-pointer"}`}>
          <span className="min-w-0">
            <span className="block text-[15px] font-bold">Gasto fixo</span>
            <span className="block text-[13px] text-apagado">
              {pelaCategoria
                ? `Já conta como fixo: a categoria ${aberta.categoriaNome} é fixa (mude em Ajustes).`
                : ligado
                  ? "Conta de todo mês: entra no custo fixo e na meta da reserva. Vale para os iguais."
                  : "Ligue para contas de todo mês (celular, internet, aluguel). Vale para este e os iguais."}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={ligado}
            disabled={pelaCategoria}
            aria-busy={salvandoFixo}
            onChange={() => !salvandoFixo && void alternarFixo()}
            aria-label="Gasto fixo"
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-texto ${
              ligado ? "bg-texto" : "bg-linha"
            } ${pelaCategoria || salvandoFixo ? "opacity-50" : ""}`}
          >
            <span className={`absolute top-1 size-5 rounded-full bg-fundo transition-transform ${ligado ? "translate-x-6" : "translate-x-1"}`} />
          </span>
        </label>
      </div>
    );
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
                  <li
                    key={t.id}
                    data-saindo={saindo === t.id ? "sim" : undefined}
                    className={`recolher border-b border-linha ${(!t.categoriaId || t.precisaRevisao) && !t.ignorarNoTotal ? "bg-revisar -mx-5 px-5" : ""}`}
                  >
                    <button type="button" onClick={() => abrir(t)} className="flex w-full items-center gap-4 py-4 text-left">
                      <span key={String(t.categoriaId)} data-mudou={pop(t) ? "sim" : undefined} className={`inline-flex ${pop(t)}`}>
                        <CategoryDot cor={cor(t)} tamanho={14} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[16px] font-semibold uppercase" title={t.descricaoOriginal}>{descricaoCurta(t.descricaoOriginal)}</span>
                        <span className="block text-[14px] text-apagado">
                          <NomeCategoria t={t} convite />
                          {variosBancos && t.contaBanco && <span> · {t.contaBanco}</span>}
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
              data-saindo={saindo === t.id ? "sim" : undefined}
              className={`cursor-pointer border-b border-linha hover:bg-campo ${saindo === t.id ? "sair" : ""} ${(!t.categoriaId || t.precisaRevisao) && !t.ignorarNoTotal ? "bg-revisar" : ""}`}
            >
              <td className="valor py-3.5 pr-3 pl-4 text-apagado">{dataCurta(t.data)}</td>
              <td className="py-3.5 pr-4" title={t.descricaoOriginal}>
                <button type="button" onClick={(e) => (e.stopPropagation(), abrir(t))} className="block w-full truncate text-left uppercase">
                  {descricaoCurta(t.descricaoOriginal)}
                </button>
              </td>
              <td className="py-3.5 pr-4">
                <span className="flex min-w-0 items-center gap-2">
                  <span key={String(t.categoriaId)} data-mudou={pop(t) ? "sim" : undefined} className={`inline-flex ${pop(t)}`}>
                    <CategoryDot cor={cor(t)} />
                  </span>
                  <span className="min-w-0 truncate">
                    <NomeCategoria t={t} />
                  </span>
                </span>
              </td>
              <td className="truncate py-3.5 pr-3 text-apagado">{rotuloConta(t, variosBancos)}</td>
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
                <NumeroAnimado key={aberta.id} valor={Math.abs(aberta.valorCentavos)} formato="reais" duracao={700} />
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

              {blocoFixo()}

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
                    setMudou({ id: aberta.id, de: aberta.categoriaId });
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
