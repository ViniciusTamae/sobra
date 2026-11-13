"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { isAbaAtiva } from "./nav";
import { Logo } from "./Logo";
import { SairButton } from "./SairButton";

/**
 * Menu lateral do computador. A bolinha no topo fixa ou solta o menu:
 *   ● fixo  → sempre aberto, ocupa o espaço dele;
 *   ○ solto → some; levar o mouse à borda esquerda abre por cima do conteúdo, e tirar fecha.
 * O estado vive em <html data-menu="solto"> (aplicado antes da pintura pelo script do layout raiz,
 * a partir do localStorage), então o CSS cuida do visual e nada pisca ao abrir.
 */
const EVENTO = "sobra-menu";
const lerSolto = () => document.documentElement.dataset.menu === "solto";
function assinar(aviso: () => void) {
  window.addEventListener(EVENTO, aviso);
  return () => window.removeEventListener(EVENTO, aviso);
}
function alternarFixo() {
  const soltar = !lerSolto();
  if (soltar) document.documentElement.dataset.menu = "solto";
  else delete document.documentElement.dataset.menu;
  try {
    localStorage.setItem("sobra-menu", soltar ? "solto" : "fixo");
  } catch {}
  window.dispatchEvent(new Event(EVENTO));
}

/** Linha embaixo do nome: cresce da esquerda ao ficar ativa; aparece pela metade ao passar o mouse. */
function Rotulo({ texto, ativa }: { texto: string; ativa: boolean }) {
  return (
    <span className="relative whitespace-nowrap">
      {texto}
      <span
        aria-hidden="true"
        className={`absolute -bottom-1.5 left-0 h-[2px] w-full origin-left rounded-full bg-texto transition-transform duration-300 ease-[cubic-bezier(.2,.7,.2,1)] ${
          ativa ? "scale-x-100" : "scale-x-0 group-hover:scale-x-50"
        }`}
      />
    </span>
  );
}

const PRINCIPAIS = [
  { href: "/", label: "Mês" },
  { href: "/gastos", label: "Gastos" },
  { href: "/importar", label: "Importar" },
] as const;

export function SideNav() {
  const pathname = usePathname();
  const solto = useSyncExternalStore(assinar, lerSolto, () => false);
  const item = (ativa: boolean) =>
    `group inline-flex min-h-11 items-center text-[15px] transition-colors duration-200 ${ativa ? "font-bold text-texto" : "text-apagado hover:text-texto"}`;
  const ajustesAtiva = isAbaAtiva("/ajustes", pathname);

  return (
    // Fixo: ocupa a coluna. Solto: sai do fluxo; a faixa de 16 px na borda esquerda é a área que abre o menu.
    <div className="group/menu sticky top-0 hidden h-dvh shrink-0 min-[760px]:block menu-solto:fixed menu-solto:left-0 menu-solto:z-40 menu-solto:w-4">
      {/* Dica visual da borda quando solto */}
      <span aria-hidden="true" className="absolute top-1/2 left-1 hidden h-12 w-[3px] -translate-y-1/2 rounded-full bg-linha transition-opacity duration-200 group-hover/menu:opacity-0 menu-solto:block" />

      <nav
        aria-label="Principal"
        className="flex h-dvh w-[200px] flex-col bg-lateral px-6 py-10 transition-[translate,box-shadow] delay-150 duration-300 ease-[cubic-bezier(.2,.7,.2,1)] menu-solto:absolute menu-solto:top-0 menu-solto:left-0 menu-solto:-translate-x-full menu-solto:group-hover/menu:translate-x-0 menu-solto:group-hover/menu:shadow-[8px_0_32px_rgb(0_0_0/0.18)] menu-solto:group-hover/menu:delay-0 menu-solto:group-has-[:focus-visible]/menu:translate-x-0"
      >
        <div className="flex items-center justify-between gap-2">
          <Link href="/" aria-label="sobra — início" className="text-[28px] text-texto">
            <Logo />
          </Link>
          {/* Bolinha: preenchida = menu fixo; vazia = some e abre ao passar o mouse na borda. */}
          <button
            type="button"
            onClick={alternarFixo}
            aria-pressed={!solto}
            aria-label="Fixar menu aberto"
            title={solto ? "Menu solto: abre ao passar o mouse na borda. Clique para fixar." : "Menu fixo. Clique para soltar (ele some e abre ao passar o mouse na borda)."}
            className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-campo"
          >
            <span
              aria-hidden="true"
              className={`block size-3 rounded-full border-2 border-texto transition-[background-color,transform] duration-200 ${solto ? "bg-transparent" : "bg-texto"}`}
            />
          </button>
        </div>

        <ul className="mt-10 flex flex-col gap-1">
          {PRINCIPAIS.map((aba) => {
            const ativa = isAbaAtiva(aba.href, pathname);
            return (
              <li key={aba.href}>
                <Link href={aba.href} aria-current={ativa ? "page" : undefined} className={item(ativa)}>
                  <Rotulo texto={aba.label} ativa={ativa} />
                </Link>
              </li>
            );
          })}
        </ul>

        {/* Pé: configuração e conta */}
        <div className="mt-auto flex flex-col items-start gap-1 border-t border-linha pt-4">
          <Link href="/ajustes" aria-current={ajustesAtiva ? "page" : undefined} className={item(ajustesAtiva)}>
            <Rotulo texto="Ajustes" ativa={ajustesAtiva} />
          </Link>
          <SairButton className="group text-[15px] text-apagado transition-colors duration-200 hover:text-texto">
            <Rotulo texto="Sair" ativa={false} />
          </SairButton>
        </div>
      </nav>
    </div>
  );
}
