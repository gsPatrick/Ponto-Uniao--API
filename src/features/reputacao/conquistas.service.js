/** As 16 conquistas. As metas são do painel, e a que a pessoa já ganhou não se perde quando a meta sobe. */
import { ativas } from "../../config/funcoes.js";
import { metas } from "../../config/conteudo/metas.js";
import { regra } from "../../config/regras.js";
import { Arquivo, ConquistaGanha, CursoFeito } from "../../models/index.js";
import { PAPEL } from "../fotos/fotos.constants.js";
import { fichaDe } from "../missoes/requisitos.service.js";
import { contagens } from "./numeros.service.js";
import { funcoesLivres } from "./pontuacao.service.js";

/** As que são sim ou não: { ok, left }. */
const outras = (f, foto, autonomo) => ({
  "Presença certa": [f.feitas > 0 && !f.faltas, f.feitas ? "Com falta" : "Ainda não"],
  "Muito bem avaliado": [f.nota >= regra.META_NOTA, f.nota ? `Sua nota é ${f.nota.toLocaleString("pt-BR")}` : "Ainda sem nota"],
  "Rosto conhecido": [foto > 0, "Ainda não"], "Boa apresentação": [!!autonomo.bio && autonomo.experiencias.length > 0, "Ainda não"],
});
export async function listarConquistas(autonomo) {
  const contaId = autonomo.contaId;
  const [f, c, foto, cursos, ganhas] = await Promise.all([
    fichaDe(contaId), contagens(contaId), Arquivo.count({ where: { contaId, papel: PAPEL[512], situacao: "pronto" } }), CursoFeito.count({ where: { contaId, origem: ["curso", "turma", "equipe"] } }),
    ConquistaGanha.findAll({ where: { contaId }, attributes: ["conquista"], raw: true }).then((l) => new Set(l.map((x) => x.conquista))),
  ]);
  const feito = { ...c, feitas: f.feitas, cursos }, simNao = outras(f, foto, autonomo), funcoes = ativas().length;
  const itens = metas(regra, funcoes).map(({ group, name, text, max, conta, meta }) => {
    const sim = simNao[name], agora = sim ? Number(sim[0]) : name === "Portas abertas" ? funcoesLivres(f).length : feito[conta], ganha = ganhas.has(meta), ok = ganha || agora >= max;
    const now = ganha ? max : Math.min(agora, max);
    return { group, name, text, now, max, ok, left: sim ? sim[1] : `${now} de ${max}` };
  });
  return { itens, total: itens.length, conquistadas: itens.filter((i) => i.ok).length };
}
