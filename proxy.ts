import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath } from "@/lib/auth";
import { emailAutorizado } from "@/lib/allowlist";

/**
 * Protege todas as páginas e rotas /api (Next.js 16: proxy.ts substitui middleware.ts).
 * - renova a sessão do Supabase nos cookies;
 * - sem sessão: página → /entrar, /api → 401;
 * - e-mail fora de emails_autorizados (banco): desloga e recusa.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getUser valida o token no Supabase (não confia só no cookie).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/") || pathname === "/api";

  if (user && !(await emailAutorizado(user.email))) {
    await supabase.auth.signOut();
    return deny(request, response, isApi, "nao-autorizado");
  }

  if (isPublicPath(pathname)) {
    if (user && pathname === "/entrar") {
      return withCookies(NextResponse.redirect(new URL("/", request.url)), response);
    }
    return response;
  }

  if (!user) return deny(request, response, isApi);

  return response;
}

function deny(request: NextRequest, response: NextResponse, isApi: boolean, erro?: string) {
  if (isApi) {
    return withCookies(NextResponse.json({ erro: "não autenticado" }, { status: 401 }), response);
  }
  const url = new URL("/entrar", request.url);
  if (erro) url.searchParams.set("erro", erro);
  else if (request.nextUrl.pathname !== "/") url.searchParams.set("next", request.nextUrl.pathname);
  return withCookies(NextResponse.redirect(url), response);
}

/** Leva para a resposta final os cookies que o Supabase atualizou (sessão renovada ou apagada). */
function withCookies(target: NextResponse, source: NextResponse) {
  source.cookies.getAll().forEach((c) => target.cookies.set(c));
  return target;
}

export const config = {
  // Tudo, menos arquivos estáticos do Next e imagens/ícones públicos.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|icon.png|apple-icon.png|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
