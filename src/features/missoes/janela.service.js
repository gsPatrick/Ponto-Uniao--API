/** Até quantos dias à frente a pessoa vê e reserva, no dia do lugar da missão e pela regra da publicação. Os pedaços de SQL usam `missoes m`. */
import { regrasDe } from "../../config/regras-versoes.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { OCUPAM_HORARIO } from "./missoes.constants.js";

const DIAS = `${regraSql("RESERVA_DIAS", "m.regra_versao", "m.funcao")}::int`;
/** O dia em que a missão abre para reservar. */
export const abreEm = (m) => somarDias(m.dia, -regrasDe(m.regraVersao, m.funcao).RESERVA_DIAS);
export const foraDaJanela = (m) => abreEm(m) > diaEm(agora(), m.fuso);
export const naJanelaSql = (quando) => `m.dia <= (${quando}::timestamptz AT TIME ZONE m.fuso)::date + ${DIAS}`;
/** O instante em que a pessoa passou a poder ver a missão: a publicação ou a abertura, o que veio depois. */
export const apareceuSql = () => `greatest(m.criado_em, (m.dia - ${DIAS})::timestamp AT TIME ZONE m.fuso)`;
/** Mesma conta de horarioOcupado(). */
export const semChoqueSql = (conta) => `NOT EXISTS (SELECT 1 FROM participacoes px JOIN missoes mx ON mx.id = px.missao_id
  WHERE px.conta_id = ${conta} AND px.situacao IN (${OCUPAM_HORARIO.map((s) => `'${s}'`).join(",")}) AND mx.cancelada_em IS NULL AND mx.id <> m.id AND mx.inicio_em < m.fim_em
    AND mx.fim_em + make_interval(mins => CASE WHEN px.extra_estado = 'aceita' THEN px.extra_min ELSE 0 END) > m.inicio_em)`;
