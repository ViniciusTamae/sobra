"use client";

import { useRef, useState } from "react";

type Mensagem = { papel: "voce" | "ia"; texto: string; fonte?: "ia" | "app" };

const SUGESTOES = ["Onde eu corto primeiro?", "Minhas assinaturas pesam muito?", "Quanto antes eu chego na meta?"];

/**
 * "Como guardar mais": conversa curta com a IA sobre onde cortar para a reserva chegar antes.
 * A IA só vê os números do app (lib/conselho-reserva.ts); se citar número que não existe, o app responde no lugar.
 * A conversa vive só nesta tela (nada é gravado).
 */
export function ComoGuardarMais({ iaLigada }: { iaLigada: boolean }) {
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  async function perguntar(pergunta: string) {
    if (pensando) return;
    const historico = mensagens.map(({ papel, texto }) => ({ papel, texto }));
    const minha = pergunta.trim();
    setErro(null);
    if (minha) setMensagens((m) => [...m, { papel: "voce", texto: minha }]);
    setTexto("");
    setPensando(true);
    const res = await fetch("/api/reserva/conselho", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(minha ? { pergunta: minha } : {}), historico }),
    }).catch(() => null);
    setPensando(false);
    const j = res?.ok ? ((await res.json().catch(() => null)) as { texto: string; fonte: "ia" | "app" } | null) : null;
    if (!j) return setErro("Não deu para responder agora. Tente de novo.");
    setMensagens((m) => [...m, { papel: "ia", texto: j.texto, fonte: j.fonte }]);
    requestAnimationFrame(() => fim.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  return (
    <section aria-labelledby="como-guardar" className="rounded-painel border border-linha p-5">
      <h2 id="como-guardar" className="text-[17px] font-bold">
        Como guardar mais
      </h2>
      <p className="mt-1 text-[14px] text-apagado">
        {iaLigada
          ? "A IA olha seus gastos dos últimos meses e diz onde cortar para a meta chegar antes. Os valores são calculados pelo app."
          : "O app olha seus gastos dos últimos meses e diz onde cortar para a meta chegar antes."}
      </p>

      {mensagens.length === 0 ? (
        <button
          type="button"
          onClick={() => void perguntar("")}
          disabled={pensando}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-campo bg-texto px-5 text-[15px] font-bold text-fundo disabled:opacity-60"
        >
          {pensando ? "Pensando…" : "Pedir dicas"}
        </button>
      ) : (
        <ol className="mt-4 flex flex-col gap-3" aria-live="polite" aria-label="Conversa">
          {mensagens.map((m, i) => (
            <li key={i} className={m.papel === "voce" ? "self-end max-w-[85%]" : "max-w-[95%]"}>
              <p className="sr-only">{m.papel === "voce" ? "Você:" : m.fonte === "ia" ? "IA:" : "Sobra:"}</p>
              <p className={`rounded-campo px-4 py-3 text-[15px] leading-[1.45] ${m.papel === "voce" ? "bg-texto text-fundo" : "bg-campo"}`} data-testid={m.papel === "ia" ? "resposta-reserva" : undefined}>
                {m.texto}
              </p>
              {m.papel === "ia" && m.fonte === "app" && iaLigada && <p className="mt-1 text-[12px] text-apagado">Resposta do app (a da IA não passou na conferência dos números).</p>}
            </li>
          ))}
          {pensando && <li className="text-[14px] text-apagado">Pensando…</li>}
        </ol>
      )}
      <div ref={fim} />

      {mensagens.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {SUGESTOES.map((s) => (
              <button key={s} type="button" disabled={pensando} onClick={() => void perguntar(s)} className="inline-flex min-h-11 items-center rounded-full border border-linha px-3.5 text-[14px] font-semibold hover:border-texto disabled:opacity-60">
                {s}
              </button>
            ))}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (texto.trim()) void perguntar(texto);
            }}
          >
            <label htmlFor="pergunta-reserva" className="sr-only">
              Sua pergunta sobre a reserva
            </label>
            <input
              id="pergunta-reserva"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={400}
              placeholder="Pergunte sobre a sua reserva"
              autoComplete="off"
              className="min-h-11 min-w-0 flex-1 rounded-campo border border-linha bg-campo px-4 text-[15px] focus:border-texto focus:outline-none"
            />
            <button type="submit" disabled={pensando || !texto.trim()} className="min-h-11 shrink-0 rounded-campo bg-texto px-4 font-bold text-fundo disabled:opacity-50">
              Perguntar
            </button>
          </form>
        </>
      )}
      {erro && (
        <p role="alert" className="mt-3 text-[14px] font-semibold text-estouro">
          {erro}
        </p>
      )}
    </section>
  );
}
