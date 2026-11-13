"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ABAS, isAbaAtiva } from "./nav";

/** Barra inferior do celular: 5 abas só com texto (Mês, Reserva, Gastos, Importar, Ajustes), ativa sublinhada. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Principal"
      className="min-[760px]:hidden fixed inset-x-0 bottom-0 z-10 bg-lateral pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5 px-1">
        {ABAS.map((aba) => {
          const ativa = isAbaAtiva(aba.href, pathname);
          return (
            <li key={aba.href}>
              <Link
                href={aba.href}
                aria-current={ativa ? "page" : undefined}
                className={`flex min-h-16 items-center justify-center text-[14px] min-[400px]:text-[15px] transition-colors duration-200 ${ativa ? "font-bold text-texto" : "text-apagado"}`}
              >
                <span className="relative">
                  {aba.label}
                  {/* Linha embaixo do nome: cresce do centro ao ficar ativa */}
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-2 left-0 h-[2px] w-full rounded-full bg-texto transition-transform duration-300 ease-[cubic-bezier(.2,.7,.2,1)] ${ativa ? "scale-x-100" : "scale-x-0"}`}
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
