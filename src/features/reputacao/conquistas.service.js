/** As 16 conquistas de WorkerProfile/badges.js, com as mesmas contas e textos. */
import { ativas } from "../../config/funcoes.js";
import { Arquivo, CursoFeito } from "../../models/index.js";
import { PAPEL } from "../fotos/fotos.constants.js";
import { fichaDe } from "../missoes/requisitos.service.js";
import { contagens } from "./numeros.service.js";
import { funcoesLivres } from "./pontuacao.service.js";

const passo = (group, name, text, agora, max) => ({ group, name, text, now: Math.min(agora, max), max, ok: agora >= max, left: `${Math.min(agora, max)} de ${max}` });
const simNao = (group, name, text, ok, left = "Ainda não") => ({ group, name, text, now: ok ? 1 : 0, max: 1, ok, left });

export async function listarConquistas(autonomo) {
  const contaId = autonomo.contaId;
  const [f, c, foto, cursos] = await Promise.all([fichaDe(contaId), contagens(contaId), Arquivo.count({ where: { contaId, papel: PAPEL[512], situacao: "pronto" } }), CursoFeito.count({ where: { contaId, origem: ["curso", "turma"] } })]);
  const itens = [
    passo("Missões", "Primeira missão", "Uma missão cumprida", f.feitas, 1),
    passo("Missões", "Dez missões", "Dez missões cumpridas", f.feitas, 10),
    passo("Missões", "Vinte e cinco", "Vinte e cinco missões cumpridas", f.feitas, 25),
    passo("Missões", "Cinquenta", "Cinquenta missões cumpridas", f.feitas, 50),
    passo("Missões", "Cem", "Cem missões cumpridas", f.feitas, 100),
    passo("Missões", "Faz de tudo", "Missões em três funções diferentes", c.funcoesFeitas, 3),
    passo("Missões", "Cinco Pix", "Cinco repasses recebidos", c.pixRecebidos, 5),
    simNao("Reputação", "Presença certa", "Nenhuma falta", f.feitas > 0 && !f.faltas, f.feitas ? "Com falta" : "Ainda não"),
    simNao("Reputação", "Muito bem avaliado", "Nota 4,8 ou mais", f.nota >= 4.8, f.nota ? `Sua nota é ${f.nota.toLocaleString("pt-BR")}` : "Ainda sem nota"),
    passo("Reputação", "Dez vezes cinco", "Dez avaliações com cinco estrelas", c.cincoEstrelas, 10),
    passo("Reputação", "Trinta vezes cinco", "Trinta avaliações com cinco estrelas", c.cincoEstrelas, 30),
    passo("Aprendizado", "Primeiro curso", "Um curso concluído", cursos, 1),
    passo("Aprendizado", "Sempre aprendendo", "Três cursos concluídos", cursos, 3),
    passo("Aprendizado", "Portas abertas", "Todas as funções liberadas", funcoesLivres(f).length, ativas().length),
    simNao("Perfil", "Rosto conhecido", "Foto de perfil no lugar", foto > 0),
    simNao("Perfil", "Boa apresentação", "Contou quem é e onde já trabalhou", !!autonomo.bio && autonomo.experiencias.length > 0),
  ];
  return { itens, total: itens.length, conquistadas: itens.filter((i) => i.ok).length };
}
