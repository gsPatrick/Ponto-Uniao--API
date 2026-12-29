/**
 * Apaga ou embaralha o que identifica a pessoa. Ficam missões, horas, ganhos, Pix e movimentos, sem o nome: a lei pode exigir.
 * A linha da conta continua, vazia, porque esses registros apontam para ela.
 */
import { Op, QueryTypes } from "sequelize";
import { DA_EMPRESA } from "../arquivos/arquivos.constants.js";
import { guardarDaPessoa } from "../arquivos/guarda.service.js";
import { trocarSessoesPorRegistros } from "../registros-acesso/registros-acesso.service.js";
import { anexosDaConta } from "../suporte/anexos-apagar.service.js";
import { Arquivo, Autonomo, Documento, sequelize } from "../../models/index.js";

export const NOME = "Conta excluída";
const SEMPRE = [
  "DELETE FROM eventos WHERE conta_id = :id", "DELETE FROM entregas WHERE conta_id = :id", "DELETE FROM avisos_lidos WHERE conta_id = :id",
  "DELETE FROM chaves_acesso WHERE conta_id = :id", "DELETE FROM desafios WHERE conta_id = :id", "DELETE FROM caixa_mensagens WHERE conta_id = :id", "DELETE FROM codigos WHERE conta_id = :id", "DELETE FROM idempotencias WHERE conta_id = :id",
  "DELETE FROM notas_app WHERE conta_id = :id", "UPDATE aceites SET ip = '' WHERE conta_id = :id", "UPDATE auditoria SET ip = '' WHERE conta_id = :id",
];
const SEM_TEXTO = (campo) => `${campo} = CASE WHEN ${campo} ? 'text' THEN jsonb_set(${campo}, '{text}', '""') ELSE ${campo} END`;
const DO_AUTONOMO = [
  // As publicações levam junto os comentários delas; a denúncia que a pessoa fez fica, sem dizer de quem.
  "UPDATE comunidade_denuncias SET conta_id = NULL, texto = '' WHERE conta_id = :id", "DELETE FROM comunidade_perfis WHERE conta_id = :id",
  // O perfil sai primeiro: quem escreve trava ele, e a mensagem que estava no meio sai na linha seguinte.
  "DELETE FROM comunidade_pontos WHERE conta_id = :id", "DELETE FROM comunidade_bloqueios WHERE :id IN (conta_id, alvo_id)", "DELETE FROM comunidade_itens WHERE conta_id = :id",
  "DELETE FROM reacoes WHERE conta_id = :id OR dica IN (SELECT id::text FROM dicas WHERE conta_id = :id)", "DELETE FROM dicas WHERE conta_id = :id",
  "DELETE FROM pedidos WHERE conta_id = :id", "DELETE FROM camisetas WHERE conta_id = :id", "DELETE FROM carteiras WHERE conta_id = :id", "DELETE FROM aulas_feitas WHERE conta_id = :id", "DELETE FROM gastos WHERE conta_id = :id", "DELETE FROM cursos_feitos WHERE conta_id = :id", "DELETE FROM conquistas_ganhas WHERE conta_id = :id", "DELETE FROM turma_inscricoes WHERE conta_id = :id", "DELETE FROM alertas WHERE conta_id = :id",
  "DELETE FROM posicoes_missao WHERE participacao_id IN (SELECT id FROM participacoes WHERE conta_id = :id)",
  "DELETE FROM listas_pessoa WHERE conta_id = :id", "DELETE FROM relacoes WHERE conta_id = :id", "DELETE FROM cadastros WHERE conta_id = :id",
  "UPDATE suspensoes SET justificativa = NULL, recusada = NULL WHERE conta_id = :id", "UPDATE repasses SET chave_mascarada = '' WHERE conta_id = :id", "UPDATE contestacoes SET texto = '' WHERE conta_id = :id",
  `UPDATE participacoes SET nota_pessoa_texto = '', nota_loja_texto = '', ${SEM_TEXTO("negada")}, ${SEM_TEXTO("acerto")} WHERE conta_id = :id`,
  "UPDATE participacao_historico SET detalhe = detalhe - 'text' - 'texto' WHERE participacao_id IN (SELECT id FROM participacoes WHERE conta_id = :id)",
];
/** As conversas com o suporte são da empresa e ficam. O CNPJ do cadastro também: a empresa continua existindo. */
const DO_GESTOR = [
  "DELETE FROM pedidos WHERE conta_id = :id AND grupo = 'lgpd'", "UPDATE cadastros SET dados_cifrados = NULL WHERE conta_id = :id",
  "UPDATE missoes SET publicada_por_nome = :nome WHERE publicada_por IN (SELECT id FROM gestores WHERE conta_id = :id)",
  "UPDATE cobrancas SET pedida_por_nome = :nome WHERE pedida_por IN (SELECT id FROM gestores WHERE conta_id = :id)",
];
const VAZIO = { nome: NOME, apelido: "", bio: "", experiencias: [], transporte: "", cep: "", endereco: "", enderecoPartes: {}, latitude: null, longitude: null, contatoNome: "", contatoTelefone: "", pixTipo: "cpf", pixCifrado: null, pixTrocadoEm: null, pixTrocadoPor: null, pixAnterior: null };

/** Devolve os arquivos que devem sair do disco depois que a transação valer. */
export async function apagarDados(conta, gestor, transaction) {
  const { id } = conta;
  const rodar = async (lista) => { for (const sql of lista) await sequelize.query(sql, { replacements: { id, nome: NOME }, type: QueryTypes.RAW, transaction }); };
  // Logo, contrato, procuração e os anexos da conversa com o suporte são da empresa: quem enviou sai, eles ficam.
  const arquivos = await Arquivo.findAll({ where: { contaId: id, ...(gestor && { papel: { [Op.and]: [{ [Op.notLike]: "logo:%" }, { [Op.notLike]: "anexo:%" }, { [Op.notIn]: DA_EMPRESA }] } }) }, transaction });
  await Documento.destroy({ where: { contaId: id, ...(gestor && { tipo: "responsavel" }) }, transaction });
  const ficam = await guardarDaPessoa(arquivos, transaction);
  const saem = [...new Set([...arquivos.map((a) => a.id).filter((a) => !ficam.has(a)), ...(await anexosDaConta(id, gestor && ["lgpd"], transaction))])];
  await Arquivo.destroy({ where: { id: saem }, transaction });
  await rodar(conta.tipo === "autonomo" ? DO_AUTONOMO : DO_GESTOR);
  // Saiu antes de ter empresa: o CNPJ não pode ficar preso a uma conta que não existe.
  if (conta.tipo === "gestor" && !gestor) await rodar(["UPDATE cadastros SET cnpj = NULL WHERE conta_id = :id"]);
  await trocarSessoesPorRegistros(id, transaction); // a sessão para de valer já; o registro de acesso fica pelo prazo da política
  await rodar(SEMPRE);
  if (conta.tipo === "autonomo") await Autonomo.update(VAZIO, { where: { contaId: id }, transaction });
  return saem;
}
