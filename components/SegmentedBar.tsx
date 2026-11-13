/** Barra única dividida por categoria (no lugar de pizza). */
export function SegmentedBar({
  partes,
  altura = 20,
  rotulo,
}: {
  partes: { chave: string; cor: string; valor: number; nome: string }[];
  altura?: number;
  rotulo: string;
}) {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  if (total <= 0) return null;
  return (
    <div role="img" aria-label={rotulo} className="animar-barra flex w-full gap-[2px] overflow-hidden rounded-[6px]" style={{ height: altura }}>
      {partes
        .filter((p) => p.valor > 0)
        .map((p) => (
          <div key={p.chave} title={p.nome} style={{ flex: `${p.valor} 1 0`, background: p.cor, minWidth: 3 }} />
        ))}
    </div>
  );
}
