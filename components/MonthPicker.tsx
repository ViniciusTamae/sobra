"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { nomeMes } from "@/lib/format";

const ABREV = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function Seta({ direcao }: { direcao: "esq" | "dir" }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
    >
      <path
        d={direcao === "esq" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Seletor de mês no estilo do app (a lista nativa do sistema não tinha estilo).
 * ‹ mês › para andar um mês; tocar no nome abre a grade do ano (meses com dados têm um ponto).
 * Teclado: setas andam na grade, Enter escolhe, Esc fecha.
 */
export function MonthPicker({ mes, meses }: { mes: string; meses: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [aberto, setAberto] = useState(false);
  const [ano, setAno] = useState(Number(mes.slice(0, 4)));
  const [foco, setFoco] = useState(mes);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const grade = useRef<HTMLDivElement>(null);
  const idPainel = useId();
  const comDados = new Set(meses);

  useEffect(() => {
    const id = window.setTimeout(() => delete document.documentElement.dataset.direcaoMes, 400);
    return () => window.clearTimeout(id);
  }, [mes]);

  function ir(novo: string) {
    // Direção da troca: o nome do mês novo entra do lado da seta (CSS .nome-do-mes)
    document.documentElement.dataset.direcaoMes = novo > mes ? "proximo" : novo < mes ? "anterior" : "";
    const p = new URLSearchParams(params);
    p.set("mes", novo);
    p.delete("categoria");
    router.push(`${pathname}?${p.toString()}`);
  }

  function abrir() {
    setAno(Number(mes.slice(0, 4)));
    setFoco(mes);
    setAberto(true);
  }

  function fechar(voltarFoco = true) {
    setAberto(false);
    if (voltarFoco) botao.current?.focus();
  }

  function escolher(m: string) {
    fechar();
    if (m !== mes) ir(m);
  }

  // Fecha ao clicar fora
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node))
        fechar(false);
    };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberto]);

  // Foco acompanha o mês destacado na grade
  useEffect(() => {
    if (!aberto) return;
    grade.current
      ?.querySelector<HTMLButtonElement>(`[data-mes="${foco}"]`)
      ?.focus();
  }, [aberto, foco, ano]);

  function teclado(e: React.KeyboardEvent) {
    const passo = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[
      e.key
    ];
    if (e.key === "Escape") {
      e.preventDefault();
      fechar();
    } else if (passo !== undefined) {
      e.preventDefault();
      const novo = somarMeses(foco, passo);
      setFoco(novo);
      setAno(Number(novo.slice(0, 4)));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const novo = `${ano}-${e.key === "Home" ? "01" : "12"}`;
      setFoco(novo);
    }
  }

  const botaoSeta =
    "grid size-11 place-items-center rounded-full text-apagado hover:bg-campo hover:text-texto";

  return (
    <div ref={raiz} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => ir(somarMeses(mes, -1))}
        aria-label={`Mês anterior: ${nomeMes(somarMeses(mes, -1))}`}
        className={botaoSeta}
      >
        <Seta direcao="esq" />
      </button>

      <button
        ref={botao}
        type="button"
        onClick={() => (aberto ? fechar() : abrir())}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-controls={idPainel}
        aria-label={`Mês: ${nomeMes(mes)}. Escolher outro mês`}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[17px] font-bold ${aberto ? "bg-campo" : "hover:bg-campo"}`}
      >
        <span className="nome-do-mes inline-block min-[760px]:hidden">{nomeMes(mes, true)}</span>
        <span className="nome-do-mes hidden min-[760px]:inline-block">{nomeMes(mes)}</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className={`transition-transform ${aberto ? "rotate-180" : ""}`}
        >
          <path d="M5 8h14l-7 9z" />
        </svg>
      </button>

      <button
        type="button"
        onClick={() => ir(somarMeses(mes, 1))}
        aria-label={`Próximo mês: ${nomeMes(somarMeses(mes, 1))}`}
        className={botaoSeta}
      >
        <Seta direcao="dir" />
      </button>

      {aberto && (
        <div
          id={idPainel}
          role="dialog"
          aria-label="Escolher mês"
          onKeyDown={teclado}
          className="absolute top-full right-0 z-30 mt-2 w-[296px] rounded-painel border border-linha bg-fundo p-4 shadow-[0_12px_32px_rgba(0,0,0,0.25)] min-[760px]:right-auto min-[760px]:left-0"
        >
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setAno((a) => a - 1)}
              aria-label={`Ano anterior: ${ano - 1}`}
              className={botaoSeta}
            >
              <Seta direcao="esq" />
            </button>
            <span className="valor text-[17px] font-bold" aria-live="polite">
              {ano}
            </span>
            <button
              type="button"
              onClick={() => setAno((a) => a + 1)}
              aria-label={`Próximo ano: ${ano + 1}`}
              className={botaoSeta}
            >
              <Seta direcao="dir" />
            </button>
          </div>

          <div
            ref={grade}
            role="grid"
            aria-label={`Meses de ${ano}`}
            className="flex flex-col gap-1.5"
          >
            {[0, 1, 2, 3].map((linha) => (
              <div key={linha} role="row" className="grid grid-cols-3 gap-1.5">
                {ABREV.slice(linha * 3, linha * 3 + 3).map((abrev, j) => {
                  const i = linha * 3 + j;
                  const m = `${ano}-${String(i + 1).padStart(2, "0")}`;
                  const atual = m === mes;
                  const temDados = comDados.has(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      data-mes={m}
                      role="gridcell"
                      aria-selected={atual}
                      aria-label={`${nomeMes(m)}${temDados ? ", com dados" : ""}`}
                      tabIndex={m === foco ? 0 : -1}
                      onClick={() => escolher(m)}
                      onKeyDown={(e) =>
                        e.key === "Enter" && (e.preventDefault(), escolher(m))
                      }
                      className={`relative flex min-h-11 flex-col items-center justify-center rounded-[8px] text-[15px] capitalize ${
                        atual
                          ? "bg-texto font-bold text-fundo"
                          : temDados
                            ? "font-semibold hover:bg-campo"
                            : "text-apagado hover:bg-campo hover:text-texto"
                      }`}
                    >
                      {abrev}
                      {temDados && (
                        <span
                          className={`absolute bottom-1.5 size-1 rounded-full ${atual ? "bg-fundo" : "bg-texto"}`}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-apagado">
            <span
              className="mr-1 inline-block size-1 translate-y-[-2px] rounded-full bg-texto align-middle"
              aria-hidden="true"
            />
            meses com gastos importados
          </p>
        </div>
      )}
    </div>
  );
}
