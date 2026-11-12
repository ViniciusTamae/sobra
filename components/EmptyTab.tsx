/** Aba ainda sem conteúdo (Parte 1). Cada Parte seguinte substitui uma delas. */
export function EmptyTab({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <section>
      <h1 className="text-[22px] font-bold">{titulo}</h1>
      <p className="mt-3 max-w-md text-apagado">{texto}</p>
    </section>
  );
}
