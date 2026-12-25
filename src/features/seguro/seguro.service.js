import { Op } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { COBERTURA_H, LUGARES_SEGURO } from "../../config/conteudo/seguro.js";
import { Empresa, Missao, Participacao, Pedido, sequelize } from "../../models/index.js";
import { invalido, naoExiste } from "../../utils/app-error.js";
import { diaMes } from "../../utils/calendario.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaCurto, diaEm } from "../../utils/tempo.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { naMissao } from "../participacao/participacao.service.js";
import { abrirPedido, alcance, CONVERSA, reler, verPedido } from "../suporte/pedidos.service.js";

const ULTIMAS = 12;
/** Missões da pessoa que já entraram no período coberto, da mais nova para a mais antiga. */
const cobertas = (contaId, { id, limit, transaction } = {}) => Missao.findAll({
  where: { canceladaEm: null, inicioEm: { [Op.lte]: daqui({ minutos: COBERTURA_H * 60 }) }, ...(id && { id }) }, order: [["inicioEm", "DESC"]], limit, transaction,
  include: [{ model: Empresa, as: "empresa", attributes: ["nome"] }, { model: Participacao, as: "participacoes", attributes: [], where: { contaId, ...naMissao }, required: true, duplicating: false }],
});
const nome = (m) => `${funcao(m.funcao).nome}, ${m.empresa.nome}, ${diaCurto(m.dia, diaEm(agora(), m.fuso))}`;
export async function ver(q) {
  const [{ seguro }, missoes, pedidos] = await Promise.all([
    conteudoAtual(), cobertas(q.conta.id, { limit: ULTIMAS }),
    alcance(q).then((where) => Pedido.findAll({ where: { ...where, grupo: "seguro" }, include: CONVERSA, order: [["criadoEm", "DESC"]] })),
  ]);
  return { ...seguro, horas: COBERTURA_H, lugares: LUGARES_SEGURO, missoes: missoes.map((m) => ({ id: m.id, nome: nome(m) })), pedidos: pedidos.map(verPedido) };
}
/** Guarda cada resposta separada e também o texto pronto, que é o que a tela mostra. */
export async function registrar(q, { missao, lugar, dia, texto }) {
  if (dia > diaEm(agora())) throw invalido("dado-invalido", "Escolha hoje ou um dia que já passou.", { campo: "dia" });
  const p = await sequelize.transaction(async (transaction) => {
    const [m] = missao ? await cobertas(q.conta.id, { id: missao, transaction }) : [];
    if (missao && !m) throw naoExiste("Não encontramos esta missão entre as suas.");
    const onde = LUGARES_SEGURO.find((l) => l.id === lugar).name;
    return abrirPedido(q, {
      grupo: "seguro", tipo: "seguro", assunto: "Seguro de acidentes", texto: `${onde}, em ${diaMes(dia)}. ${m ? `${nome(m)}. ` : ""}${texto}`,
      dados: { missao: missao ?? null, lugar, dia, texto },
    }, transaction);
  });
  return reler(p.id);
}
