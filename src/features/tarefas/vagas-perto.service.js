/** Publicaram uma vaga que combina com a pessoa, perto dela. No máximo um aviso por dia [EX]. */
import { sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { comPadroes } from "../avisos/avisos-regras.service.js";
import { impedimentos, maisPerto, pessoasPorPerto, vagasAbertas } from "../avisos/vaga-perto.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";

const POR_VEZ = 500, NOVA_HORAS = 24;
const QUEREM = `c.situacao = 'ativa' AND c.excluida_em IS NULL AND a.latitude IS NOT NULL AND c.id > :depois AND coalesce(c.preferencias->>'perto', 'true') = 'true'
  AND (coalesce(c.preferencias->>'canalEmail', 'true') = 'true' OR c.preferencias->>'canalCelular' = 'true')
  AND NOT EXISTS (SELECT 1 FROM suspensoes s WHERE s.conta_id = c.id AND s.encerrada_em IS NULL AND s.ate > :hoje)
  AND NOT EXISTS (SELECT 1 FROM eventos e WHERE e.conta_id = c.id AND e.tipo = 'perto' AND e.em > :ontem) ORDER BY c.id LIMIT ${POR_VEZ}`;

export async function avisarVagasPerto() {
  const vagas = await vagasAbertas(daqui({ dias: -NOVA_HORAS / 24 }));
  let avisados = 0, depois = "00000000-0000-0000-0000-000000000000";
  while (vagas.length) {
    const pessoas = await pessoasPorPerto(QUEREM, { depois, hoje: diaEm(agora()), ontem: daqui({ dias: -1 }) });
    if (!pessoas.length) break;
    depois = pessoas.at(-1).id;
    const fora = await impedimentos(pessoas.map((p) => p.id));
    const achadas = pessoas.map((p) => [p.id, maisPerto(vagas, p, comPadroes(p.preferencias), fora.get(p.id))]).filter(([, v]) => v);
    avisados += await cadaUm(achadas, ([conta, v]) => sequelize.transaction((t) => avisar({
      conta, tipo: "perto", titulo: "Vaga perto de você", texto: resumoMissao({ funcao: v.funcao, dia: v.dia, inicioMin: v.inicio_min, duracaoMin: v.duracao_min, fuso: v.fuso }), missao: v.id, chave: `perto:${v.id}:${conta}`,
    }, t)));
    if (pessoas.length < POR_VEZ) break;
  }
  return avisados;
}
