/** Quadradinho com a cor da categoria; sem categoria vira o quadradinho tracejado. */
export function CategoryDot({ cor, tamanho = 10 }: { cor: string | null; tamanho?: number }) {
  const estilo = { width: tamanho, height: tamanho };
  if (!cor) {
    return (
      <span
        aria-hidden="true"
        className="inline-block shrink-0 rounded-[2px] border-[1.5px] border-dashed border-texto"
        style={estilo}
      />
    );
  }
  return <span aria-hidden="true" className="inline-block shrink-0 rounded-[2px]" style={{ ...estilo, background: cor }} />;
}
