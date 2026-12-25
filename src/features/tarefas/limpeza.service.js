/**
 * Apaga o que já não serve. Os prazos são [EX], até o advogado definir os da LGPD.
 * Conta, sessão e aviso antigos ficam: o prazo deles ainda não foi decidido.
 * Arquivo pronto nunca sai daqui, a não ser o de um cadastro que a pessoa abandonou.
 */
import { QueryTypes } from "sequelize";
import { Cadastro, sequelize } from "../../models/index.js";
import { apagar } from "../../providers/armazenamento/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { agora, daqui } from "../../utils/relogio.js";
import { PAPEIS_ARQUIVO } from "../cadastro/cadastro.constants.js";

const DIAS = { idempotencia: 7, rascunho: 180, email: 30 };
const LOTE = 500;
const PASSOS = {
  codigos: ["DELETE FROM codigos WHERE vence_em < :limite AND coalesce(permissao_vence_em, vence_em) < :limite", 1],
  desafios: ["DELETE FROM desafios WHERE vence_em < :limite", 1],
  limites: ["DELETE FROM limites WHERE ate < :limite", 1],
  // A fila do celular vale um dia: depois disso ninguém repete a chave.
  idempotencias: ["DELETE FROM idempotencias WHERE em < :limite", DIAS.idempotencia],
  // Só o registro de que saiu: o conteúdo já foi embora no envio.
  emails: ["DELETE FROM emails WHERE situacao <> 'esperando' AND atualizado_em < :limite", DIAS.email],
  // Sessão encerrada não volta: o aparelho dela nunca mais recebe.
  inscricoes: ["DELETE FROM inscricoes i USING sessoes s WHERE s.id = i.sessao_id AND s.encerrada_em < :limite", 0],
};
/** Pediu para enviar e não enviou. A condição vai no DELETE: se o envio terminar agora, o arquivo fica. */
async function arquivosQueNaoChegaram() {
  const linhas = await sequelize.query(`DELETE FROM arquivos a WHERE a.situacao IN ('esperando','trocado') AND a.atualizado_em < :limite AND NOT EXISTS (SELECT 1 FROM documentos d WHERE d.arquivo_id = a.id) RETURNING a.id`, { replacements: { limite: daqui({ dias: -1 }) }, type: QueryTypes.SELECT });
  await cadaUm(linhas, ({ id }) => apagar(id));
}
/** Começou o cadastro completo e sumiu: os dados e documentos saem, e a conta continua para a pessoa recomeçar. */
async function rascunhosAbandonados() {
  const limite = daqui({ dias: -DIAS.rascunho });
  const lista = await sequelize.query("SELECT conta_id AS id, tipo FROM cadastros WHERE status = 'dados' AND dados_cifrados IS NOT NULL AND atualizado_em < :limite LIMIT :lote", { replacements: { limite, lote: LOTE }, type: QueryTypes.SELECT });
  await cadaUm(lista, async ({ id, tipo }) => {
    const arquivos = await sequelize.transaction(async (transaction) => {
      const c = await Cadastro.findByPk(id, { lock: true, transaction });
      if (c.status !== "dados" || c.atualizadoEm >= limite) return [];
      await c.update({ dadosCifrados: null, max: 0 }, { transaction });
      return sequelize.query("DELETE FROM arquivos a WHERE a.conta_id = :id AND a.papel IN (:papeis) AND NOT EXISTS (SELECT 1 FROM documentos d WHERE d.arquivo_id = a.id) RETURNING a.id", { replacements: { id, papeis: PAPEIS_ARQUIVO[tipo] }, type: QueryTypes.SELECT, transaction });
    });
    for (const a of arquivos) await apagar(a.id);
  });
}
export async function limpar() {
  const passos = [...Object.entries(PASSOS).map(([nome, [sql, dias]]) => [nome, () => sequelize.query(sql, { replacements: { limite: dias ? daqui({ dias: -dias }) : agora() } })]), ["arquivos", arquivosQueNaoChegaram], ["rascunhos", rascunhosAbandonados]];
  return cadaUm(passos, ([, fazer]) => fazer(), { juntos: 1 });
}
