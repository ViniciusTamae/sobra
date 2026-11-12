"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ABAS, isAbaAtiva } from "./nav";
import { Logo } from "./Logo";
import { SairButton } from "./SairButton";

/** Menu lateral do computador: logo + abas só com texto, ativa sublinhada. */
export function SideNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Principal"
      className="hidden min-[760px]:flex flex-col gap-10 bg-lateral px-6 pt-10 pb-10 min-h-dvh sticky top-0 w-[200px] shrink-0"
    >
      <Link href="/" aria-label="sobra — início" className="text-[28px] text-texto">
        <Logo />
      </Link>
      <ul className="flex flex-col gap-1">
        {ABAS.map((aba) => {
          const ativa = isAbaAtiva(aba.href, pathname);
          return (
            <li key={aba.href}>
              <Link
                href={aba.href}
                aria-current={ativa ? "page" : undefined}
                className={`inline-flex min-h-11 items-center text-[15px] ${
                  ativa
                    ? "font-bold text-texto underline decoration-2 underline-offset-[6px]"
                    : "text-apagado hover:text-texto"
                }`}
              >
                {aba.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <SairButton className="mt-auto self-start text-[15px] text-apagado hover:text-texto" />
    </nav>
  );
}
