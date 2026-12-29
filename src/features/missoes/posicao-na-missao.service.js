/**
 * Onde a pessoa está durante a missão: na entrada, enquanto o aplicativo está aberto e na saída. Só a equipe vê.
 * Fica a última de cada momento, e não um trajeto. Fora da missão, nada é guardado.
 */
import { QueryTypes } from "sequelize";
import { regra } from "../../config/regras.js";
import { Missao, Participacao, sequelize } from "../../models/index.js";
import { invalido, naoExiste } from "../../utils/app-error.js";
import { kmEntre } from "../../utils/distancia.js";
import { agora, daqui } from "../../utils/relogio.js";
import { naMissao } from "../participacao/participacao.service.js";
import { regrasDe } from "../regras/regras.service.js";
import { fimDe } from "./minha-parte.service.js";

const deixa = (conta) => regra.LOCALIZACAO_LIGADA && conta.preferencias.localizacao !== "nunca";
/** Só a distância vai para o histórico, que não vence. As coordenadas vencem com a regra. */
export const ondeEstava = (conta, m, posicao) => (posicao && deixa(conta) ? { kmDaLoja: kmEntre(posicao, m) } : {});

export async function guardarPosicao(conta, m, p, momento, posicao, transaction) {
  if (!posicao || !deixa(conta)) return;
  const { latitude, longitude, precisao = null } = posicao;
  await sequelize.query(`INSERT INTO posicoes_missao (participacao_id, momento, latitude, longitude, precisao, km, em) VALUES (:id, :momento, :latitude, :longitude, :precisao, :km, :em)
    ON CONFLICT (participacao_id, momento) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude, precisao = excluded.precisao, km = excluded.km, em = excluded.em`,
  { replacements: { id: p.id, momento, latitude, longitude, precisao, km: kmEntre(posicao, m), em: agora() }, type: QueryTypes.INSERT, transaction });
}
/** Vale a regra do dia da reserva. O que veio da fila passa: a pessoa já trabalhou, e não dá para voltar atrás. */
export function exigirPosicao(conta, m, p, posicao, fila) {
  if (fila || !regra.LOCALIZACAO_LIGADA || !regrasDe(p.regraVersao, m.funcao).LOCALIZACAO_OBRIGATORIA || (posicao && deixa(conta))) return;
  throw invalido("sem-localizacao", conta.preferencias.localizacao === "nunca" ? "Ligue a localização em Configurações, Privacidade, para fazer o check-in." : "Libere a localização neste aparelho para fazer o check-in.");
}
/** Enviada com o aplicativo aberto. `seguir: false` diz à tela para parar: a missão acabou, a pessoa saiu ou a equipe desligou. */
export async function enviarPosicao({ conta }, id, posicao) {
  const p = await Participacao.findOne({ where: { contaId: conta.id, missaoId: id, ...naMissao }, include: { model: Missao, as: "missao" } });
  if (!p) throw naoExiste("Não encontramos esta missão nas suas reservas.");
  const m = p.missao, seguir = deixa(conta) && p.situacao === "presente" && !m.canceladaEm && agora() < fimDe(m, p);
  if (seguir) await guardarPosicao(conta, m, p, "durante", posicao);
  return { seguir };
}
export const apagarPosicoesAntigas = () => sequelize.query("DELETE FROM posicoes_missao WHERE em < :limite", { replacements: { limite: daqui({ dias: -regra.LOCALIZACAO_GUARDA_DIAS }) } });
