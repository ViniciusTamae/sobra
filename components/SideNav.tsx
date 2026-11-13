"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { isAbaAtiva } from "./nav";
import { Logo } from "./Logo";
import { SairButton } from "./SairButton";
import { IconeAjustes, IconeGastos, IconeImportar, IconeMes, IconeRecolher, IconeReserva, IconeSair } from "./IconesNav";

/**
 * Estado "recolhido" vive em <html data-menu="fechado"> (aplicado antes da pintura pelo script do
 * layout raiz, a partir do localStorage), então o CSS cuida do visual e nada pisca ao abrir.
 */
const EVENTO = "sobra-menu";
const lerFechado = () => document.documentElement.dataset.menu === "fechado";
function assinar(aviso: () => void) {
  window.addEventListener(EVENTO, aviso);
  return () => window.removeEventListener(EVENTO, aviso);
}
function alternarMenu() {
  const fechar = !lerFechado();
  if (fechar) document.documentElement.dataset.menu = "fechado";
  else delete document.documentElement.dataset.menu;
  try {
    localStorage.setItem("sobra-menu", fechar ? "fechado" : "aberto");
  } catch {}
  window.dispatchEvent(new Event(EVENTO));
}

/** Linha embaixo do nome: cresce da esquerda ao ficar ativa; aparece pela metade ao passar o mouse. */
function Sublinhado({ ativa }: { ativa: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute -bottom-1.5 left-0 h-[2px] w-full origin-left rounded-full bg-texto transition-transform duration-300 ease-[cubic-bezier(.2,.7,.2,1)] ${
        ativa ? "scale-x-100" : "scale-x-0 group-hover:scale-x-50"
      }`}
    />
  );
}

function Rotulo({ icone, texto, ativa }: { icone: ReactNode; texto: string; ativa: boolean }) {
  return (
    <span className="relative inline-flex items-center gap-3">
      <span className="hidden menu-fechado:inline-flex">{icone}</span>
      <span className="whitespace-nowrap menu-fechado:sr-only">{texto}</span>
      <Sublinhado ativa={ativa} />
    </span>
  );
}

const PRINCIPAIS = [
  { href: "/", label: "Mês", icone: <IconeMes /> },
  { href: "/reserva", label: "Reserva", icone: <IconeReserva /> },
  { href: "/gastos", label: "Gastos", icone: <IconeGastos /> },
  { href: "/importar", label: "Importar", icone: <IconeImportar /> },
] as const;

/** Menu lateral do computador: abas em cima; Ajustes e Sair no pé. O botão « recolhe para uma faixa só com ícones. */
export function SideNav() {
  const pathname = usePathname();
  const fechado = useSyncExternalStore(assinar, lerFechado, () => false);
  const item = (ativa: boolean) =>
    `group inline-flex min-h-11 items-center text-[15px] transition-colors duration-200 ${ativa ? "font-bold text-texto" : "text-apagado hover:text-texto"}`;
  const ajustesAtiva = isAbaAtiva("/ajustes", pathname);

  return (
    <nav
      aria-label="Principal"
      className="sticky top-0 hidden h-dvh w-[200px] shrink-0 flex-col overflow-hidden bg-lateral px-6 py-10 transition-[width,padding] duration-300 ease-[cubic-bezier(.2,.7,.2,1)] min-[760px]:flex menu-fechado:w-[72px] menu-fechado:px-3"
    >
      <div className="flex items-center justify-between gap-2 menu-fechado:flex-col menu-fechado:gap-5">
        <Link href="/" aria-label="sobra — início" className="text-[28px] text-texto">
          <Logo className="menu-fechado:hidden" />
          <span aria-hidden="true" className="hidden size-10 place-items-center rounded-[8px] bg-[#000] text-[22px] font-black text-white menu-fechado:grid">
            S
          </span>
        </Link>
        <button
          type="button"
          onClick={alternarMenu}
          aria-expanded={!fechado}
          aria-label={fechado ? "Abrir menu" : "Recolher menu"}
          title={fechado ? "Abrir menu" : "Recolher menu"}
          className="grid size-9 shrink-0 place-items-center rounded-campo text-apagado transition-colors hover:bg-campo hover:text-texto"
        >
          <span className="transition-transform duration-300 menu-fechado:rotate-180">
            <IconeRecolher />
          </span>
        </button>
      </div>

      <ul className="mt-10 flex flex-col gap-1">
        {PRINCIPAIS.map((aba) => {
          const ativa = isAbaAtiva(aba.href, pathname);
          return (
            <li key={aba.href} className="flex menu-fechado:justify-center">
              <Link href={aba.href} aria-current={ativa ? "page" : undefined} title={fechado ? aba.label : undefined} className={item(ativa)}>
                <Rotulo icone={aba.icone} texto={aba.label} ativa={ativa} />
              </Link>
            </li>
          );
        })}
      </ul>

      {/* Pé: configuração e conta */}
      <div className="mt-auto flex flex-col items-start gap-1 border-t border-linha pt-4 menu-fechado:items-center">
        <Link href="/ajustes" aria-current={ajustesAtiva ? "page" : undefined} title={fechado ? "Ajustes" : undefined} className={item(ajustesAtiva)}>
          <Rotulo icone={<IconeAjustes />} texto="Ajustes" ativa={ajustesAtiva} />
        </Link>
        <SairButton className="group text-[15px] text-apagado transition-colors duration-200 hover:text-texto" title={fechado ? "Sair" : undefined}>
          <Rotulo icone={<IconeSair />} texto="Sair" ativa={false} />
        </SairButton>
      </div>
    </nav>
  );
}
