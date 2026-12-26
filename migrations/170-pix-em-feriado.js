/**
 * O Pix da semana que cai em feriado nacional muda de dia, pela regra REPASSE_FERIADO da versão do ganho. A mesma conta de utils/calendario.js.
 * Só vale para data nova: o dia já prometido em cada ganho não muda. Versão anterior a esta regra usa o valor inicial, "depois".
 */
import { trocarNoInicial, voltarNoInicial } from "../src/utils/conteudo-inicial.js";

const DUVIDA = [["O Pix cai {repasse}, com as horas que a loja já confirmou. O valor", "O Pix cai {repasse}, com as horas que a loja já confirmou. {repasse_feriado} O valor"]];
const DIA = `coalesce((SELECT (valores->>'REPASSE_DIA_SEMANA')::int FROM regras_versoes WHERE versao = regra), 5)`;

export async function up(sql) {
  // Fixos, e os que andam com a Páscoa. Carnaval e Corpus Christi entram: os bancos não abrem. Igual a config/conteudo/feriados.js.
  await sql(`CREATE FUNCTION feriado_nacional(d date) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
    DECLARE ano int := extract(year FROM d)::int; a int := ano % 19; b int := ano / 100; c int := ano % 100; h int; l int; n int;
    BEGIN
      IF to_char(d, 'MM-DD') IN ('01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25') THEN RETURN true; END IF;
      h := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
      l := (32 + 2 * (b % 4) + 2 * (c / 4) - h - (c % 4)) % 7;
      n := h + l - 7 * ((a + 11 * h + 22 * l) / 451) + 114;
      RETURN d - make_date(ano, n / 31, n % 31 + 1) IN (-48, -47, -2, 60);
    END $$`);
  await sql(`CREATE OR REPLACE FUNCTION repasse_depois_de(quando timestamptz, regra int) RETURNS date LANGUAGE plpgsql STABLE AS $$
    DECLARE hoje date := (quando AT TIME ZONE 'America/Sao_Paulo')::date; semana int := ${DIA};
      feriado text := coalesce((SELECT valores->>'REPASSE_FERIADO' FROM regras_versoes WHERE versao = regra), 'depois'); base date := hoje; d date;
    BEGIN
      LOOP
        base := base + coalesce(nullif((semana - extract(dow FROM base)::int + 7) % 7, 0), 7);
        IF feriado = 'manter' OR NOT feriado_nacional(base) THEN RETURN base; END IF;
        d := base;
        LOOP
          d := d + CASE WHEN feriado = 'antes' THEN -1 ELSE 1 END;
          EXIT WHEN extract(dow FROM d) NOT IN (0, 6) AND NOT feriado_nacional(d);
        END LOOP;
        IF d > hoje THEN RETURN d; END IF;
      END LOOP;
    END $$`);
  await trocarNoInicial(sql, "duvidas", DUVIDA, "A resposta sobre o Pix passou a falar do feriado");
}
export async function down(sql) {
  await voltarNoInicial(sql, "duvidas", DUVIDA);
  await sql(`CREATE OR REPLACE FUNCTION repasse_depois_de(quando timestamptz, regra int) RETURNS date LANGUAGE sql STABLE AS $$
    SELECT d.dia + coalesce(nullif((${DIA} - extract(dow FROM d.dia)::int + 7) % 7, 0), 7) FROM (SELECT (quando AT TIME ZONE 'America/Sao_Paulo')::date AS dia) d $$`);
  await sql("DROP FUNCTION feriado_nacional(date)");
}
