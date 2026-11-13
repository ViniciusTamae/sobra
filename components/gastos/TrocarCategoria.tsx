"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { sugerirPadrao } from "@/lib/padrao";
import { CORES, primeiraCorLivre } from "@/lib/cores";
import { ehTransferencia } from "@/lib/privacidade";

export type OpcaoCategoria = { id: number; nome: string; cor: string };

/**
 * Escolher a categoria de um gasto, com "Usar sempre para …" (cria a regra e aplica nos gastos sem categoria).
 * Chips das categorias; "Usar sempre" vem ligado para gastos sem categoria, como no design.
 * "+ Nova categoria" cria uma categoria ali mesmo e já a deixa escolhida.
 */

function NovaCategoria({ existentes, aoCriar, aoCancelar }: { existentes: OpcaoCategoria[]; aoCriar: (c: OpcaoCategoria) => void; aoCancelar: () => void }) {
  const [nome, setNome] = useState("");
  // Só cores que nenhuma categoria usa: cada categoria tem a sua.
  const usadas = new Set(existentes.map((c) => c.cor.toUpperCase()));
  const livres = CORES.filter((c) => !usadas.has(c.toUpperCase()));
  const [cor, setCor] = useState(() => primeiraCorLivre(existentes.map((c) => c.cor)) ?? "");
  const [tipo, setTipo] = useState<"variavel" | "fixo">("variavel");
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function criar() {
    const n = nome.trim();
    if (n.length < 2) return setErro("Nome com pelo menos 2 letras.");
    if (!cor) return setErro("Todas as cores já estão em uso. Apague ou recolora uma categoria em Ajustes.");
    const igual = existentes.find((c) => c.nome.toLowerCase() === n.toLowerCase());
    if (igual) return aoCriar(igual); // já existe: só escolhe
    setCriando(true);
    setErro(null);
    const res = await fetch("/api/categorias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: n, cor, tipo }) });
    setCriando(false);
    if (res.status === 409) {
      const j = (await res.json().catch(() => ({}))) as { erro?: string };
      return setErro(j.erro ? `${j.erro[0].toUpperCase()}${j.erro.slice(1)}.` : "Já existe uma categoria assim.");
    }
    if (!res.ok) return setErro("Não deu para criar. Tente de novo.");
    const { id } = (await res.json()) as { id: number };
    aoCriar({ id, nome: n, cor });
  }

  return (
    <div className="mt-3 rounded-painel border border-dashed border-texto p-4" role="group" aria-label="Nova categoria">
      <label htmlFor="nova-cat-nome" className="mb-1.5 block text-[14px] font-bold">Nome da nova categoria</label>
      <input
        id="nova-cat-nome"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void criar())}
        maxLength={40}
        autoFocus
        placeholder="Ex.: Pets, Bebidas, Presentes"
        className="min-h-11 w-full rounded-campo border border-linha bg-campo px-4 text-[15px] focus:border-texto focus:outline-none"
      />
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Cor">
        {livres.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={cor === c}
            aria-label={`Cor ${c}`}
            onClick={() => setCor(c)}
            className={`size-8 rounded-[6px] ring-texto ring-offset-2 ring-offset-fundo ${cor === c ? "ring-2" : ""}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo">
        {(["variavel", "fixo"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tipo === t}
            onClick={() => setTipo(t)}
            className={`min-h-11 rounded-campo border text-[14px] font-semibold ${tipo === t ? "border-texto bg-texto text-fundo" : "border-linha"}`}
          >
            {t === "fixo" ? "fixo (entra na meta)" : "variável"}
          </button>
        ))}
      </div>
      {erro && <p role="alert" className="mt-2 text-[13px] font-semibold text-estouro">{erro}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => void criar()} disabled={criando} className="min-h-11 flex-1 rounded-campo bg-texto font-bold text-fundo disabled:opacity-60">
          {criando ? "Criando…" : "Criar e escolher"}
        </button>
        <button type="button" onClick={aoCancelar} className="min-h-11 px-3 font-semibold text-apagado">Cancelar</button>
      </div>
    </div>
  );
}
export function TrocarCategoria({
  transacaoId,
  descricao,
  categoriaAtual,
  palpite,
  iaLigada = false,
  categorias,
  aoTerminar,
  atualizar = true,
}: {
  transacaoId: number;
  descricao: string;
  categoriaAtual: number | null;
  /** Gasto com palpite da IA: categoriaAtual é o palpite; aqui vêm as alternativas e a confiança. */
  palpite?: { alternativas: number[]; confianca: number | null };
  /** Mostra "Perguntar à IA" (só para gastos que podem ir para a IA: nunca Pix para pessoas). */
  iaLigada?: boolean;
  categorias: OpcaoCategoria[];
  aoTerminar: (mensagem: string) => void;
  /** false: quem chamou recarrega a lista (ex.: depois de animar a saída do item). */
  atualizar?: boolean;
}) {
  const router = useRouter();
  const [escolhida, setEscolhida] = useState<number | null>(categoriaAtual);
  const [usarSempre, setUsarSempre] = useState(categoriaAtual === null || palpite !== undefined);
  // Palpite: o que veio da importação (palpite + categoriaAtual) ou o que você pediu agora ("Perguntar à IA").
  const [perguntado, setPerguntado] = useState<{ categoriaId: number; confianca: number; alternativas: number[] } | null>(null);
  const [perguntando, setPerguntando] = useState(false);
  const [respostaIA, setRespostaIA] = useState<string | null>(null);
  const atualPalpite = perguntado ?? (palpite && categoriaAtual !== null ? { categoriaId: categoriaAtual, confianca: palpite.confianca ?? 0, alternativas: palpite.alternativas } : null);
  const sugeridas = atualPalpite ? [atualPalpite.categoriaId, ...atualPalpite.alternativas.filter((a) => a !== atualPalpite.categoriaId)] : [];
  const podePerguntar = iaLigada && !ehTransferencia(descricao);

  async function perguntarIA() {
    setPerguntando(true);
    setRespostaIA(null);
    const res = await fetch(`/api/transacoes/${transacaoId}/sugestao`, { method: "POST" });
    setPerguntando(false);
    if (res.status === 401) return router.push("/entrar?next=/gastos");
    const s = (await res.json().catch(() => null)) as
      | { ok: true; categoriaId: number; confianca: number; alternativas: number[] }
      | { ok: false; mensagem: string }
      | null;
    if (!s || !s.ok) return setRespostaIA(s?.mensagem ?? "A IA não respondeu agora.");
    setPerguntado(s);
    setEscolhida(s.categoriaId);
    const nome = categorias.find((c) => c.id === s.categoriaId)?.nome ?? "";
    setRespostaIA(`A IA sugere ${nome} (${Math.round(s.confianca * 100)}% de certeza). Clique em "Salvar categoria" para aplicar.`);
  }
  const [verTodas, setVerTodas] = useState(sugeridas.length === 0);
  const [padrao, setPadrao] = useState(() => sugerirPadrao(descricao));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [criadas, setCriadas] = useState<OpcaoCategoria[]>([]);
  const [criando, setCriando] = useState(false);
  const todas = [...categorias, ...criadas.filter((c) => !categorias.some((x) => x.id === c.id))];
  // Com palpite: sugeridas primeiro (palpite, alternativas); o resto aparece em "outra…".
  const opcoes = verTodas
    ? [...sugeridas.map((id) => todas.find((c) => c.id === id)).filter((c): c is OpcaoCategoria => !!c), ...todas.filter((c) => !sugeridas.includes(c.id))]
    : [
        ...sugeridas.map((id) => todas.find((c) => c.id === id)).filter((c): c is OpcaoCategoria => !!c),
        ...criadas.filter((c) => !sugeridas.includes(c.id)), // criada agora aparece mesmo no modo "só sugestões"
      ];

  async function salvar() {
    if (escolhida === null) return setErro("Escolha uma categoria.");
    setSalvando(true);
    setErro(null);
    const res = await fetch(`/api/transacoes/${transacaoId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoriaId: escolhida, ...(usarSempre ? { criarRegra: { padrao } } : {}) }),
    });
    setSalvando(false);
    if (res.status === 401) return router.push("/entrar?next=/gastos");
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { erro?: string };
      return setErro(j.erro ? `Não deu para salvar: ${j.erro}.` : "Não deu para salvar. Tente de novo.");
    }
    const { aplicadaEm } = (await res.json()) as { aplicadaEm: number };
    const nome = todas.find((c) => c.id === escolhida)?.nome ?? "";
    aoTerminar(
      usarSempre
        ? `Agora em ${nome}. Regra criada${aplicadaEm > 0 ? ` e aplicada em mais ${aplicadaEm} gasto${aplicadaEm > 1 ? "s" : ""}` : ""}.`
        : `Agora em ${nome}.`,
    );
    if (atualizar) router.refresh();
  }

  return (
    <div>
      <fieldset>
        <legend className="mb-2 text-[14px] font-bold">Categoria</legend>
        {palpite && !perguntado && (
          <p className="mb-2 text-[13px] text-apagado">
            A IA chutou a categoria{palpite.confianca !== null ? ` (${Math.round(palpite.confianca * 100)}% de certeza)` : ""}. Confirme ou troque.
          </p>
        )}
        {podePerguntar && !palpite && (
          <button
            type="button"
            onClick={() => void perguntarIA()}
            disabled={perguntando}
            className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-campo border-[1.5px] border-texto px-4 text-[14px] font-bold disabled:opacity-60"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z" /></svg>
            {perguntando ? "A IA está pensando…" : "Perguntar à IA"}
          </button>
        )}
        {respostaIA && (
          <p role="status" className="mb-3 rounded-campo bg-campo px-3 py-2 text-[13px] font-semibold">
            {respostaIA}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {opcoes.map((c) => {
            const ativo = escolhida === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={ativo}
                onClick={() => setEscolhida(c.id)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-[14px] font-semibold ${
                  ativo ? "border-texto bg-texto text-fundo" : "border-linha hover:border-texto hover:bg-campo"
                }`}
              >
                <span className="size-2.5 rounded-[2px]" style={{ background: c.cor }} aria-hidden="true" />
                {c.nome}
                {atualPalpite?.categoriaId === c.id && (
                  <span className={`rounded-[3px] px-1 text-[10px] font-extrabold tracking-[0.06em] ${ativo ? "bg-fundo text-texto" : "bg-texto text-fundo"}`}>IA</span>
                )}
                {ativo && <span aria-hidden="true">✓</span>}
              </button>
            );
          })}
          {!verTodas && (
            <button
              type="button"
              onClick={() => setVerTodas(true)}
              className="inline-flex min-h-11 items-center rounded-full border border-dashed border-texto px-3.5 text-[14px] font-semibold hover:bg-campo"
            >
              outra…
            </button>
          )}
          {!criando && (
            <button
              type="button"
              onClick={() => setCriando(true)}
              className="inline-flex min-h-11 items-center rounded-full border border-dashed border-texto px-3.5 text-[14px] font-semibold hover:bg-campo"
            >
              + Nova categoria
            </button>
          )}
        </div>
        {criando && (
          <NovaCategoria
            existentes={todas}
            aoCancelar={() => setCriando(false)}
            aoCriar={(c) => {
              setCriadas((xs) => (xs.some((x) => x.id === c.id) ? xs : [...xs, c]));
              setEscolhida(c.id);
              setCriando(false);
            }}
          />
        )}
      </fieldset>

      <label className="mt-4 flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" checked={usarSempre} onChange={(e) => setUsarSempre(e.target.checked)} className="size-5 accent-[var(--fg)]" />
        Usar sempre para gastos que contêm
      </label>
      {usarSempre && (
        <input
          aria-label="Trecho da descrição para a regra"
          value={padrao}
          onChange={(e) => setPadrao(e.target.value)}
          maxLength={80}
          className="valor min-h-11 w-full rounded-campo border border-linha bg-campo px-4 text-[15px] font-semibold uppercase focus:border-texto focus:outline-none"
        />
      )}

      {erro && <p role="alert" className="mt-3 text-[14px] font-semibold text-estouro">{erro}</p>}
      <button
        type="button"
        onClick={() => void salvar()}
        disabled={salvando || escolhida === null}
        className="mt-4 min-h-12 w-full rounded-campo bg-texto font-bold text-fundo disabled:opacity-50"
      >
        {salvando ? "Salvando…" : "Salvar categoria"}
      </button>
    </div>
  );
}
