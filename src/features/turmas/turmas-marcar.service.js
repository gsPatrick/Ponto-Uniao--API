/** A equipe confirma quem foi e quem concluiu. Concluir libera o curso da turma no perfil; desmarcar tira só o que esta turma liberou. */
import { Auditoria, Conta, CursoFeito, sequelize, Turma, TurmaInscricao } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { avisar, mudou } from "../avisos/avisar.service.js";
import { carteiraValida, liberarDaCarteira } from "../cursos/carteira.service.js";
import { nomeCurso } from "../missoes/missoes.constants.js";
import { OCUPAM_LUGAR } from "./turmas.constants.js";
import { verTurma } from "./turmas-equipe.service.js";

async function liberar(t, contaId, transaction) {
  if (!t.curso) return;
  const linha = { contaId, curso: t.curso }, daTurma = { origem: "turma", turmaId: t.id, em: agora() };
  await CursoFeito.bulkCreate([{ ...linha, ...daTurma }], { ignoreDuplicates: true, transaction });
  await CursoFeito.update(daTurma, { where: { ...linha, origem: "carteira" }, transaction }); // com o curso feito, vale por ele
}
/** O curso feito no aplicativo ou em outra turma fica. Se a carteira aceita já abria a função, ela volta a valer por ali. */
async function tirar(t, contaId, transaction) {
  const meu = await CursoFeito.findOne({ where: { contaId, turmaId: t.id }, transaction });
  if (!meu) return;
  await meu.destroy({ transaction });
  const outras = await TurmaInscricao.findAll({ where: { contaId, situacao: "concluiu" }, include: { model: Turma, as: "turma", required: true, where: { curso: meu.curso } }, order: [["marcadaEm", "ASC"]], transaction });
  if (outras.length) await CursoFeito.create({ contaId, curso: meu.curso, origem: "turma", turmaId: outras[0].turmaId, em: outras[0].marcadaEm }, { transaction });
  else await liberarDaCarteira(await carteiraValida(contaId, transaction), transaction);
}
const aviso = (t, concluiu) => ({ modelo: !concluiu ? "turma-desmarcada" : t.curso ? "curso-concluido" : "turma-concluida", dados: { turma: t.nome, ...(t.curso && { curso: nomeCurso(t.curso) }) } });
/** marcas: [{ conta, marca }], uma por pessoa. marca: "presente", "concluiu", "faltou" ou null, que desfaz. Vale para todas, ou para nenhuma. Repetir não muda nada. */
export async function marcarTurma(equipe, id, { marcas }, ip) {
  await sequelize.transaction(async (transaction) => {
    const t = await Turma.findByPk(id, { lock: true, transaction });
    if (!t) throw naoExiste("Não encontramos esta turma.");
    if (t.canceladaEm) throw naoPermitido("turma-cancelada", "Esta turma foi cancelada.");
    if (!t.inicioEm || t.inicioEm > agora()) throw naoPermitido("cedo", "Marque a presença depois que a turma começar.");
    const nova = new Map(marcas.map((m) => [m.conta, m.marca ?? "inscrita"])), ids = [...nova.keys()];
    // A pessoa antes da inscrição, como faz a exclusão da conta.
    await Conta.findAll({ where: { id: ids }, attributes: ["id"], order: [["id", "ASC"]], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const lista = await TurmaInscricao.findAll({ where: { turmaId: id, contaId: ids, situacao: OCUPAM_LUGAR }, lock: true, transaction });
    if (lista.length !== ids.length) throw naoExiste("Alguém desta lista não está mais na turma. Atualize a página.");
    for (const i of lista.filter((x) => x.situacao !== nova.get(x.contaId))) {
      const de = i.situacao, para = nova.get(i.contaId), concluiu = para === "concluiu", desfaz = para === "inscrita";
      await i.update({ situacao: para, marcadaEm: desfaz ? null : agora(), marcadaPor: desfaz ? null : equipe.id }, { transaction });
      await Auditoria.create({ contaId: equipe.id, acao: "turma.marcar", alvo: i.contaId, detalhe: { turma: id, de, para, curso: t.curso }, ip, em: agora() }, { transaction });
      if (concluiu) await liberar(t, i.contaId, transaction);
      if (de === "concluiu") await tirar(t, i.contaId, transaction);
      if (concluiu || de === "concluiu") await avisar({ conta: i.contaId, ...aviso(t, concluiu) }, transaction);
      else await mudou({ conta: i.contaId }, transaction);
    }
  });
  return verTurma(id);
}
