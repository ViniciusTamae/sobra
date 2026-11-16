// IA FALSA para os testes ponta a ponta: responde como a API do Cloudflare Workers AI,
// de forma previsível. Nunca usada fora dos testes (o app só fala com ela via CLOUDFLARE_AI_BASE_URL).
//   Categorização: "LOJA DO ZE" → Lazer 55% (palpite); "PASSAGENS EXEMPLO" → Lazer 90%; "NETFLIX" → Assinaturas 95%.
//   Dica do mês: um texto sem números (passa na checagem de números inventados).
//   Sugestão de orçamentos: um motivo sem números por categoria.
//   LeticiaIA: resposta sem números; "invente" na pergunta → número inventado; "import" → manda para Importar;
//   "tela falsa" → sugere uma tela que não existe (o app descarta).
import http from "node:http";

const PORTA = Number(process.env.PORTA_IA_FALSA ?? 3199);
const pedidos = [];

http
  .createServer((req, res) => {
    if (req.method === "GET" && req.url === "/__pedidos") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(pedidos));
    }
    let corpo = "";
    req.on("data", (c) => (corpo += c));
    req.on("end", () => {
      const json = JSON.parse(corpo || "{}");
      const msgs = json.messages ?? [];
      const sistema = msgs.find((m) => m.role === "system")?.content ?? "";
      const usuario = msgs.find((m) => m.role === "user")?.content ?? "";
      pedidos.push({ url: req.url, auth: req.headers.authorization, usuario });
      let resposta;
      if (/classifica gastos/i.test(sistema)) {
        const itens = [];
        for (const linha of usuario.split("Classifique:")[1]?.split("\n") ?? []) {
          const m = linha.match(/^(\d+)\. (.+)$/);
          if (!m) continue;
          if (/LOJA DO ZE/.test(m[2])) itens.push({ i: Number(m[1]), categoria: "Lazer", confianca: 0.55, alternativas: ["Compras", "Outros"] });
          if (/PASSAGENS EXEMPLO/.test(m[2])) itens.push({ i: Number(m[1]), categoria: "Lazer", confianca: 0.9 });
          if (/NETFLIX/.test(m[2])) itens.push({ i: Number(m[1]), categoria: "Assinaturas", confianca: 0.95, alternativas: ["Lazer"] });
        }
        resposta = { itens };
      } else if (/LeticiaIA/.test(sistema)) {
        const ultima = msgs.filter((m) => m.role === "user").at(-1)?.content ?? "";
        resposta = /invente/i.test(ultima)
          ? { resposta: "Corte R$ 987.654,32 por mês e a meta chega amanhã.", tela: null }
          : /import/i.test(ultima)
            ? { resposta: "Resposta de teste da LeticiaIA: vá em Importar e escolha o arquivo da fatura.", tela: "/importar" }
            : /tela falsa/i.test(ultima)
              ? { resposta: "Resposta de teste da LeticiaIA com uma tela que não existe.", tela: "/admin" }
              : { resposta: `Resposta de teste da LeticiaIA para: ${ultima.replace(/\d/g, "")}`, tela: null };
      } else if (/sugestões de orçamento/i.test(sistema)) {
        const cats = JSON.parse(usuario).categorias ?? [];
        resposta = { motivos: cats.map((c) => ({ categoria: c.categoria, motivo: `Motivo de teste da IA para ${c.categoria}, sem números.` })) };
      } else {
        resposta = { dicas: ["Dica de teste da IA: olhe os maiores gastos variáveis do mês."] };
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, errors: [], messages: [], result: { response: resposta } }));
    });
  })
  .listen(PORTA, () => console.log(`IA falsa em http://localhost:${PORTA}`));
