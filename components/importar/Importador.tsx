"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { decodificarArquivo, ehMovimentoInvestimento, ErroFormato, faturaEstaAberta, lerExtrato, type ResultadoLeitura } from "@/lib/parse";
import { dataCurta, hojeSP, nomeMes, plural, reais, valor } from "@/lib/format";
import { CategoryDot } from "@/components/CategoryDot";
import { NumeroAnimado } from "@/components/NumeroAnimado";
import { descricaoCurta } from "@/lib/padrao";
import type { Previa, Situacao } from "@/lib/importar";

type Categoria = { id: number; nome: string; cor: string };
type Leitura = { nome: string; r: ResultadoLeitura; faturaAberta: boolean };
type Filtro = "todos" | Situacao;

const LIMITE_BYTES = 5 * 1024 * 1024;

function payload(l: Leitura) {
  return {
    arquivo: l.nome,
    tipo: l.r.tipo,
    formato: l.r.formato,
    faturaAberta: l.faturaAberta,
    ...(l.r.vencimento ? { vencimento: l.r.vencimento } : {}),
    transacoes: l.r.transacoes,
  };
}

class ErroSessao extends Error {}

async function postar<T>(url: string, corpo: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  if (res.status === 401) throw new ErroSessao();
  if (!res.ok) throw new Error("Não deu para falar com o servidor. Tente de novo.");
  return res.json() as Promise<T>;
}

function IconeUpload() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 16V4M6 10l6-6 6 6M4 20h16" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconeArquivo() {
  return (
    <svg width="20" height="22" viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 2H4a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M12 2v6h6" strokeLinejoin="round" />
    </svg>
  );
}

function Etiqueta({ situacao }: { situacao: Situacao }) {
  if (situacao === "novo")
    return <span className="rounded-full bg-positivo/15 px-2.5 py-0.5 text-[12px] font-semibold text-positivo">Novo</span>;
  if (situacao === "existe")
    return <span className="rounded-full border border-linha px-2.5 py-0.5 text-[12px] font-semibold text-apagado">Já existe</span>;
  return (
    <span className="rounded-full border-[1.5px] border-dashed border-texto px-2.5 py-0.5 text-[12px] font-semibold">Revisar</span>
  );
}

function Ajuda({ aberta }: { aberta: boolean }) {
  if (!aberta) return null;
  return (
    <div className="mb-6 rounded-painel bg-campo p-5 text-[15px] leading-relaxed">
      <p className="font-bold">Fatura do cartão (CSV)</p>
      <p className="text-apagado">
        No app do Nubank: <strong className="text-texto">Cartão → Faturas</strong>, escolha a fatura e toque em{" "}
        <strong className="text-texto">Exportar fatura</strong>. O arquivo chega no seu e-mail como <code>Nubank_AAAA-MM-DD.csv</code>.
      </p>
      <p className="mt-3 font-bold">Extrato da conta (CSV ou OFX)</p>
      <p className="text-apagado">
        No app: <strong className="text-texto">Conta → Extrato → Exportar extrato</strong>, escolha o período e o formato.
      </p>
      <p className="mt-3 text-[13px] text-apagado">O arquivo é lido aqui no seu aparelho; só as transações vão para o servidor, já para serem guardadas cifradas.</p>
    </div>
  );
}

export function Importador({ categorias, historico }: { categorias: Categoria[]; historico: ReactNode }) {
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"lendo" | "importando" | null>(null);
  type ResultadoIA = { categorizadas: number; paraRevisar: number; naoEnviadas: number; erro?: string } | null;
  const [concluido, setConcluido] = useState<{ inseridas: number; mesCorrigido: number; foraDoTotal: number; mes: string; ia: ResultadoIA; duplicados: number } | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [verTodos, setVerTodos] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [ajuda, setAjuda] = useState(false);

  const catPorId = new Map(categorias.map((c) => [c.id, c]));

  // Arquivo escolhido antes de a página terminar de carregar (rede lenta): o onChange ainda não existia.
  useEffect(() => {
    const pendente = inputRef.current?.files?.[0];
    if (pendente) void escolher(pendente);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function limpar() {
    setLeitura(null);
    setPrevia(null);
    setErro(null);
    setConcluido(null);
    setFiltro("todos");
    setVerTodos(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    limpar();
    if (arquivo.size > LIMITE_BYTES) {
      setErro("Arquivo grande demais (máximo 5 MB).");
      return;
    }
    setOcupado("lendo");
    try {
      const r = lerExtrato(arquivo.name, decodificarArquivo(await arquivo.arrayBuffer()));
      const l: Leitura = { nome: arquivo.name, r, faturaAberta: faturaEstaAberta(r, hojeSP()) };
      setLeitura(l);
      setPrevia(await postar<Previa>("/api/importar/previa", payload(l)));
    } catch (e) {
      if (e instanceof ErroSessao) return router.push("/entrar?next=/importar");
      setErro(e instanceof ErroFormato ? e.message : e instanceof Error ? e.message : "Não deu para ler o arquivo.");
    } finally {
      setOcupado(null);
    }
  }

  async function confirmar() {
    if (!leitura) return;
    setOcupado("importando");
    setErro(null);
    try {
      const r = await postar<{ inseridas: number; mesCorrigido: number; foraDoTotal: number; ia: ResultadoIA; duplicados?: number }>("/api/importar", payload(leitura));
      // Fatura do cartão conta no mês do vencimento; extrato, no mês da transação mais recente.
      const mes = leitura.r.vencimento?.slice(0, 7) ?? leitura.r.transacoes.reduce((m, t) => (t.data > m ? t.data : m), "").slice(0, 7);
      setConcluido({ inseridas: r.inseridas, mesCorrigido: r.mesCorrigido, foraDoTotal: r.foraDoTotal, mes, ia: r.ia, duplicados: r.duplicados ?? 0 });
      setLeitura(null);
      setPrevia(null);
      router.refresh();
    } catch (e) {
      if (e instanceof ErroSessao) return router.push("/entrar?next=/importar");
      setErro(e instanceof Error ? e.message : "Não deu para importar.");
    } finally {
      setOcupado(null);
    }
  }

  const linhas = previa && leitura ? previa.linhas.map((l) => ({ ...l, t: leitura.r.transacoes[l.indice] })) : [];
  const filtradas = filtro === "todos" ? linhas : linhas.filter((l) => l.situacao === filtro);
  const aImportar = linhas.filter((l) => l.situacao !== "existe");
  const mesRecente = leitura?.r.transacoes.reduce((m, t) => (t.data > m ? t.data : m), "").slice(0, 7);

  function NomeCategoria({ l }: { l: (typeof linhas)[number] }) {
    if (l.ignorarNoTotal)
      return <span className="text-apagado">{ehMovimentoInvestimento(l.t.descricaoOriginal) ? "Investimento · fora do total" : "Pagamento da fatura"}</span>;
    const c = l.categoriaId ? catPorId.get(l.categoriaId) : undefined;
    if (!c) return <span className="font-semibold">Sem categoria</span>;
    return <span>{c.nome}</span>;
  }

  const zonaArquivo = (
    <label
      htmlFor={inputId}
      onDragOver={(e) => {
        e.preventDefault();
        setArrastando(true);
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => {
        e.preventDefault();
        setArrastando(false);
        void escolher(e.dataTransfer.files[0]);
      }}
      className={`flex cursor-pointer flex-col items-center rounded-painel border-[1.5px] border-dashed px-6 py-8 text-center transition-colors ${
        arrastando ? "border-cta bg-campo" : "border-texto"
      }`}
    >
      <IconeUpload />
      <span className="mt-3 text-[17px] font-bold">
        <span className="hidden min-[760px]:inline">Arraste o extrato aqui</span>
        <span className="min-[760px]:hidden">Escolha o extrato</span>
      </span>
      <span className="mt-1 text-[14px] text-apagado">CSV ou OFX · fatura do cartão ou extrato da conta</span>
      <span className="mt-4 inline-flex min-h-11 items-center rounded-campo border-[1.5px] border-texto px-5 text-[15px] font-semibold">
        {ocupado === "lendo" ? "Lendo…" : "Escolher arquivo"}
      </span>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept=".csv,.ofx,text/csv,application/x-ofx"
        className="sr-only"
        aria-label="Arquivo do extrato"
        onChange={(e) => void escolher(e.target.files?.[0])}
      />
    </label>
  );

  return (
    <div>
      <header className="mb-6 flex items-end justify-between gap-4">
        <h1 className="num-grande text-[40px] min-[760px]:text-[48px]">Importar</h1>
        <button type="button" onClick={() => setAjuda((a) => !a)} aria-expanded={ajuda} className="min-h-11 text-[15px] font-semibold underline underline-offset-4">
          <span className="min-[760px]:hidden">Como exportar?</span>
          <span className="hidden min-[760px]:inline">Como exportar do Nubank?</span>
        </button>
      </header>
      <Ajuda aberta={ajuda} />

      <div className="flex flex-wrap gap-x-12 gap-y-8">
        {/* Coluna esquerda: arquivo e histórico */}
        <div className="flex min-w-0 flex-[2_1_340px] flex-col gap-6">
          <div className={leitura ? "hidden min-[760px]:block" : ""}>{zonaArquivo}</div>

          {leitura && (
            <div className="flex items-center gap-4 rounded-painel bg-campo px-5 py-4">
              <IconeArquivo />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-bold">{leitura.nome}</p>
                <p className="text-[14px] text-apagado">
                  {leitura.r.descricaoTipo}
                  {leitura.r.vencimento && <> · vence {dataCurta(leitura.r.vencimento)}</>} · {plural(leitura.r.transacoes.length, "linha")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="min-h-11 shrink-0 rounded-campo border-[1.5px] border-texto px-4 text-[15px] font-semibold min-[760px]:hidden"
              >
                Trocar
              </button>
            </div>
          )}

          {erro && (
            <p role="alert" className="rounded-campo border border-estouro px-4 py-3 text-[15px] font-semibold text-estouro">
              {erro}
            </p>
          )}

          {concluido && (
            <div role="status" className="rounded-painel bg-campo p-5">
              <p className="flex items-center gap-2.5 text-[20px] font-bold">
                {concluido.inseridas > 0 && (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-positivo">
                    <path className="desenhar" d="M4 12.5l5 5L20 6.5" />
                  </svg>
                )}
                {concluido.inseridas === 0 ? (
                  "Nada novo: tudo já estava no Sobra."
                ) : (
                  <span>
                    <NumeroAnimado valor={concluido.inseridas} formato="inteiro" duracao={700} /> {concluido.inseridas === 1 ? "transação importada" : "transações importadas"}.
                  </span>
                )}
              </p>
              {concluido.ia && (
                <p className="mt-1 text-[14px] text-apagado">
                  {concluido.ia.erro
                    ? "A IA não respondeu agora: o que as regras não pegaram ficou sem categoria."
                    : `IA: ${concluido.ia.categorizadas} categorizados e ${concluido.ia.paraRevisar} com palpite para confirmar em Gastos.`}
                  {concluido.ia.naoEnviadas > 0 && ` ${concluido.ia.naoEnviadas} Pix para pessoas não vão para a IA (privacidade).`}
                </p>
              )}
              {concluido.foraDoTotal > 0 && (
                <p className="mt-1 text-[14px] text-apagado">
                  {plural(concluido.foraDoTotal, "linha que já existia passou", "linhas que já existiam passaram")} a ficar fora do total (investimento ou pagamento de fatura).
                </p>
              )}
              {concluido.mesCorrigido > 0 && (
                <p className="mt-1 text-[14px] text-apagado">
                  {plural(concluido.mesCorrigido, "gasto que já existia passou", "gastos que já existiam passaram")} a contar em {nomeMes(concluido.mes, true)}, o mês do vencimento da fatura.
                </p>
              )}
              {concluido.duplicados > 0 && (
                <p className="mt-2 text-[15px] font-semibold">
                  ⚠ {concluido.duplicados === 1 ? "1 possível duplicado" : `${concluido.duplicados} possíveis duplicados`} para conferir.{" "}
                  <Link href="/gastos/duplicados" className="underline underline-offset-4">
                    Conferir agora
                  </Link>
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href={`/gastos?mes=${concluido.mes}`} className="inline-flex min-h-11 items-center rounded-campo bg-texto px-5 font-semibold text-fundo">
                  Ver gastos de {nomeMes(concluido.mes, true)}
                </Link>
                <button type="button" onClick={limpar} className="min-h-11 px-3 font-semibold underline underline-offset-4">
                  Importar outro
                </button>
              </div>
            </div>
          )}

          <div className="hidden min-[760px]:block">{historico}</div>
        </div>

        {/* Coluna direita: prévia */}
        <section aria-labelledby="previa" className="min-w-0 flex-[3_1_420px]">
          {!previa && !leitura && (
            <p id="previa" className="hidden text-apagado min-[760px]:block">
              Escolha um arquivo para ver o que vai mudar. Nada é salvo antes de você confirmar.
            </p>
          )}
          {leitura && !previa && ocupado === "lendo" && <p className="text-apagado">Conferindo o que já existe…</p>}

          {previa && leitura && (
            <>
              <h2 id="previa" className="text-[17px] font-bold">
                <span className="min-[760px]:hidden font-normal text-apagado">O que vai acontecer</span>
                <span className="hidden min-[760px]:inline">Prévia</span>
              </h2>

              <dl className="mt-3 grid grid-cols-3 gap-4">
                <div>
                  <dd className="num-grande text-[52px] text-positivo"><NumeroAnimado valor={previa.resumo.novos} formato="inteiro" duracao={600} /></dd>
                  <dt className="mt-1 text-[14px] font-semibold">
                    novos<span className="hidden min-[760px]:inline"> · {reais(previa.resumo.totalNovosCentavos)}</span>
                  </dt>
                </div>
                <div>
                  <dd className="num-grande text-[52px] text-apagado"><NumeroAnimado valor={previa.resumo.existem} formato="inteiro" duracao={600} /></dd>
                  <dt className="mt-1 text-[14px] font-semibold">já existem</dt>
                </div>
                <div>
                  <dd className="num-grande text-[52px]"><NumeroAnimado valor={previa.resumo.revisar} formato="inteiro" duracao={600} /></dd>
                  <dt className="mt-1 text-[14px] font-semibold">sem categoria</dt>
                </div>
              </dl>

              <div className="mt-4 flex h-[10px] gap-[3px]" aria-hidden="true">
                {previa.resumo.novos > 0 && <div className="rounded-l-[3px] bg-positivo" style={{ flex: previa.resumo.novos }} />}
                {previa.resumo.existem > 0 && <div className="bg-vazio" style={{ flex: previa.resumo.existem }} />}
                {previa.resumo.revisar > 0 && (
                  <div className="rounded-r-[3px] border-[1.5px] border-dashed border-texto" style={{ flex: previa.resumo.revisar }} />
                )}
              </div>
              <p className="mt-3 text-[14px] text-apagado">
                {previa.resumo.existem > 0
                  ? `Os ${previa.resumo.existem} que já existem são ignorados — nada é contado duas vezes.`
                  : "Nada aqui já estava no Sobra."}
                {previa.resumo.revisar > 0 && " Os sem categoria entram e você escolhe a categoria depois."}
              </p>
              {leitura.r.erros.length > 0 && (
                <p className="mt-2 text-[14px] font-semibold text-estouro">
                  {plural(leitura.r.erros.length, "linha não pôde", "linhas não puderam")} ser lida
                  {leitura.r.erros.length > 1 ? "s" : ""} (linha {leitura.r.erros.map((e) => e.linha).join(", ")}) e ficam de fora.
                </p>
              )}

              {/* Celular: lista curta dos que vão entrar */}
              <div className={`mt-6 min-[760px]:hidden ${aImportar.length === 0 ? "hidden" : ""}`}>
                <div className="flex justify-between border-b-[1.5px] border-texto pb-2 text-[14px] font-extrabold tracking-[0.08em]">
                  <span>NOVOS</span>
                  <span className="valor">{reais(previa.resumo.totalNovosCentavos)}</span>
                </div>
                <ul>
                  {(verTodos ? aImportar : aImportar.slice(0, 4)).map((l) => {
                    const c = l.categoriaId ? catPorId.get(l.categoriaId) : undefined;
                    return (
                      <li key={l.indice} className="flex items-center gap-4 border-b border-linha py-4">
                        <CategoryDot cor={l.ignorarNoTotal ? "var(--rule)" : (c?.cor ?? null)} tamanho={14} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[16px] font-semibold uppercase" title={l.t.descricaoOriginal}>{descricaoCurta(l.t.descricaoOriginal)}</p>
                          <p className="text-[14px] text-apagado">
                            {dataCurta(l.t.data)} · <NomeCategoria l={l} />
                          </p>
                        </div>
                        <span className={`valor text-[17px] font-bold ${l.t.valorCentavos > 0 ? "text-positivo" : ""}`}>
                          {l.t.valorCentavos > 0 ? "+" : ""}
                          {valor(l.t.valorCentavos)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {!verTodos && aImportar.length > 4 && (
                  <button type="button" onClick={() => setVerTodos(true)} className="mt-4 min-h-11 font-bold underline underline-offset-4">
                    Ver os {aImportar.length - 4} restantes
                  </button>
                )}
              </div>

              {/* Computador: filtros + tabela */}
              <div className="mt-6 hidden min-[760px]:block">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar prévia">
                  {(
                    [
                      ["todos", "Todos", linhas.length],
                      ["novo", "Novos", previa.resumo.novos],
                      ["existe", "Já existem", previa.resumo.existem],
                      ["revisar", "Sem categoria", previa.resumo.revisar],
                    ] as const
                  ).map(([f, rotulo, n]) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={filtro === f}
                      onClick={() => setFiltro(f)}
                      className={`min-h-9 rounded-full border px-4 text-[13px] font-semibold ${
                        filtro === f ? "border-texto bg-texto text-fundo" : "border-linha hover:border-texto hover:bg-campo"
                      }`}
                    >
                      {rotulo} · {n}
                    </button>
                  ))}
                </div>
                <table className="mt-4 w-full table-fixed text-[14px]">
                  <colgroup>
                    <col className="w-[68px]" />
                    <col />
                    <col className="w-[28%]" />
                    <col className="w-[100px]" />
                    <col className="w-[124px]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b-[1.5px] border-texto text-left text-[12px] font-extrabold tracking-[0.08em]">
                      <th className="py-2 pr-3 pl-4 font-extrabold">DATA</th>
                      <th className="py-2 pr-3 font-extrabold">DESCRIÇÃO</th>
                      <th className="py-2 pr-3 font-extrabold">CATEGORIA</th>
                      <th className="py-2 pr-3 font-extrabold">SITUAÇÃO</th>
                      <th className="py-2 pr-4 text-right font-extrabold whitespace-nowrap">VALOR (R$)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.map((l) => {
                      const c = l.categoriaId ? catPorId.get(l.categoriaId) : undefined;
                      return (
                        <tr key={l.indice} className={`border-b border-linha ${l.situacao === "existe" ? "text-apagado" : ""}`}>
                          <td className="valor py-3 pr-3 pl-4 text-apagado">{dataCurta(l.t.data)}</td>
                          <td className="truncate py-3 pr-3 uppercase" title={l.t.descricaoOriginal}>{descricaoCurta(l.t.descricaoOriginal)}</td>
                          <td className="py-3 pr-3">
                            <span className="flex min-w-0 items-center gap-2">
                              <CategoryDot cor={l.ignorarNoTotal ? "var(--rule)" : (c?.cor ?? null)} />
                              <span className="min-w-0 truncate">
                                <NomeCategoria l={l} />
                              </span>
                            </span>
                          </td>
                          <td className="py-3 pr-3">
                            <Etiqueta situacao={l.situacao} />
                          </td>
                          <td className={`valor py-3 pr-4 text-right font-bold ${l.t.valorCentavos > 0 ? "text-positivo" : ""}`}>
                            {l.t.valorCentavos > 0 ? "+" : ""}
                            {valor(l.t.valorCentavos)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {leitura.faturaAberta && mesRecente && (
                <p className="mt-6 flex items-start gap-3 text-[15px]">
                  <span className="shrink-0 rounded-[4px] bg-texto px-2 py-0.5 text-[12px] font-extrabold tracking-[0.1em] text-fundo">AVISO</span>
                  <span>
                    Esta fatura ainda está aberta. {nomeMes(mesRecente, true).replace(/^./, (c) => c.toUpperCase())} fica como{" "}
                    <strong>provisório</strong> até você importar a fatura fechada.
                  </span>
                </p>
              )}

              {/* Ação: fixa em cima da barra no celular; abaixo da tabela no computador */}
              <div data-fixo-embaixo className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex items-center gap-4 border-t border-linha bg-fundo px-5 py-4 min-[760px]:static min-[760px]:mt-6 min-[760px]:border-0 min-[760px]:bg-transparent min-[760px]:p-0">
                <button
                  type="button"
                  disabled={ocupado !== null || previa.resumo.aImportar === 0}
                  onClick={() => void confirmar()}
                  className="min-h-[52px] flex-1 rounded-campo bg-cta px-6 text-[17px] font-extrabold text-cta-texto disabled:opacity-50 min-[760px]:flex-none"
                >
                  {ocupado === "importando"
                    ? "Importando…"
                    : previa.resumo.aImportar === 0
                      ? "Nada novo"
                      : `Importar ${plural(previa.resumo.aImportar, "gasto")}`}
                </button>
                <button type="button" onClick={limpar} className="min-h-11 px-2 font-semibold text-apagado">
                  Cancelar
                </button>
              </div>
              <div className="h-24 min-[760px]:hidden" aria-hidden="true" />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
