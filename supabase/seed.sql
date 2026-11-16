-- Dados iniciais do Sobra (docs/SPEC.md: "Dados" e "Identidade visual").
-- As 6 primeiras cores vêm da identidade visual; as demais seguem a mesma paleta de feira.
-- Tipo (fixo/variável) é um ponto de partida: ajuste em Ajustes quando a tela existir.

insert into categorias (nome, cor, tipo, ordem) values
  ('Moradia',               '#C8452A', 'fixo',     1),
  ('Mercado',               '#E9A93B', 'variavel', 2),
  ('Família',               '#2E5EAA', 'fixo',     3),
  ('Delivery',              '#8E4162', 'variavel', 4),
  ('Transporte',            '#4E7D4D', 'variavel', 5),
  ('Carro',                 '#B8742A', 'variavel', 6),
  ('Assinaturas',           '#5B4B8A', 'fixo',     7),
  ('Saúde',                 '#2F8A86', 'variavel', 8),
  ('Educação',              '#3B4E7A', 'fixo',     9),
  ('Lazer',                 '#D0708A', 'variavel', 10),
  ('Compras',               '#7A5C3E', 'variavel', 11),
  ('Impostos PJ',           '#6E6A2E', 'fixo',     12),
  ('Investimentos/Reserva', '#1F5F5B', 'variavel', 13),
  ('Receita PJ',            '#3F6E3E', 'receita',  14),
  ('Outros',                '#A39A8A', 'variavel', 99);

insert into contas (nome, tipo, banco) values
  ('Nubank cartão', 'cartao', 'Nubank'),
  ('Nubank conta',  'conta',  'Nubank'),
  ('Dinheiro',      'conta',  null);   -- gastos em espécie lançados com "+ Gasto"
-- Outros bancos (Itaú…) entram sozinhos pela sincronização (lib/sync.ts).

-- Os valores são cifrados, então quem grava é o app (meses_reserva = 6 e reserva = 0 na primeira
-- leitura, Parte 3): o SQL não tem a chave de criptografia.
insert into configuracoes (chave) values
  ('meses_reserva'),
  ('reserva_atual_centavos'),   -- ponto de partida da reserva (o que você informa)
  ('reserva_base_data');        -- data do ponto de partida; aplicações/resgates depois dela somam/subtraem

-- emails_autorizados fica vazia de propósito: nenhum e-mail real no repositório.
-- Local: `npm run docker` pergunta o seu. Produção: docs/DEPLOY.md.
