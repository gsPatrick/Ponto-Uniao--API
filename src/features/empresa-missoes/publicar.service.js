import { randomUUID } from "node:crypto";
import { Auditoria, Empresa, Missao, sequelize } from "../../models/index.js";
import { conflito, naoPermitido, proibido } from "../../utils/app-error.js";
import { cifrarTexto, seisNumeros } from "../../utils/cripto.js";
import { reais } from "../../utils/horas.js";
import { mudou } from "../avisos/avisar.service.js";
import { lancar } from "../saldo/saldo-lancar.service.js";
import { conferirCursos } from "./cursos-pedidos.service.js";
import { acharUnidade, erroDosDias, montar } from "./montar.service.js";

/** Tudo ou nada: ou todos os dias vão ao ar, com o saldo já descontado, ou nenhum. */
export async function publicarMissoes(gestor, empresa, dados, ip) {
  if (empresa.situacao === "bloqueada") throw proibido("A conta está bloqueada. Para voltar a publicar, pague as faturas vencidas.", "empresa-bloqueada");
  await conferirCursos(dados.needs?.trainings);
  return sequelize.transaction(async (transaction) => {
    // A trava vem primeiro: inserir antes e travar depois prenderia duas publicações uma na outra.
    const unidade = await acharUnidade(gestor, dados.unit, { lock: true, transaction });
    // Relida depois da trava: o encerramento pode ter sido pedido enquanto esperávamos.
    const viva = await Empresa.findByPk(empresa.id, { attributes: ["situacao", "encerramentoPedidoEm"], transaction });
    if (viva.encerramentoPedidoEm || viva.situacao === "encerrada") throw proibido("A empresa está sendo encerrada. Para voltar a publicar, desista do encerramento em Conta.", "empresa-encerrando");
    const pronta = montar(dados, unidade);
    const erro = erroDosDias(pronta, unidade);
    if (erro) throw naoPermitido("horario", erro, { campo: "days" });
    // O preço da função mudou depois que a tela abriu: ninguém paga um valor que não viu.
    // Meio centavo por pessoa pode arredondar diferente no aparelho: isso não é preço novo.
    if (dados.total !== undefined && Math.abs(Math.round(dados.total * 100) - pronta.total) > dados.seats * pronta.dias.length) throw conflito("valor-diferente", "O valor por hora mudou. Confira o novo total e publique de novo.", { campo: "total", total: reais(pronta.total), rate: reais(pronta.valorHoraCentavos) });

    const [lote, pagaAntes] = [randomUUID(), empresa.modo === "saldo"];
    const missoes = await Missao.bulkCreate(pronta.dias.map(({ dia, inicioEm, fimEm }) => ({
      empresaId: empresa.id, unidadeId: unidade.id, funcao: dados.roleId, dia, inicioEm, fimEm, inicioMin: pronta.inicioMin, duracaoMin: pronta.duracaoMin, fuso: unidade.fuso,
      vagas: dados.seats, valorHoraCentavos: pronta.valorHoraCentavos, adicional: dados.bonus, notas: dados.notes, endereco: unidade.endereco, latitude: unidade.latitude, longitude: unidade.longitude,
      exige: pronta.needs, oferece: dados.perks, codigoCifrado: cifrarTexto(seisNumeros()), lote, publicadaPor: gestor.id, publicadaPorNome: gestor.nome, pagaAntes,
    })), { transaction });
    if (pagaAntes) await lancar({ unidadeId: unidade.id, tipo: "missao", centavos: -pronta.total, por: gestor.nome, texto: `${missoes.length} ${missoes.length === 1 ? "missão publicada" : "missões publicadas"}`, chave: `publicar:${lote}` }, transaction);
    await Auditoria.create({ contaId: gestor.contaId, acao: "missao.publicar", alvo: lote, detalhe: { missoes: missoes.length, centavos: pronta.total, pagaAntes }, ip }, { transaction });
    await mudou({ empresa: empresa.id, unidade: unidade.id, lote }, transaction);
    return { ids: missoes.map((m) => m.id), batch: lote };
  });
}
