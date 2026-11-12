import { NextResponse } from "next/server";
import { gerarCsv } from "@/lib/exportar";
import { hojeSP } from "@/lib/format";
import { todasAsTransacoes } from "@/lib/transacoes";
import { erroInterno, naoAutenticado, usuarioAutorizado } from "@/lib/sessao";

/** GET /api/exportar: todas as transações em CSV (decifradas só agora, para você). Nunca fica em cache. */
export async function GET() {
  if (!(await usuarioAutorizado())) return naoAutenticado();
  try {
    const lista = await todasAsTransacoes();
    lista.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id));
    return new NextResponse(gerarCsv(lista), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="sobra-transacoes-${hojeSP()}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return erroInterno("exportar", e);
  }
}
