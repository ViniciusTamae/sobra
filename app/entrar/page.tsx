import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Entrar · Sobra" };

/** Proporções fixas só para a assinatura visual (sem sessão não há dados para mostrar). */
const FAIXA = [
  { nome: "Moradia", cor: "bg-cat-moradia", peso: 29 },
  { nome: "Mercado", cor: "bg-cat-mercado", peso: 20 },
  { nome: "Família", cor: "bg-cat-familia", peso: 14 },
  { nome: "Delivery", cor: "bg-cat-delivery", peso: 13 },
  { nome: "Transporte", cor: "bg-cat-transporte", peso: 8.5 },
  { nome: "Outros", cor: "bg-cat-outros", peso: 12.5 },
];

function Faixa({ className }: { className: string }) {
  return (
    <div className={`flex gap-[3px] ${className}`} aria-hidden="true">
      {FAIXA.map((f) => (
        <div key={f.nome} className={f.cor} style={{ flex: `${f.peso} 1 0` }} />
      ))}
    </div>
  );
}

export default function EntrarPage() {
  return (
    <div className="flex min-h-dvh flex-col min-[900px]:flex-row">
      {/* Celular: faixa fina no topo */}
      <Faixa className="h-[10px] min-[900px]:hidden" />

      {/* Mensagem (no computador, metade esquerda um tom mais escuro) */}
      <section className="flex flex-col px-[26px] pt-14 min-[900px]:w-[57%] min-[900px]:bg-lateral min-[900px]:px-[60px] min-[900px]:pt-12 min-[900px]:pb-12">
        <Logo className="text-[34px] min-[900px]:text-[30px]" />
        <div className="min-[900px]:flex min-[900px]:flex-1 min-[900px]:flex-col min-[900px]:justify-center">
          <h1 className="num-grande mt-10 text-[64px] min-[900px]:mt-0 min-[900px]:text-[clamp(88px,9vw,128px)]">
            Quanto sobrou este mês?
          </h1>
          <p className="mt-8 max-w-[300px] text-[17px] leading-relaxed text-apagado min-[900px]:mt-6 min-[900px]:max-w-[480px] min-[900px]:text-[20px]">
            <span className="min-[900px]:hidden">Entre para ver seus gastos, a reserva e as dicas do mês.</span>
            <span className="hidden min-[900px]:inline">Seus gastos, a reserva e as dicas do mês num lugar só.</span>
          </p>
        </div>
        <div className="hidden min-[900px]:block">
          <Faixa className="h-[18px] max-w-[740px] [&>div:first-child]:rounded-l-[4px] [&>div:last-child]:rounded-r-[4px]" />
          <p className="mt-2 text-[13px] text-apagado">{FAIXA.map((f) => f.nome).join(" · ")}</p>
        </div>
      </section>

      {/* Formulário */}
      <section className="flex flex-1 flex-col justify-end px-[26px] pt-16 pb-10 min-[900px]:items-center min-[900px]:justify-center min-[900px]:px-12">
        <div className="w-full min-[900px]:max-w-[380px]">
          <h2 className="mb-5 hidden text-[28px] font-black [font-stretch:75%] min-[900px]:block">Entrar</h2>
          <Suspense>
            <LoginForm />
          </Suspense>
          <p className="mt-6 text-center text-[13px] text-apagado">
            Acesso restrito: só e-mails autorizados conseguem entrar.
          </p>
        </div>
      </section>
    </div>
  );
}
