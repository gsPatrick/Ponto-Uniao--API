/** Uma missão com tudo o que a tela precisa para dizer se dá para reservar e, se não der, por quê. */
import { ListaPessoa, Missao } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { horarioOcupado } from "../missoes/horario-ocupado.service.js";
import { maisNaLoja, verMissao } from "../missoes/lista-autonomo.service.js";
import { daqui, fimDe } from "../missoes/minha-parte.service.js";
import { fichaDe, oQueFalta, requisitos } from "../missoes/requisitos.service.js";
import { bloqueado } from "../missoes/reserva.service.js";
import { COM_GENTE, dentro, perdeuLugar } from "../participacao/participacao.service.js";
import { suspensaoAtiva, verPausa } from "../suspensao/suspensao.service.js";

export async function verDetalhe(quem, id) {
  const { conta, autonomo } = quem;
  const m = await Missao.findByPk(id, { include: COM_GENTE });
  if (!m) throw naoExiste("Não encontramos esta missão.");
  const minha = dentro(m).find((p) => p.contaId === conta.id);
  const perdida = m.participacoes.some((p) => p.contaId === conta.id && perdeuLugar(p));
  const barrada = !minha && await bloqueado(conta.id, m.empresaId);
  if (barrada && !perdida) throw naoExiste("Não encontramos esta missão.");

  const extra = minha?.extraEstado === "pedida" ? minha.extraMin : 0;
  const [ficha, pausa, marcas, choque, mais] = await Promise.all([
    fichaDe(conta.id), suspensaoAtiva(conta.id),
    ListaPessoa.findAll({ where: { contaId: conta.id, missaoId: id }, attributes: ["tipo"] }),
    !minha || extra ? horarioOcupado(conta.id, { id, inicioEm: m.inicioEm, fimEm: daqui(fimDe(m, minha), extra) }) : null,
    maisNaLoja(quem, m),
  ]);
  const { pronto, ...falta } = oQueFalta(m, ficha);
  const livre = !minha && !barrada && !m.canceladaEm && m.empresa.situacao !== "desativada" && m.inicioEm > agora() && dentro(m).length < m.vagas;
  return {
    ...verMissao(m, autonomo), requisitos: requisitos(m, ficha), falta, choque, pause: verPausa(pausa),
    podeReservar: livre && pronto && !choque && !pausa,
    salva: marcas.some((x) => x.tipo === "salva"), aviseMe: marcas.some((x) => x.tipo === "avise"), mais,
  };
}
