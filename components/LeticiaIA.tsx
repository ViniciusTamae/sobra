"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { hojeSP } from "@/lib/format";
import { NOME, PERGUNTAS_PRONTAS, type Assunto, type Aviso } from "@/lib/leticia";
import { TELAS, type Tela } from "@/lib/leticia-guia";

type Mensagem = { papel: "voce" | "ia"; texto: string; tela?: Tela | null; fonte?: "ia" | "app"; iaLigada?: boolean };

/** Outras telas abrem a LeticiaIA já numa pergunta (ex.: Reserva → "Como guardar mais dinheiro?"). */
export const EVENTO_ABRIR = "leticia:abrir";
export function abrirLeticia(assunto?: Exclude<Assunto, "livre">) {
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR, { detail: { assunto } }));
}

const CHAVE_AVISO = "sobra.leticia.aviso-fechado";
function avisoJaFechado(texto: string): boolean {
  try {
    // "sem-aviso": os testes ponta a ponta das outras telas desligam o aviso (tests/e2e/helpers.ts entrar)
    if (localStorage.getItem("sobra.leticia.sem-aviso")) return true;
    return localStorage.getItem(CHAVE_AVISO) === `${hojeSP()}|${texto}`;
  } catch {
    return false;
  }
}
function fecharAvisoHoje(texto: string) {
  try {
    localStorage.setItem(CHAVE_AVISO, `${hojeSP()}|${texto}`);
  } catch {
    /* sem armazenamento: o aviso volta na próxima visita, sem problema */
  }
}

/**
 * LeticiaIA: botão no canto da tela (todas as telas), aviso quando há algo relevante e a conversa.
 * A IA só vê números do app e o guia de como ele funciona (lib/leticia.ts); a conversa vive só aqui.
 * No celular, sobe acima dos botões fixos de baixo das telas (data-fixo-embaixo).
 */
export function LeticiaIA() {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fim = useRef<HTMLDivElement>(null);
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  // Aviso do canto: uma vez por visita, só se houver algo relevante e você não fechou hoje.
  useEffect(() => {
    let vivo = true;
    fetch("/api/leticia/aviso")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { aviso: Aviso | null } | null) => {
        if (vivo && j?.aviso && !avisoJaFechado(j.aviso.texto)) setAviso(j.aviso);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);

  const perguntar = useCallback(
    async (pergunta: string, assunto?: Exclude<Assunto, "livre">) => {
      if (pensando) return;
      const historico = mensagens.map(({ papel, texto }) => ({ papel, texto }));
      const minha = pergunta.trim();
      setErro(null);
      setMensagens((m) => [...m, { papel: "voce", texto: minha }]);
      setTexto("");
      setPensando(true);
      requestAnimationFrame(() => fim.current?.scrollIntoView({ block: "nearest" }));
      const res = await fetch("/api/leticia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(assunto ? { assunto, historico } : { pergunta: minha, historico }),
      }).catch(() => null);
      setPensando(false);
      const j = res?.ok ? ((await res.json().catch(() => null)) as Omit<Mensagem, "papel"> | null) : null;
      if (!j) return setErro("Não deu para responder agora. Tente de novo.");
      setMensagens((m) => [...m, { papel: "ia", ...j }]);
      requestAnimationFrame(() => fim.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    },
    [mensagens, pensando],
  );

  const abrir = useCallback(
    (assunto?: Exclude<Assunto, "livre">) => {
      setAberto(true);
      const pronta = PERGUNTAS_PRONTAS.find((p) => p.assunto === assunto);
      if (pronta) void perguntar(pronta.texto, pronta.assunto);
    },
    [perguntar],
  );

  useEffect(() => {
    const ouvir = (e: Event) => abrir((e as CustomEvent<{ assunto?: Exclude<Assunto, "livre"> }>).detail?.assunto);
    window.addEventListener(EVENTO_ABRIR, ouvir);
    return () => window.removeEventListener(EVENTO_ABRIR, ouvir);
  }, [abrir]);

  function fecharAviso() {
    if (aviso) fecharAvisoHoje(aviso.texto);
    setAviso(null);
  }

  return (
    <>
      {/* pointer-events-none: só o botão e o aviso recebem clique (o espaço em volta não bloqueia a tela) */}
      <div className="pointer-events-none fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-end gap-2 *:pointer-events-auto max-[759px]:[:root:has([data-fixo-embaixo])_&]:bottom-[calc(10rem+env(safe-area-inset-bottom))] min-[760px]:right-8 min-[760px]:bottom-8">
        {aviso && !aberto && (
          <aside aria-label={`Aviso da ${NOME}`} aria-live="polite" className="leticia-aviso relative w-[min(300px,calc(100vw-2rem))] rounded-painel border border-linha bg-fundo p-4 pr-10 shadow-[0_8px_28px_rgba(0,0,0,0.18)]">
            <p className="text-[12px] font-extrabold tracking-[0.06em] text-apagado">{NOME}</p>
            <p className="mt-1 text-[14px] leading-[1.4]">{aviso.texto}</p>
            {aviso.tela ? (
              <Link href={aviso.tela} onClick={fecharAviso} className="mt-3 inline-flex min-h-10 items-center rounded-campo bg-texto px-3.5 text-[14px] font-bold text-fundo">
                Abrir {TELAS[aviso.tela]}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const a = aviso.assunto ?? undefined;
                  fecharAviso();
                  abrir(a);
                }}
                className="mt-3 inline-flex min-h-10 items-center rounded-campo bg-texto px-3.5 text-[14px] font-bold text-fundo"
              >
                Perguntar à {NOME}
              </button>
            )}
            <button type="button" onClick={fecharAviso} aria-label="Fechar aviso" className="absolute top-1.5 right-1.5 grid size-10 place-items-center text-[20px] text-apagado">
              ×
            </button>
          </aside>
        )}
        <button
          type="button"
          onClick={() => abrir()}
          aria-haspopup="dialog"
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-texto pr-5 pl-2 text-[15px] font-bold text-fundo shadow-[0_6px_20px_rgba(0,0,0,0.22)]"
        >
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-fundo text-[15px] font-extrabold text-texto">
            L
          </span>
          {NOME}
        </button>
      </div>

      <dialog
        ref={dialogo}
        onClose={() => setAberto(false)}
        onClick={(e) => e.target === dialogo.current && setAberto(false)}
        aria-label={NOME}
        className="m-0 mt-auto h-[88dvh] max-h-[88dvh] w-full max-w-none overflow-hidden rounded-t-[16px] bg-fundo p-0 text-texto backdrop:bg-black/40 min-[760px]:mt-auto min-[760px]:mr-8 min-[760px]:mb-8 min-[760px]:ml-auto min-[760px]:h-[min(680px,calc(100dvh-4rem))] min-[760px]:w-[420px] min-[760px]:rounded-painel min-[760px]:backdrop:bg-black/15"
      >
        <div className="flex h-full flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-linha px-5 pt-5 pb-3">
            <div>
              <h2 className="text-[20px] font-bold">{NOME}</h2>
              <p className="text-[13px] text-apagado">Responde com os números do app e explica como ele funciona. Nada da conversa é gravado.</p>
            </div>
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center text-[22px] text-apagado">
              ×
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            {/* Antes da conversa, as perguntas aparecem todas; depois, viram uma faixa que rola para o lado */}
            <div
              className={`flex gap-2 ${mensagens.length ? "-mx-5 flex-nowrap overflow-x-auto px-5 pb-1 [scrollbar-width:none]" : "flex-wrap"}`}
              role="group"
              aria-label="Perguntas prontas"
            >
              {PERGUNTAS_PRONTAS.map((p) => (
                <button
                  key={p.assunto}
                  type="button"
                  disabled={pensando}
                  onClick={() => void perguntar(p.texto, p.assunto)}
                  className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-linha px-3.5 text-left text-[14px] font-semibold whitespace-nowrap hover:border-texto disabled:opacity-60"
                >
                  {p.texto}
                </button>
              ))}
            </div>

            {mensagens.length > 0 && (
              <ol className="mt-5 flex flex-col gap-3" aria-live="polite" aria-label="Conversa">
                {mensagens.map((m, i) => (
                  <li key={i} className={m.papel === "voce" ? "max-w-[85%] self-end" : "max-w-[95%]"}>
                    <p className="sr-only">{m.papel === "voce" ? "Você:" : m.fonte === "ia" ? `${NOME}:` : "Sobra:"}</p>
                    <p
                      className={`rounded-campo px-4 py-3 text-[15px] leading-[1.45] ${m.papel === "voce" ? "bg-texto text-fundo" : "bg-campo"}`}
                      data-testid={m.papel === "ia" ? "resposta-leticia" : undefined}
                    >
                      {m.texto}
                    </p>
                    {m.papel === "ia" && m.tela && (
                      <Link
                        href={m.tela}
                        onClick={() => setAberto(false)}
                        className="mt-2 inline-flex min-h-10 items-center rounded-campo border-[1.5px] border-texto px-3.5 text-[14px] font-bold"
                      >
                        Abrir {TELAS[m.tela]}
                      </Link>
                    )}
                    {m.papel === "ia" && m.fonte === "app" && m.iaLigada && (
                      <p className="mt-1 text-[12px] text-apagado">Resposta do app (a da IA não passou na conferência dos números).</p>
                    )}
                  </li>
                ))}
                {pensando && <li className="text-[14px] text-apagado">Pensando…</li>}
              </ol>
            )}
            {erro && (
              <p role="alert" className="mt-3 text-[14px] font-semibold text-estouro">
                {erro}
              </p>
            )}
            <div ref={fim} />
          </div>

          <form
            className="flex gap-2 border-t border-linha px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
            onSubmit={(e) => {
              e.preventDefault();
              if (texto.trim()) void perguntar(texto);
            }}
          >
            <label htmlFor="pergunta-leticia" className="sr-only">
              Sua pergunta para a {NOME}
            </label>
            <input
              id="pergunta-leticia"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={400}
              placeholder="Escreva sua pergunta"
              autoComplete="off"
              className="min-h-11 min-w-0 flex-1 rounded-campo border border-linha bg-campo px-4 text-[15px] focus:border-texto focus:outline-none"
            />
            <button type="submit" disabled={pensando || !texto.trim()} className="min-h-11 shrink-0 rounded-campo bg-texto px-4 font-bold text-fundo disabled:opacity-50">
              Perguntar
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
