/** Recriado a cada troca de aba: o conteúdo entra com um fade curto (globals.css → .animar-entrada). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animar-entrada">{children}</div>;
}
