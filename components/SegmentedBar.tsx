import { cascata } from "./cascata";

/** Barra única dividida por categoria (no lugar de pizza). Cada pedaço cresce depois do anterior. */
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
  const visiveis = partes.filter((p) => p.valor > 0);
  return (
    <div role="img" aria-label={rotulo} className="flex w-full gap-[2px] overflow-hidden rounded-[6px]" style={{ height: altura }}>
      {visiveis.map((p, i) => (
        <div key={p.chave} title={p.nome} className="cascata-x" style={{ flex: `${p.valor} 1 0`, background: p.cor, minWidth: 3, ...cascata(i, visiveis.length) }} />
      ))}
    </div>
  );
}
