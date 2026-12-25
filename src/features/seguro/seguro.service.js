import { Op } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { LUGARES_SEGURO } from "../../config/conteudo/seguro.js";
import { regra } from "../../config/regras.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { Empresa, Missao, Participacao, Pedido, sequelize } from "../../models/index.js";
import { invalido, naoExiste } from "../../utils/app-error.js";
import { moduloDesligado } from "../../middlewares/modulo.js";
import { diaMes } from "../../utils/calendario.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm } from "../../utils/tempo.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { conferirLimite } from "../conteudo/listas.service.js";
import { naMissao } from "../participacao/participacao.service.js";
import { abrirPedido, alcance, CONVERSA, reler, verPedido } from "../suporte/pedidos.service.js";

const ULTIMAS = 12;
/** As horas antes são as da regra da missão. */
const jaCoberta = () => sequelize.literal(`"Missao"."inicio_em" <= ${sequelize.escape(agora())}::timestamptz + ${regraSql("SEGURO_ANTES_H", '"Missao".regra_versao')} * interval '1 hour'`);
/** Missões da pessoa que já entraram no período coberto, da mais nova para a mais antiga. */
const cobertas = (contaId, { id, limit, transaction } = {}) => Missao.findAll({
  where: { canceladaEm: null, [Op.and]: jaCoberta(), ...(id && { id }) }, order: [["inicioEm", "DESC"]], limit, transaction,
  include: [{ model: Empresa, as: "empresa", attributes: ["nome"] }, { model: Participacao, as: "participacoes", attributes: [], where: { contaId, ...naMissao }, required: true, duplicating: false }],
});
const nome = (m) => `${funcao(m.funcao).nome}, ${m.empresa.nome}, ${diaCurto(m.dia, diaEm(agora(), m.fuso))}`;
export async function ver(q) {
  const [{ seguro }, missoes, pedidos] = await Promise.all([
    conteudoAtual(), cobertas(q.conta.id, { limit: ULTIMAS }),
    alcance(q).then((where) => Pedido.findAll({ where: { ...where, grupo: "seguro" }, include: CONVERSA, order: [["criadoEm", "DESC"]] })),
  ]);
  return { ...seguro, ligado: regra.SEGURO_LIGADO, horas: regra.SEGURO_ANTES_H, depois: regra.SEGURO_DEPOIS_H, lugares: LUGARES_SEGURO, missoes: missoes.map((m) => ({ id: m.id, nome: nome(m) })), pedidos: pedidos.map(verPedido) };
}
/** Guarda cada resposta separada e também o texto pronto, que é o que a tela mostra. */
export async function registrar(q, { missao, lugar, dia, texto }) {
  if (dia > diaEm(agora())) throw invalido("dado-invalido", "Escolha hoje ou um dia que já passou.", { campo: "dia" });
  const p = await sequelize.transaction(async (transaction) => {
    const [m] = missao ? await cobertas(q.conta.id, { id: missao, transaction }) : [];
    if (missao && !m) throw naoExiste("Não encontramos esta missão entre as suas.");
    // Desligado, ainda vale para a missão publicada enquanto ele estava ligado.
    if (!(m ? regrasDe(m.regraVersao) : regra).SEGURO_LIGADO) throw moduloDesligado();
    await conferirLimite("relatoDeAcidente", texto, "texto", transaction);
    const onde = LUGARES_SEGURO.find((l) => l.id === lugar).name;
    return abrirPedido(q, {
      grupo: "seguro", tipo: "seguro", assunto: "Seguro de acidentes", texto: `${onde}, em ${diaMes(dia)}. ${m ? `${nome(m)}. ` : ""}${texto}`,
      dados: { missao: missao ?? null, lugar, dia, texto },
    }, transaction);
  });
  return reler(p.id);
}
