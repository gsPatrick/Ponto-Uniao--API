/**
 * Apaga o que já não serve. Os prazos são [EX], até o advogado definir os da LGPD.
 * Conta, sessão e auditoria ficam: o prazo depende do advogado. A sessão é registro de acesso, e a política promete guardar ao menos 6 meses.
 * Arquivo pronto nunca sai daqui, a não ser o que passou do prazo de guarda, o de um cadastro que a pessoa abandonou o anexo que ninguém enviou e a imagem do seguro que ninguém salvou.
 */
import { QueryTypes } from "sequelize";
import { Cadastro, sequelize } from "../../models/index.js";
import { apagar, limparInterrompidos } from "../../providers/armazenamento/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { agora, daqui } from "../../utils/relogio.js";
import { regra } from "../../config/regras.js";
import { SINO_DIAS } from "../avisos/avisos.constants.js";
import { apagarGuardados } from "../arquivos/guarda.service.js";
import { apagarVencidos } from "../registros-acesso/registros-acesso.service.js";
import { apagarPosicoesAntigas } from "../missoes/posicao-na-missao.service.js";
import { arquivosDeCursoSoltos } from "../cursos/aulas-arquivos.service.js";
import { EM_ALGUMA_VERSAO } from "../seguro/seguro-imagem.service.js";
import { PAPEIS_ARQUIVO } from "../cadastro/cadastro.constants.js";

const DIAS = { idempotencia: 7, email: 30, caixa: 7, entrega: 30, aviso: SINO_DIAS + 30, interrompido: 1 };
const LOTE = 500;
const PASSOS = {
  codigos: ["DELETE FROM codigos WHERE vence_em < :limite AND coalesce(permissao_vence_em, vence_em) < :limite", 1],
  desafios: ["DELETE FROM desafios WHERE vence_em < :limite", 1],
  limites: ["DELETE FROM limites WHERE ate < :limite", 1],
  // A fila do celular vale um dia: depois disso ninguém repete a chave.
  idempotencias: ["DELETE FROM idempotencias WHERE em < :limite", DIAS.idempotencia],
  // Só o registro de que saiu: o conteúdo já foi embora no envio.
  emails: ["DELETE FROM emails WHERE situacao <> 'esperando' AND atualizado_em < :limite", DIAS.email],
  caixa: ["DELETE FROM caixa_mensagens WHERE criado_em < :limite", DIAS.caixa],
  // O que resta é só "este registro mudou": quem guarda o dinheiro é a cobrança e o repasse.
  "avisos-do-gateway": ["DELETE FROM avisos_gateway WHERE situacao <> 'espera' AND atualizado_em < :limite", DIAS.email],
  // Sessão encerrada não volta: o aparelho dela nunca mais recebe.
  inscricoes: ["DELETE FROM inscricoes i USING sessoes s WHERE s.id = i.sessao_id AND s.encerrada_em < :limite", 0],
};
const usosAntigos = () => sequelize.query("DELETE FROM usos WHERE dia < (:hoje)::date - make_interval(months => :meses)", { replacements: { hoje: agora(), meses: regra.USO_GUARDA_MESES } });
const ZERO = "00000000-0000-0000-0000-000000000000";
/** Apaga aos poucos, em ordem de id: nenhuma linha fica presa por muito tempo. `onde` vai também no DELETE, para valer o que mudou no meio. */
async function emLotes(tabela, onde, valores) {
  const consultar = (sql, mais) => sequelize.query(sql, { replacements: { ...valores, ...mais }, type: QueryTypes.SELECT });
  for (let depois = ZERO; ;) {
    const ids = (await consultar(`SELECT x.id FROM ${tabela} x WHERE x.id > :depois AND ${onde} ORDER BY x.id LIMIT :lote`, { depois, lote: LOTE })).map((l) => l.id);
    if (!ids.length) return;
    await consultar(`DELETE FROM ${tabela} x WHERE x.id IN (:ids) AND ${onde}`, { ids });
    if (ids.length < LOTE) return;
    depois = ids.at(-1);
  }
}
/** Como no e-mail: só o registro de que saiu, ou de por que não saiu. Quem ainda espera a vez fica. */
const entregasFechadas = () => emLotes("entregas", "x.situacao <> 'esperando' AND x.atualizado_em < :limite", { limite: daqui({ dias: -DIAS.entrega }) });
/**
 * Convites e lembretes de uma missão que já acabou, depois que saíram do sino. Os outros avisos ficam: a `chave` deles impede a tarefa
 * de avisar outra vez (saldo baixo, limite do mês, documento atrasado), e alguns contam uma decisão sobre a conta.
 */
const DE_PASSAGEM = ["perto", "abriu", "presenca", "lembrete", "vagas", "chegou"];
const avisosDePassagem = () => emLotes("eventos", `x.tipo IN (:tipos) AND x.em < :limite AND x.distribuido_em IS NOT NULL
  AND EXISTS (SELECT 1 FROM missoes m WHERE m.id = x.missao_id AND m.fim_em < :limite) AND NOT EXISTS (SELECT 1 FROM entregas n WHERE n.evento_id = x.id AND n.situacao = 'esperando')`, { tipos: DE_PASSAGEM, limite: daqui({ dias: -DIAS.aviso }) });
/** Pediu para enviar e não enviou. A condição vai no DELETE: se o envio terminar agora, o arquivo fica. */
async function arquivosQueNaoChegaram() {
  const linhas = await sequelize.query(`DELETE FROM arquivos a WHERE a.situacao IN ('esperando','recebendo','trocado') AND a.atualizado_em < :limite AND NOT EXISTS (SELECT 1 FROM documentos d WHERE d.arquivo_id = a.id) RETURNING a.id`, { replacements: { limite: daqui({ dias: -1 }) }, type: QueryTypes.SELECT });
  await cadaUm(linhas, ({ id }) => apagar(id));
}
/** Escolheu o anexo e não mandou a mensagem, ou a conversa dele foi apagada. */
async function anexosSoltos() {
  const linhas = await sequelize.query("DELETE FROM arquivos a WHERE a.papel LIKE 'anexo:%' AND a.situacao = 'pronto' AND a.atualizado_em < :limite AND NOT EXISTS (SELECT 1 FROM anexos x WHERE x.arquivo_id = a.id AND x.pedido_id IS NOT NULL) RETURNING a.id", { replacements: { limite: daqui({ dias: -1 }) }, type: QueryTypes.SELECT });
  await cadaUm(linhas, ({ id }) => apagar(id));
}
/** Imagem do seguro que a equipe enviou e não salvou. A que esteve em alguma versão fica. */
async function imagensDoSeguroSoltas() {
  const linhas = await sequelize.query(`DELETE FROM arquivos a WHERE a.papel LIKE 'seguro:%' AND a.situacao = 'pronto' AND a.atualizado_em < :limite AND NOT ${EM_ALGUMA_VERSAO} RETURNING a.id`, { replacements: { limite: daqui({ dias: -1 }) }, type: QueryTypes.SELECT });
  await cadaUm(linhas, ({ id }) => apagar(id));
}
/**
 * Toda linha apagada de `arquivos` deixa o id anotado (gatilho no banco). Aqui o conteúdo sai de verdade, mesmo que o armazenamento
 * estivesse fora do ar na hora. Só apaga o que este banco anotou: nunca lista o bucket, para um banco trocado não apagar o de outro.
 */
async function conteudoSemDono() {
  const limite = daqui({ minutos: -60 }); // um envio de foto pode estar no meio
  for (let depois = ZERO; ;) {
    const linhas = await sequelize.query("SELECT p.id, EXISTS (SELECT 1 FROM arquivos a WHERE a.id = p.id) AS tem FROM arquivos_apagar p WHERE p.em < :limite AND p.id > :depois ORDER BY p.id LIMIT :lote", { replacements: { limite, depois, lote: LOTE }, type: QueryTypes.SELECT });
    if (!linhas.length) return;
    depois = linhas.at(-1).id;
    await cadaUm(linhas, async ({ id, tem }) => { if (!tem) await apagar(id); await sequelize.query("DELETE FROM arquivos_apagar WHERE id = :id", { replacements: { id } }); });
  }
}
/** Começou o cadastro completo e sumiu: os dados e documentos saem, e a conta continua para a pessoa recomeçar. */
async function rascunhosAbandonados() {
  const limite = daqui({ dias: -regra.RASCUNHO_DIAS });
  const lista = await sequelize.query("SELECT conta_id AS id, tipo FROM cadastros WHERE status = 'dados' AND dados_cifrados IS NOT NULL AND atualizado_em < :limite LIMIT :lote", { replacements: { limite, lote: LOTE }, type: QueryTypes.SELECT });
  await cadaUm(lista, async ({ id, tipo }) => {
    const arquivos = await sequelize.transaction(async (transaction) => {
      const c = await Cadastro.findByPk(id, { lock: true, transaction });
      if (c.status !== "dados" || c.atualizadoEm >= limite) return [];
      await c.update({ dadosCifrados: null, max: 0 }, { transaction });
      return sequelize.query("DELETE FROM arquivos a WHERE a.conta_id = :id AND (a.papel IN (:papeis) OR a.papel LIKE 'doc:%') AND NOT EXISTS (SELECT 1 FROM documentos d WHERE d.arquivo_id = a.id) RETURNING a.id", { replacements: { id, papeis: PAPEIS_ARQUIVO[tipo] }, type: QueryTypes.SELECT, transaction });
    });
    for (const a of arquivos) await apagar(a.id);
  });
}
export async function limpar() {
  const passos = [...Object.entries(PASSOS).map(([nome, [sql, dias]]) => [nome, () => sequelize.query(sql, { replacements: { limite: dias ? daqui({ dias: -dias }) : agora() } })]), ["usos", usosAntigos], ["localizacoes", apagarPosicoesAntigas], ["guardados", apagarGuardados], ["arquivos", arquivosQueNaoChegaram], ["anexos", anexosSoltos], ["cursos", arquivosDeCursoSoltos], ["imagens-do-seguro", imagensDoSeguroSoltas], ["rascunhos", rascunhosAbandonados], ["registros", apagarVencidos], ["conteudo", conteudoSemDono],
    ["entregas", entregasFechadas], ["avisos", avisosDePassagem], ["interrompidos", () => limparInterrompidos(daqui({ dias: -DIAS.interrompido }))]];
  return cadaUm(passos, ([, fazer]) => fazer(), { juntos: 1 });
}
