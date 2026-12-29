/** Tudo o que é da pessoa. Fica de fora o que é da loja ou de outra gente: código, nomes, quem publicou e o recado, que pode citar alguém. */
import { AulaFeita, Autonomo, CursoFeito, Gasto, ListaPessoa, Missao, Participacao, Relacao, Empresa, Repasse, Sessao, Suspensao } from "../../models/index.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { verCpf } from "../../utils/documentos.js";
import { reais } from "../../utils/horas.js";
import { diaEm, momentoEm } from "../../utils/tempo.js";
import { perfilBase } from "../autonomo-perfil/perfil-base.service.js";
import { comItens, consulta, emAberto, ganhoTela, retidos } from "../ganhos/ganhos-lista.service.js";
import { proximoRepasse } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { paraAutonomo } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";
import { numerosAutonomo } from "../reputacao/numeros.service.js";
import { minhasTurmas } from "../turmas/turmas.service.js";
import { copiaDaComunidade } from "../comunidade/seguranca.service.js";
import { apoioBase } from "../suporte/apoio-base.service.js";
import { comFalta, verPausa } from "../suspensao/suspensao.service.js";

function missaoMinha(m, contaId) {
  const { people, lost, notes, company, ...dela } = paraAutonomo(m, contaId);
  return { ...dela, minhaParte: people.find((p) => p.id === "voce") ?? null };
}
async function missoes(contaId) {
  const minhas = await Participacao.findAll({ where: { contaId }, attributes: ["missaoId", "situacao", "atualizadoEm"] });
  const lista = minhas.length ? await Missao.findAll({ where: { id: [...new Set(minhas.map((p) => p.missaoId))] }, include: COM_GENTE, order: [["inicioEm", "DESC"]] }) : [];
  const saiu = new Map(minhas.filter((p) => p.situacao === "saiu").map((p) => [p.missaoId, p]));
  return {
    missoes: lista.map((m) => missaoMinha(m, contaId)).filter((m) => m.minhaParte),
    cancelamentos: lista.filter((m) => saiu.has(m.id)).map((m) => ({ role: m.funcao, place: m.empresa.nome, date: m.dia, on: diaEm(saiu.get(m.id).atualizadoEm, m.fuso) })),
  };
}
/** O dia gravado no ganho manda. Sem ganho em aberto, ou com o Pix atrasado, vale o próximo dia de repasse. */
async function diaDoRepasse(contaId) {
  const hoje = diaEm(agora());
  const [{ dia }] = await consulta("SELECT min(repasse_previsto)::text AS dia FROM ganhos WHERE conta_id = :contaId AND repasse_id IS NULL", { contaId });
  return dia >= hoje ? dia : proximoRepasse(hoje);
}
const contestacoes = (contaId) => consulta("SELECT tipo, motivo, texto, situacao, resposta, to_char(criado_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS data FROM contestacoes WHERE conta_id = :contaId ORDER BY criado_em DESC", { contaId });

/** Onde a pessoa estava em cada missão, enquanto o prazo de guarda não passa. */
const localizacoes = (contaId) => consulta("SELECT p.missao_id AS missao, o.momento, o.latitude, o.longitude, o.km, o.em FROM posicoes_missao o JOIN participacoes p ON p.id = o.participacao_id WHERE p.conta_id = :contaId ORDER BY o.em DESC", { contaId });
export async function copiaAutonomo(conta) {
  const contaId = conta.id;
  const autonomo = await Autonomo.findByPk(contaId);
  const [perfil, apoio, trabalho, numeros, abertos, repasses, analise, suspensoes, cursos, gastos, listas, lojas, contestados, sessoes, diaRepasse, turmas, comunidade, aulas] = await Promise.all([
    perfilBase(autonomo, conta), apoioBase(conta), missoes(contaId), numerosAutonomo(contaId), emAberto(contaId), Repasse.findAll({ where: { contaId }, order: [["dia", "ASC"]] }).then(comItens), retidos(contaId),
    Suspensao.findAll({ where: { contaId }, include: comFalta, order: [["desde", "DESC"]] }), CursoFeito.findAll({ where: { contaId } }), Gasto.findAll({ where: { contaId }, order: [["dia", "DESC"]] }), ListaPessoa.findAll({ where: { contaId } }),
    // Só as que a própria pessoa escondeu. Que uma loja a favoritou ou bloqueou é dado da loja.
    Relacao.findAll({ where: { contaId, tipo: "escondida" } }).then((r) => (r.length ? Empresa.findAll({ where: { id: r.map((x) => x.empresaId) }, attributes: ["nome"] }) : [])),
    contestacoes(contaId), Sessao.findAll({ where: { contaId, encerradaEm: null } }), diaDoRepasse(contaId), minhasTurmas(contaId), copiaDaComunidade(contaId), AulaFeita.findAll({ where: { contaId } }),
  ]);
  const { nome, ...contato } = perfil;
  const lista = (tipo) => listas.filter((l) => l.tipo === tipo).map((l) => l.missaoId);
  return {
    configuracoes: { ...conta.preferencias, ...contato, pix: decifrarTexto(autonomo.pixCifrado), duasEtapas: conta.duasEtapas, ...apoio, salvas: lista("salva"), aviseMe: lista("avise"), lojasBloqueadas: lojas.map((e) => e.nome), gastos: gastos.map((g) => ({ id: g.id, tipo: g.tipo, valor: reais(g.centavos), data: g.dia, nota: g.nota })) },
    dados: {
      perfil: { nome, cpf: verCpf(decifrarTexto(conta.cpfCifrado)), desde: diaEm(conta.criadoEm), ...numeros, cursos: cursos.map((c) => ({ curso: c.curso, em: diaEm(c.em), origem: c.origem })), aulas: aulas.map((a) => ({ curso: a.curso, aula: a.aula === "*" ? "Parte do aplicativo" : a.aula, em: diaEm(a.em) })) },
      turmas, comunidade, ...trabalho, proximoRepasse: { date: diaRepasse, items: abertos.map(ganhoTela) }, repasses: repasses.filter((r) => !r.early), antecipacoes: repasses.filter((r) => r.early),
      suspensao: verPausa(suspensoes.find((s) => !s.encerradaEm && s.fimEm > agora())) ?? null, suspensoes: suspensoes.map(verPausa), valoresRetidos: [...analise.holds, ...analise.descontados], contestacoes: contestados, localizacoes: await localizacoes(conta.id),
      aparelhos: sessoes.map((s) => ({ aparelho: s.aparelho, navegador: s.navegador, sistema: s.sistema, ip: s.ip, desde: momentoEm(s.criadoEm), ultimoAcesso: momentoEm(s.ultimoAcesso) })),
    },
  };
}
