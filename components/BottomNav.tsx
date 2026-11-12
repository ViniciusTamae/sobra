"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ABAS, isAbaAtiva } from "./nav";

/** Barra inferior do celular: 4 abas só com texto, ativa sublinhada. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Principal"
      className="min-[760px]:hidden fixed inset-x-0 bottom-0 z-10 bg-lateral pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-4 px-2">
        {ABAS.map((aba) => {
          const ativa = isAbaAtiva(aba.href, pathname);
          return (
            <li key={aba.href}>
              <Link
                href={aba.href}
                aria-current={ativa ? "page" : undefined}
                className={`flex min-h-16 items-center justify-center text-[15px] ${
                  ativa
                    ? "font-bold text-texto underline decoration-2 underline-offset-[8px]"
                    : "text-apagado"
                }`}
              >
                {aba.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
