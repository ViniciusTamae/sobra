"use client";

/** Erro ao carregar a reserva: mensagem curta e tentar de novo (sem detalhes técnicos na tela). */
export default function Erro({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section className="mt-6 max-w-md min-[760px]:mt-0">
      <h1 className="num-grande text-[30px] min-[760px]:text-[48px]">Reserva de emergência</h1>
      <p className="mt-4 text-[16px]">Não deu para carregar a reserva agora.</p>
      <button type="button" onClick={() => retry()} className="mt-5 inline-flex min-h-12 items-center rounded-campo bg-texto px-6 font-bold text-fundo">
        Tentar de novo
      </button>
    </section>
  );
}
