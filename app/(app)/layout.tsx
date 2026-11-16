import Link from "next/link";
import { SideNav } from "@/components/SideNav";
import { BottomNav } from "@/components/BottomNav";
import { Logo } from "@/components/Logo";
import { LeticiaIA } from "@/components/LeticiaIA";

/** Menu lateral no computador; abaixo de 760 px, cabeçalho com logo + barra inferior. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh">
      <SideNav />
      <div className="min-w-0 flex-1">
        {/* Na tela Reserva o topo do celular é "← Mês" (o logo some) */}
        <header className="flex items-center justify-between px-5 pt-8 min-[760px]:hidden [:root:has([data-tela=reserva])_&]:hidden">
          <Link href="/" aria-label="sobra — início" className="text-[30px]">
            <Logo />
          </Link>
        </header>
        <main className="mx-auto w-full max-w-[1280px] px-5 pt-6 pb-36 min-[760px]:px-10 min-[760px]:pt-10 min-[760px]:pb-28">
          {children}
        </main>
      </div>
      <BottomNav />
      {/* Assistente no canto da tela, em todas as telas (celular e computador) */}
      <LeticiaIA />
    </div>
  );
}
