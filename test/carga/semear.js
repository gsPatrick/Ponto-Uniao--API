/** Enche o banco de carga: gente, lojas, meses de missões e o dinheiro delas. Tudo inventado, em poucas consultas. */
import { createECDH, randomBytes } from "node:crypto";
import { cifrarTexto, resumo } from "../../src/utils/cripto.js";
import { segredoDe } from "./cliente.js";

export async function semear(c, { pessoas, lojas, missoes, semanas }) {
  const q = (sql, valores = []) => c.query(sql, valores), cifra = cifrarTexto("52998224725"), codigo = cifrarTexto("123456");
  await q("BEGIN");
  await q(`INSERT INTO contas (tipo, email, senha_hash, email_confirmado_em, cpf_cifrado, cpf_indice)
    SELECT 'autonomo', 'pessoa' || i || '@exemplo.com', 'x', now(), $2, 'carga-' || i FROM generate_series(1, $1::int) i`, [pessoas, cifra]);
  await q(`INSERT INTO autonomos (conta_id, nome, pix_tipo, pix_cifrado) SELECT id, 'Pessoa ' || substring(email from '\\d+'), 'cpf', $1 FROM contas WHERE tipo = 'autonomo'`, [cifra]);
  await q(`INSERT INTO empresas (nome, razao, cnpj, email, segmento, desde, email_fatura, pagamento, modo)
    SELECT 'Mercado ' || i, 'Mercado Ltda', lpad(i::text, 14, '0'), 'loja' || i || '@exemplo.com', 'mercado', '2026-01-01', 'loja' || i || '@exemplo.com', 'pix', 'saldo' FROM generate_series(1, $1::int) i`, [lojas]);
  await q("INSERT INTO unidades (empresa_id, nome, endereco) SELECT id, u, 'Rua Exemplo, 100' FROM empresas, unnest(ARRAY['Centro', 'Vila']) u");
  await q("INSERT INTO contas (tipo, email, senha_hash, email_confirmado_em) SELECT 'gestor', email, 'x', now() FROM empresas");
  await q("INSERT INTO gestores (empresa_id, conta_id, nome, email, papel, aceito_em) SELECT e.id, c.id, 'Gestor', c.email, 'dono', now() FROM empresas e JOIN contas c ON c.tipo = 'gestor' AND c.email = e.email");
  await q("INSERT INTO movimentos (unidade_id, tipo, centavos, texto, chave, em) SELECT id, 'recarga', 100000000, 'Pix', 'carga-recarga-' || id, now() - interval '1 year' FROM unidades");
  for (const [tipo, conta, quantos] of [["autonomo", "pessoa", pessoas], ["gestor", "loja", lojas]]) {
    const n = Array.from({ length: quantos }, (_, i) => i + 1);
    await q("INSERT INTO sessoes (conta_id, token_hash, ultimo_acesso) SELECT c.id, t.h, now() FROM unnest($1::text[], $2::text[]) t(e, h) JOIN contas c ON c.email = t.e AND c.tipo = $3", [n.map((i) => `${conta}${i}@exemplo.com`), n.map((i) => resumo(segredoDe(tipo, i))), tipo]);
  }
  // A primeira loja fica com uma de cada dez missões: é a rede grande do cenário de volume. Uma de cada dez missões ainda vai acontecer.
  await q(`CREATE TEMP TABLE base ON COMMIT DROP AS SELECT row_number() OVER (ORDER BY u.id) - 1 AS n, u.id, u.empresa_id, u.endereco, e.cnpj FROM unidades u JOIN empresas e ON e.id = u.empresa_id`);
  await q(`INSERT INTO missoes (empresa_id, unidade_id, funcao, dia, inicio_min, duracao_min, inicio_em, fim_em, fuso, vagas, valor_hora_centavos, endereco, codigo_cifrado, lote, taxa_pct, paga_antes, publicada_por_nome)
    SELECT b.empresa_id, b.id, 'caixa', x.dia, 480, 240, (x.dia + time '08:00') AT TIME ZONE 'America/Sao_Paulo', (x.dia + time '12:00') AT TIME ZONE 'America/Sao_Paulo', 'America/Sao_Paulo', 4, 2000, b.endereco, $3, gen_random_uuid(), 10, true, 'Gestor'
    FROM (SELECT i, CASE WHEN i % 10 = 0 THEN current_date + 1 + (i / 10) % 5 ELSE current_date - 2 - i % ($2::int * 7) END AS dia FROM generate_series(1, $1::int) i) x
    JOIN base b ON b.n = CASE WHEN x.i % 10 = 1 THEN (SELECT min(n) FROM base WHERE cnpj = lpad('1', 14, '0')) ELSE x.i % (SELECT count(*) FROM base) END`, [missoes, semanas, codigo]);
  // Duas pessoas em cada missão que já passou, uma nas que vêm: sobra lugar para reservar. Ninguém em duas missões no mesmo dia.
  await q(`WITH p AS (SELECT conta_id, row_number() OVER (ORDER BY conta_id) - 1 AS n, count(*) OVER () AS total FROM autonomos),
      m AS (SELECT id, inicio_em, fim_em, dia, dia < current_date AS foi, row_number() OVER (PARTITION BY dia ORDER BY id) - 1 AS n FROM missoes)
    INSERT INTO participacoes (missao_id, conta_id, situacao, entrada_em, saida_em, horas_ok_em, valor_centavos)
    SELECT m.id, p.conta_id, CASE WHEN foi THEN 'finalizada' ELSE 'reservada' END, CASE WHEN foi THEN inicio_em END, CASE WHEN foi THEN fim_em END, CASE WHEN foi THEN fim_em + interval '1 hour' END, CASE WHEN foi THEN 8000 END
    FROM m JOIN generate_series(0, 1) v ON foi OR v = 0 JOIN p ON p.n = m.n * 2 + v WHERE m.n * 2 + v < p.total`);
  await q(`INSERT INTO repasses (conta_id, dia, tipo, centavos, situacao, semana, pago_em)
    SELECT p.conta_id, date_trunc('week', m.dia)::date + 9, 'semanal', sum(8000), 'pago', date_trunc('week', m.dia)::date, now() FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.situacao = 'finalizada' GROUP BY 1, 2, 6`);
  await q(`INSERT INTO ganhos (conta_id, participacao_id, missao_id, centavos, repasse_id, repasse_previsto)
    SELECT p.conta_id, p.id, m.id, 8000, r.id, r.dia FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN repasses r ON r.conta_id = p.conta_id AND r.semana = date_trunc('week', m.dia)::date WHERE p.situacao = 'finalizada'`);
  // Como na vida real: a sobra das missões que passaram já voltou. Sem isto, a API abria com 36 mil devoluções atrasadas, e elas disputavam o banco com quem estava sendo medido.
  await q("UPDATE missoes SET sobra_em = fim_em WHERE fim_em < now()");
  await q("COMMIT"); await q("ANALYZE");
  const { rows: [t] } = await q("SELECT (SELECT count(*) FROM autonomos)::int AS pessoas, (SELECT count(*) FROM empresas)::int AS empresas, (SELECT count(*) FROM missoes)::int AS missoes, (SELECT count(*) FROM participacoes)::int AS participacoes, (SELECT count(*) FROM ganhos)::int AS ganhos");
  return t;
}
/** Ganhos que vencem hoje, para a virada: três por pessoa, em missões de até 20 lugares da semana passada. */
export async function semearVirada(c, pessoas) {
  const { rows: [u] } = await c.query("SELECT id, empresa_id FROM unidades ORDER BY id LIMIT 1"), codigo = cifrarTexto("123456"), LUGARES = 20;
  for (let i = 1; i <= 3; i++) {
    // Uma missão só, com todo mundo dentro, não existe: cada tela que a abria lia cinco mil pessoas.
    await c.query(`WITH quem AS (SELECT conta_id, (row_number() OVER (ORDER BY conta_id) - 1) / $7::int AS grupo FROM (SELECT conta_id FROM autonomos ORDER BY conta_id LIMIT $6) a),
        novas AS (SELECT grupo, gen_random_uuid() AS id FROM quem GROUP BY grupo),
        m AS (INSERT INTO missoes (id, empresa_id, unidade_id, funcao, dia, inicio_min, duracao_min, inicio_em, fim_em, fuso, vagas, valor_hora_centavos, endereco, codigo_cifrado, lote, taxa_pct, paga_antes, sobra_em)
          SELECT id, $1, $2, 'caixa', current_date - 8, $3, 60, now() - interval '8 days', now() - interval '8 days' + interval '1 hour', 'America/Sao_Paulo', $7::int, $4::int, 'Rua Exemplo, 100', $5, gen_random_uuid(), 10, true, now() FROM novas RETURNING id),
        p AS (INSERT INTO participacoes (missao_id, conta_id, situacao, horas_ok_em, valor_centavos) SELECT m.id, q.conta_id, 'finalizada', now(), $4::int FROM quem q JOIN novas n USING (grupo) JOIN m ON m.id = n.id RETURNING id, conta_id, missao_id)
      INSERT INTO ganhos (conta_id, participacao_id, missao_id, centavos, repasse_previsto) SELECT conta_id, id, missao_id, $4::int, (now() AT TIME ZONE 'America/Sao_Paulo')::date FROM p`, [u.empresa_id, u.id, i * 120, 1111 * i, codigo, pessoas, LUGARES]);
  }
  await c.query("ANALYZE");
  return pessoas * 6666;
}
/** Uma empresa com 40 unidades, 30 gestores, 600 missões e 1.200 reservas, divididas entre 20 pessoas. */
export async function semearExtremo(c) {
  const { rows: [e] } = await c.query("INSERT INTO empresas (nome, razao, cnpj, email, segmento, desde, email_fatura, pagamento, modo) VALUES ('Rede Extrema', 'Rede Ltda', 'extremo', 'extremo@exemplo.com', 'mercado', '2026-01-01', 'extremo@exemplo.com', 'pix', 'saldo') RETURNING id");
  await c.query("INSERT INTO unidades (empresa_id, nome, endereco) SELECT $1, 'Unidade ' || i, 'Rua Exemplo, 100' FROM generate_series(1, 40) i", [e.id]);
  await c.query("INSERT INTO contas (tipo, email, senha_hash, email_confirmado_em) SELECT 'gestor', 'extremo' || i || '@exemplo.com', 'x', now() FROM generate_series(1, 30) i");
  await c.query("INSERT INTO gestores (empresa_id, conta_id, nome, email, papel, aceito_em) SELECT $1, id, 'Gestor', email, CASE WHEN email = 'extremo1@exemplo.com' THEN 'dono' ELSE 'gerente' END, now() FROM contas WHERE email LIKE 'extremo%'", [e.id]);
  await c.query("INSERT INTO sessoes (conta_id, token_hash, ultimo_acesso) SELECT id, $1, now() FROM contas WHERE email = 'extremo1@exemplo.com'", [resumo(segredoDe("gestor", "extremo"))]);
  // Gente só desta empresa: as pessoas da carga já têm reserva às 8h, e a da rede caía no mesmo horário conforme a hora da rodada.
  await c.query("INSERT INTO contas (tipo, email, senha_hash, email_confirmado_em, cpf_cifrado, cpf_indice) SELECT 'autonomo', 'rede' || i || '@exemplo.com', 'x', now(), $1, 'rede-' || i FROM generate_series(1, 20) i", [cifrarTexto("52998224725")]);
  await c.query("INSERT INTO autonomos (conta_id, nome, pix_tipo, pix_cifrado) SELECT id, 'Pessoa da rede', 'cpf', $1 FROM contas WHERE email LIKE 'rede%'", [cifrarTexto("52998224725")]);
  await c.query("INSERT INTO sessoes (conta_id, token_hash, ultimo_acesso) SELECT id, $1, now() FROM contas WHERE email = 'rede1@exemplo.com'", [resumo(segredoDe("autonomo", "rede"))]);
  // Cada missão começa 2h24 depois da outra e dura 2 horas: ninguém fica em duas ao mesmo tempo.
  await c.query(`WITH u AS (SELECT id, row_number() OVER (ORDER BY id) - 1 AS n FROM unidades WHERE empresa_id = $1), m AS (
      INSERT INTO missoes (empresa_id, unidade_id, funcao, dia, inicio_min, duracao_min, inicio_em, fim_em, fuso, vagas, valor_hora_centavos, endereco, notas, codigo_cifrado, lote, taxa_pct, paga_antes, publicada_por_nome)
      SELECT $1, u.id, 'caixa', (t AT TIME ZONE 'America/Sao_Paulo')::date, extract(hour FROM t AT TIME ZONE 'America/Sao_Paulo')::int * 60 + extract(minute FROM t AT TIME ZONE 'America/Sao_Paulo')::int, 120, t, t + interval '2 hours', 'America/Sao_Paulo', 4, 2000, 'Rua Exemplo, 100', 'Procure a Sônia na entrada.', $2, gen_random_uuid(), 10, true, 'Gestor'
      FROM generate_series(0, 599) i JOIN u ON u.n = i % 40 CROSS JOIN LATERAL (SELECT date_trunc('minute', now()) + (i - 400) * interval '144 minutes' AS t) x RETURNING id, fim_em, inicio_em),
      p AS (SELECT c.id, row_number() OVER (ORDER BY length(c.email), c.email) - 1 AS n FROM contas c WHERE c.email LIKE 'rede%'),
      o AS (SELECT *, row_number() OVER (ORDER BY inicio_em) - 1 AS n FROM m)
    INSERT INTO participacoes (missao_id, conta_id, situacao, horas_ok_em, valor_centavos)
    SELECT o.id, p.id, CASE WHEN fim_em < now() THEN 'finalizada' ELSE 'reservada' END, CASE WHEN fim_em < now() THEN now() END, CASE WHEN fim_em < now() THEN 4000 END FROM o CROSS JOIN generate_series(0, 1) k JOIN p ON p.n = (o.n + k * 7) % 20`, [e.id, cifrarTexto("123456")]);
  await c.query("UPDATE missoes SET sobra_em = fim_em WHERE empresa_id = $1 AND fim_em < now()", [e.id]);
  await c.query("ANALYZE");
}
/** Todo mundo com um aparelho que recebe notificação, e os avisos por e-mail também ligados. A chave é de verdade: cifrar faz parte do peso. */
export async function semearAparelhos(c) {
  const curva = createECDH("prime256v1"); curva.generateKeys();
  await c.query("UPDATE contas SET preferencias = preferencias || '{\"canalCelular\": true, \"canalEmail\": true}' WHERE tipo = 'autonomo'");
  await c.query("INSERT INTO inscricoes (id, conta_id, sessao_id, endpoint, p256dh, auth) SELECT gen_random_uuid(), conta_id, id, 'https://fcm.googleapis.com/fcm/send/carga-' || id, $1, $2 FROM sessoes s WHERE EXISTS (SELECT 1 FROM autonomos a WHERE a.conta_id = s.conta_id) ON CONFLICT DO NOTHING", [curva.getPublicKey("base64url"), randomBytes(16).toString("base64url")]);
}
