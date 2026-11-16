# Mapa: o que falta fazer

Lista viva das próximas tarefas, na ordem combinada. A SPEC continua sendo a referência; aqui ficam as
dores de uso que apareceram depois das Partes 1–6. Cada item sai daqui quando for entregue (com testes e CI).

## 1. Categorizar em lote: o mesmo Pix aparece em vários grupos (corrigido em 16/11/2026, conferir com dados reais)

- **Dor:** escolher a categoria do Pix para o Samuel (professor de inglês) não pegava os outros Pix para ele.
- **Feito:** o trecho de um Pix agora é só o nome (sem data, código, CPF mascarado, banco, agência, conta),
  em vários formatos (arquivo do Nubank, "PIX ENVIADO", "PIX TRANSF", "Pix enviado|Nome", TED…); e no lote
  dá para **editar o trecho** (ex.: só "SAMUEL") vendo quantos gastos ele pega antes de categorizar.
- **Falta:** confirmar no uso real que os Pix para o Samuel viraram um grupo só. Se algum formato escapar,
  mandar a descrição (pode cobrir CPF/sobrenome) para incluir no teste.
- Pix para pessoas nunca vai para a IA (regra de privacidade): quem resolve é a regra pelo nome.

## 2. Conferir duplicados (entregue em 16/11/2026)

- Mesma conta + mesmo dia + mesmo valor + mesmo nome (trecho da regra) = provável duplicado; checado em toda
  importação e sincronização e em tudo o que existe. Nunca apaga sozinho: /gastos/duplicados (aviso em Gastos,
  Importar e "Sincronizar agora"). "É duplicado" mantém a sua categoria e a cópia não volta (transacoes_apagadas);
  "São diferentes" fica lembrado (HMAC em duplicados_ignorados). Migration 0012.

## 3. IA de categorização mais esperta

- **Dor:** a IA erra lojas que você já corrigiu antes; as correções não ensinam a IA.
- **Passo 1 entregue em 16/11/2026:** exemplos parecidos com cada lote (suas escolhas primeiro, até 25),
  descrição de cada categoria com lojas suas, e medição em Ajustes ("Palpites da IA que você manteve: X%",
  antes × depois pela versão do pedido, migration 0013). **Próximo:** usar algumas semanas e olhar o número.
- **Passo 1 — mais dados no pedido (sem treinar modelo):** ao categorizar, mandar junto exemplos das suas
  próprias correções parecidas (ex.: "UBER EATS → Delivery", "POSTO X → Transporte"), só de
  estabelecimentos (nunca Pix para pessoas), e as categorias com descrição curta do que entra em cada uma.
  Medir antes/depois: % de palpites que você aceita sem trocar (guardar o aceite/troca de cada palpite).
- **Passo 2 — fine-tune (LoRA), só se o passo 1 não bastar:** exportar pares descrição → categoria das suas
  correções (anonimizados, só estabelecimentos), treinar um LoRA no Workers AI e comparar com o passo 1 na
  mesma métrica. Custo e manutenção maiores: só vale com algumas centenas de correções e ganho medido.

## 4. LeticiaIA (entregue em 16/11/2026)

- Assistente no canto da tela (todas as telas), com as perguntas prontas, pergunta livre, guia de como o app
  funciona e aviso no canto só quando há algo relevante. "Como guardar mais" saiu da Reserva e virou pergunta dela.
- **Próximo:** usar e ver quais perguntas aparecem que o guia não cobre (ela diz "ainda não sei"); acrescentar ao guia.

## 5. Outros pendentes

- Deploy na Vercel + Supabase na nuvem (docs/DEPLOY.md): destrava o cron diário da sincronização.
- ~~Completar o cartão antes de set/2026~~: entregue em 16/11/2026 (o cartão também busca o histórico inteiro
  na 1ª sincronização; 590 compras de dez/2025 a out/2026). Conferir os possíveis duplicados em Gastos.
- Avisos no celular (PWA): autorização do banco vencendo, gastos para revisar, duplicados (o aviso da LeticiaIA
  já mostra duplicados e o resto dentro do app; falta a notificação do celular com o app fechado).
- Trocar o Client Secret do Pluggy e o token da Cloudflare (passaram pelo chat).
