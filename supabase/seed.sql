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

insert into contas (nome, tipo) values
  ('Nubank cartão', 'cartao'),
  ('Nubank conta',  'conta');

insert into configuracoes (chave, valor) values
  ('meses_reserva', '6'),
  ('reserva_atual_centavos', '0');
