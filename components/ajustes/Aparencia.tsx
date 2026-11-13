"use client";

import { useEffect, useState } from "react";

type Tema = "auto" | "claro" | "escuro";
const CHAVE = "sobra-tema";
const OPCOES: [Tema, string][] = [
  ["auto", "Automático"],
  ["claro", "Claro"],
  ["escuro", "Escuro"],
];

function ler(): Tema {
  try {
    const t = localStorage.getItem(CHAVE);
    return t === "claro" || t === "escuro" ? t : "auto";
  } catch {
    return "auto";
  }
}

/** Mesma regra do script do <head>: escuro se escolhido, ou se automático e o sistema estiver escuro. */
function aplicar(t: Tema) {
  const sistemaEscuro = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", t === "escuro" || (t === "auto" && sistemaEscuro));
}

/** Aparência: Automático (segue o sistema) / Claro / Escuro. Guardado neste aparelho. */
export function Aparencia() {
  const [tema, setTema] = useState<Tema>("auto");

  useEffect(() => {
    // Lê a preferência salva depois de montar (no servidor não há localStorage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTema(ler());
  }, []);

  function escolher(t: Tema) {
    setTema(t);
    try {
      if (t === "auto") localStorage.removeItem(CHAVE);
      else localStorage.setItem(CHAVE, t);
    } catch {
      // modo privado: vale só nesta visita
    }
    aplicar(t);
  }

  return (
    <section aria-labelledby="aparencia">
      <h2 id="aparencia" className="text-[17px] font-bold">Aparência</h2>
      <div role="radiogroup" aria-labelledby="aparencia" className="mt-3 grid grid-cols-3 gap-1 rounded-campo bg-campo p-1">
        {OPCOES.map(([t, rotulo]) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tema === t}
            onClick={() => escolher(t)}
            className={`min-h-11 rounded-[6px] text-[15px] font-semibold ${tema === t ? "bg-texto text-fundo" : "hover:bg-fundo"}`}
          >
            {rotulo}
          </button>
        ))}
      </div>
    </section>
  );
}
