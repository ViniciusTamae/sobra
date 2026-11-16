import { textoAcerto } from "@/lib/ia-categorizacao";
import type { AcertoIA } from "@/lib/categorize";

/**
 * Quanto a IA de categorização acerta: % dos palpites que você manteve. Serve para decidir se vale treinar
 * um modelo próprio (fine-tune) ou se os exemplos das suas correções já bastam (docs/MAPA.md).
 */
export function AcertoDaIA({ acertos, iaLigada }: { acertos: AcertoIA[]; iaLigada: boolean }) {
  const t = textoAcerto(acertos);
  if (!iaLigada && !t) return null;
  return (
    <section aria-labelledby="acerto-ia" className="mt-8">
      <h2 id="acerto-ia" className="border-b-[1.5px] border-texto pb-2 text-[12px] font-extrabold tracking-[0.08em]">
        IA DE CATEGORIZAÇÃO
      </h2>
      <p className="py-3 text-[14px]" data-testid="acerto-ia">
        {t ? t.principal : "Ainda sem palpites decididos. Confirme ou troque os palpites em Gastos para medir."}
      </p>
      {t?.comparacao && <p className="-mt-1 text-[14px] text-apagado">{t.comparacao}</p>}
      <p className="mt-1 text-[13px] text-apagado">
        A IA aprende com as suas escolhas: cada categoria que você confirma ou troca vira exemplo para os próximos palpites.
      </p>
    </section>
  );
}
