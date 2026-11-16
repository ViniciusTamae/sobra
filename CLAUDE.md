# Sobra

App pessoal de controle de gastos. A especificação completa está em docs/SPEC.md — leia antes de qualquer tarefa.

## Stack
- Linguagem: TypeScript no frontend e no backend (Node.js). SQL só em supabase/migrations.
- Next.js (App Router) na Vercel; backend = Route Handlers em app/api/*/route.ts.
- Supabase: Auth (Google e código por e-mail) via @supabase/ssr; banco Postgres acessado só pelo servidor (lib/db.ts, usuário sobra_app).
- Tailwind, Recharts, Papaparse. IA: Cloudflare Workers AI via API REST (lib/ai.ts).
- Testes: Vitest (unitários e integração com Supabase local), Playwright (e2e), GitHub Actions (CI).

## Regras
- Dinheiro sempre em centavos (inteiro); gasto negativo.
- Nenhum número exibido vem da IA: tudo de lib/metrics.ts. A IA só recebe o JSON do resumo.
- Dados sensíveis SEMPRE cifrados com lib/crypto.ts antes de gravar (colunas *_cifrado); nunca gravar texto puro, nunca logar dados decifrados.
- DATABASE_URL, DATA_ENCRYPTION_KEY e chamadas à IA só no servidor. No navegador, só a chave anon (que não lê nenhuma tabela).
- Nunca criar política/GRANT que abra tabela para anon, authenticated ou service_role.
- proxy.ts exige sessão e e-mail em emails_autorizados (banco) em tudo, exceto /entrar e /auth.
- Toda tela em claro e escuro, usando os tokens CSS da SPEC. Interface em português.
- Mobile-first: testar em 390 px e 1440 px.
- Implementar SOMENTE a Parte pedida (seção "Plano de execução" da SPEC). Nada das Partes seguintes.
- Mostrar o plano antes de codar; ao terminar, conferir o "Pronto quando" da Parte, commitar e PARAR.
- Seguir as imagens de docs/design/ citadas em "Telas de referência" da Parte.

## Testes (obrigatório)
- Toda função nova em lib/ ganha teste no mesmo commit.
- Bug corrigido = teste que reproduz o bug antes da correção.
- Ao terminar qualquer tarefa: rodar `npm run check`; só commitar se passar.
- Testes nunca chamam a IA real nem o banco de produção (IA simulada, Supabase local).
- Nenhum extrato real em tests/fixtures.

## Comandos
- npm run docker (Supabase local + app em Docker, hot reload) | npm run docker:prod (imagem de produção)
- npm run dev | npm run check | npm run test | npm run test:int | npm run test:e2e | npm run ci
- npx supabase start (banco local para testes)
- npx supabase db push (aplica migrations) | npx supabase gen types typescript (gera lib/types)

## Notas do ambiente (decididas na Parte 1)
- Node 24 (`.nvmrc`). Vitest 5 não roda no Node 20: use `nvm use` antes dos comandos.
- Next.js 16: o "middleware.ts" da SPEC é o `proxy.ts` (mesma função, nome novo). Leia `node_modules/next/dist/docs/` antes de usar APIs do Next (ver AGENTS.md).
- `cacheComponents` ligado: página que lê cookies/searchParams precisa de `<Suspense>`.
- Supabase local nas portas 554xx (API 55421, banco 55422, Studio 55423, Mailpit 55424) para não colidir com outros projetos.
- Testes de integração e e2e usam o banco `sobra_teste` (recriado a cada rodada pelo global setup); nunca truncar o banco do app.
- Fatura do Nubank: valor entre aspas no formato BR ("1.234,56", "- 3.120,45"); compra vem positiva e vira gasto negativo; "Pagamento recebido" = ignorar_no_total.
- Métricas (lib/metrics.ts): entrou = positivos da CONTA; estorno no cartão abate gasto; ignorar_no_total fora de tudo. Mês = transacoes.mes_referencia (cartão: mês do vencimento da fatura), nunca o mês de transacoes.data. Migrations novas sempre em arquivo novo (0002, 0003…): o banco local tem dados reais.
- Fora dos totais (ignorar_no_total): pagamento de fatura e movimentos de investimento (Aplicação/Resgate RDB, caixinha) — lib/parse/normalize.ts ehMovimentoInvestimento. Reimportar corrige linhas antigas sem tirar a categoria escolhida.
- Aba Gastos tem 3 visões (lib/visoes.ts): gastos (só saídas; filtro cartão/conta), entradas, extrato da conta. Reserva automática: guardado = ponto de partida + aplicações − resgates depois da data dele (lib/configuracoes.ts).
- IA (Parte 4): lib/ai.ts (Workers AI), lib/privacidade.ts (o que pode sair: nunca Pix para pessoas), lib/categorize.ts, lib/dica.ts (números conferidos contra o resumo). Testes nunca chamam IA real: e2e usa tests/e2e/ia-falsa.mjs.
- Gasto fixo: categoria fixa OU marcado pela descrição (lib/fixos.ts, tabela fixos, padrão cifrado; conferido na leitura, vale para os iguais e os próximos). Entra no fixo vs. variável e na meta da reserva (metrics.ehFixo).
- Telas abrem no mês de hoje (hojeSP); ?mes= escolhe outro. Trocar de mês recria a tela (components/ChaveDoMes.tsx, key = mês): animações do zero e nenhum estado do mês anterior. Menu lateral recolhível pelo botão « ao lado do logo (faixa só com ícones) — <html data-menu="fechado">, variante Tailwind menu-fechado; Ajustes e Sair no pé.
- Cache do Turbopack (modo dev/Docker) não percebe troca de `@custom-variant` no globals.css: depois de mudar uma variante, `docker compose stop app && rm -rf .next/dev && docker compose up -d app`.
- Movimento: globals.css (animar-entrada no app/(app)/template.tsx, diálogos com @starting-style, linha da aba com scale-x); barras crescem em cascata, o próximo pedaço só quando o anterior termina, a barra toda em ~1,8 s (.cascata-x/-y + components/cascata.ts com --i e --dur: SegmentedBar, Onde está, blocos e gráfico da Reserva, sobra por mês, orçamentos); números grandes contam até o valor (components/NumeroAnimado.tsx: useContagem; abertura de 0, depois do valor antigo ao novo; o valor final continua vindo do servidor); no Mês a legenda acende quando o pedaço dela termina (.cascata-acender) e mouse/toque destaca o par barra↔legenda; respostas a ações (.sair/.recolher com data-saindo antes do router.refresh, .pop na cor da categoria trocada, contador do Para revisar, transições de altura/largura em blocos, gráfico e orçamentos, ✓ .desenhar no Importar); detalhes (nome do mês entra do lado da seta via <html data-direcao-mes>, .pulso-unico na meta batida, faixa "Conexão de volta"); tudo some com prefers-reduced-motion (inclusive atrasos).
- Offline: components/SemConexao.tsx + public/sw.js (cacheia SÓ /offline.html, nunca dados).
- Sugerir orçamentos (Ajustes): valores do código em lib/orcamento.ts (fixa = maior mês; variável = média, nunca abaixo dos fixos marcados; até 3 meses antes do mês de hoje; R$ 10 em R$ 10). A IA só escreve o motivo (lib/sugestao-orcamento.ts, números conferidos). Nada grava até aplicar.
- Tela Reserva (/reserva): onde está o dinheiro em reserva_posicoes (migration 0007; nome, instituição e valores cifrados; aporte/ajuste/"marcar como aplicado" somam no servidor em transação com a linha travada, lib/reserva-db.ts). Cálculos puros em lib/reserva.ts (também no simulador do navegador); meta = a mesma da aba Mês; ritmo = média da sobra dos 3 últimos meses fechados. Com a 1ª aplicação, o guardado do app passa a ser a soma delas (configuracoes.usaPosicoes; PATCH reservaAtualCentavos → 409); a aplicação que "recebe o extrato" soma Aplicações e subtrai Resgates da conta depois de extrato_desde. A reserva automática antiga vira a aplicação "Reserva" na 1ª visita. A meta se edita na própria tela, em "Editar meta" (components/reserva/EditarMeta.tsx): valor escrito em reais (configuracoes.meta_reserva_centavos, cifrado; vale no app todo via metrics.reserva) ou automático = meses × custo fixo médio; os meses também definem quantos blocos aparecem. Ajustes não tem mais esse painel. Celular: aba Reserva na barra de baixo (5 abas); computador: item Reserva no menu lateral. Toda tela precisa ser alcançável pelo menu nos dois tamanhos, mesmo com o banco vazio.
- Animação de entrada da página (animar-entrada) usa fill "backwards": um transform preso no fim prenderia o position: fixed dos filhos (ex.: botão "Registrar aporte" do celular).
- "Usar sempre" (TrocarCategoria): alcance tudo | proximos | existentes (lib/transacoes.ts trocaDeCategoria); nos que existem, só sem categoria ou para revisar. Contador ao vivo GET /api/regras/previa (previaDaRegra). Trecho sugerido sem cidade/UF, país, domínio, números e "NUPAY" (lib/padrao.ts semSufixos), para casar CSV e Pluggy.
- Categorizar em lote (/gastos/categorizar, botão em Gastos com o total pendente): grupos de todos os meses pelo trecho do "Usar sempre" (lib/lote.ts agruparPendentes); escolher a categoria cria a regra e categoriza o grupo (POST /api/regras/lote, categorizarGrupo). Pix para pessoas vira regra pelo nome, sem IA.
- Mês → "Próximos meses" (só no mês de hoje; components/mes/ProximosMeses.tsx, lib/planejamento.ts + planejamento-tela.ts): saldo projetado = saldo das contas − fatura que ainda vence no mês (se não paga) − cobranças da conta que ainda não caíram (sem entradas); parcelas comprometidas = tabela compromissos (migration 0011, parcelas futuras do cartão vindas do Pluggy, cifradas, trocadas a cada sync) ou, sem elas, projeção por "Parcela n/N" das faturas importadas; cobranças todo mês = mesmo trecho em 3 dos 4 meses anteriores, valor a até 15% da mediana.
- Reserva → "Como guardar mais" (components/reserva/ComoGuardarMais.tsx, POST /api/reserva/conselho): conversa curta com a IA, só na tela (nada gravado). Contexto = números do app (lib/conselho-reserva.ts: cortes de 20% nas maiores variáveis dos 3 meses fechados, com a nova data da meta calculada por projetar; cobranças todo mês com rotuloParaIA). Resposta passa por numerosConferem; sem IA, erro ou número inventado → conselhoDoApp. IA falsa: "invente" na pergunta gera número inventado.
- Testes: vitest.config/vitest.int.config zeram CLOUDFLARE_*/PLUGGY_*/CRON_SECRET (o .env.local carregado no terminal nunca liga IA ou Pluggy reais nos testes).
- Pix no trecho da regra: só o nome (lib/padrao.ts nomeDaTransferencia; prefixos de Pix/TED de vários bancos). No lote, "Editar trecho" com contador (components/gastos/useAlcanceDoTrecho.ts). Mapa das próximas tarefas: docs/MAPA.md.
- Duplicados (lib/duplicados.ts + duplicados-db.ts, /gastos/duplicados, POST /api/duplicados): conta|dia|valor|nome (nomeParaComparar = trecho da regra). Import e sync devolvem `duplicados`. Cópia apagada vira hash em transacoes_apagadas e o pipeline trata como "já existe"; "são diferentes" = HMAC em duplicados_ignorados (migration 0012). Também pares arquivo × banco (tipo entre_fontes): mesma conta + mesmo nome + data a até 1 dia com valor diferente (o casamento automático exige o mesmo valor); a tela mostra os dois valores e "ficar com este" (decisao com `fica`); a sua categoria passa para a que fica.
- IA de categorização v2 (lib/ia-categorizacao.ts VERSAO_PEDIDO = 2): escolherExemplos (até 25 exemplos seus parecidos com o lote, de até 300 candidatos), descreverCategorias (o que entra em cada uma + lojas suas). Palpite original em transacoes.categoria_ia + ia_versao (migration 0013); acertoDaIA = palpites decididos em que categoria_id = categoria_ia; painel em Ajustes. Fine-tune só se isso não bastar (docs/MAPA.md).
- Cada categoria tem cor única (índice categorias_cor_unica); paleta em lib/cores.ts, igual à migration 0004.
- Tipos do banco: `npm run db:types` depois de mudar migrations. Banco local do zero: `npm run db:reset`.
- Login por e-mail = código de 6 dígitos (verifyOtp) + link de reserva; template em supabase/templates/magic_link.html.
- Sincronização (Parte 6): `GET /api/sync` (Vercel Cron, vercel.json, 09:00 UTC; exige `Authorization: Bearer CRON_SECRET`, única /api aberta no proxy) e `POST /api/sync` (botão "Sincronizar agora" em Ajustes, com sessão). lib/pluggy.ts (cliente, só leitura), lib/pluggy-mapa.ts (puro: sinal, fuso, mês da fatura, casamento entre fontes), lib/sync.ts (janela de 30 dias, trava pg_advisory, mesmo pipeline via gravarImportacaoEm com formato 'pluggy'). Arquivo e sync não duplicam: mesma conta + mesmo valor + data a até 1 dia, entre fontes diferentes (lib/importar.ts linhasDaOutraFonte). Pendente apagada no Pluggy sai daqui só se veio do sync e o item leu tudo (UPDATED/SUCCESS). Tabela sincronizacoes (migration 0008) só com datas, contagens e códigos. Testes: Pluggy falso em tests/e2e/pluggy-falso.mjs (e2e) e fetch trocado (int).
- Vários bancos (migration 0009): PLUGGY_ITEM_ID com um item MeuPluggy por banco (vírgula). Cada conta do Pluggy vira uma conta do app (contas.banco, contas.pluggy_hash = HMAC do id; a 1ª liga à conta existente do mesmo banco e tipo, senão cria "Itaú conta"). Cada conta (corrente e cartão) busca o histórico inteiro na 1ª vez (HISTORICO_DIAS, contas.historico_completo); depois 30 dias. Parcelas com data futura só entram quando chega a data. Fatura do cartão sem billId: calculada pela data da compra (vencimentoDaCompra; fecha 7 dias antes; o balanceDueDate do Pluggy pode ser a fatura já fechada). Transferência entre contas suas = mesmo CPF em paymentData.payer/receiver (ehEntreContas; o CPF nunca é gravado) → transacoes.entre_contas + ignorar_no_total; o extrato mostra à parte. Import de arquivo continua só Nubank (contaDoTipo prefere banco = 'Nubank'). Gastos: filtro ?banco= (aparece com 2+ bancos) e rótulo "Conta Itaú".
- Mês → "Nas suas contas" (components/mes/NasContas.tsx): saldo de cada conta corrente = Pluggy `balance`, gravado cifrado a cada sync (migration 0010, contas.saldo_cifrado/saldo_em, contexto "contas.saldo"); só no mês de hoje. Gasto da conta no mês por banco (lib/contas.ts): débito/Pix/boleto que é gasto; fora fatura, aplicações e entre contas.
- Fatura que não muda à toa: compra em outra moeda usa amountInAccountCurrency (valor em reais; lib/pluggy-mapa.ts valorNoApp). Casamento arquivo × sync: mesmo valor a até 1 dia, ou mesmo valor + mesmo nome a até 3 dias (DIAS_MESMO_NOME). Linha do sync que já existe e voltou com outro valor: atualiza o valor; se agora casa com a do arquivo, a do sync sai (hash em transacoes_apagadas; sua categoria passa). Texto "Fatura que vence em … (aberta, fecha em …/fechou em …)" calculado na hora (lib/fatura.ts faturaCalculada): vencimento do arquivo importado; sem ele, contas.dia_vencimento (migration 0014, gravado pelo sync).
- Deploy e configuração do login: docs/DEPLOY.md.
