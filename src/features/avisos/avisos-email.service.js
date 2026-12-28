/** O aviso por e-mail. Aqui não entra na fila de e-mails: a entrega do aviso já tem as próprias tentativas. */
import { BOTOES } from "../../config/conteudo/avisos.js";
import { Empresa, Fatura } from "../../models/index.js";
import { enviarEmail } from "../../providers/email/index.js";
import { diaPorExtenso, nomeDoMes } from "../../utils/calendario.js";
import { emReais } from "../../utils/moeda.js";
import { log } from "../../utils/log.js";
import { montarDaVersao, montarDeAgora } from "../emails/emails-textos.service.js";
import { AREA } from "./avisos.constants.js";
import { enderecoDe } from "./avisos-mensagem.service.js";
import { botaoDe } from "./avisos-textos.service.js";

/** O desenho no alto do e-mail. O que não está aqui usa `alerta`, que serve para notícia boa e ruim. */
const CENA = {
  autonomo: { abriu: "convite", perto: "convite", lembrete: "encaixe", horas: "encaixe", cancelada: "saiu", responder: "ajuste", maisTempo: "ajuste", pix: "passa", antecipacao: "passa", pixVoltou: "ajuste", suspensao: "ajuste" },
  empresa: { vagas: "convite", desistiu: "saiu", chegou: "encaixe", horas: "fatura", fatura: "fatura", limite: "fatura", recarga: "passa", saldoBaixo: "ajuste" },
};
const CENA_DA_FASE = { perto: "fatura", hoje: "fatura", venceu: "ajuste" };
/** No e-mail ninguém "toca para ver": o botão já diz o que fazer. */
const semToque = (t) => t.replace(/\s*Toque para [^.]*\./g, "").trim();

async function lembreteDeFatura(evento) {
  const [, id, fase] = evento.chave?.match(/^fatura:([0-9a-f-]{36}):(perto|hoje|venceu)$/) ?? [];
  const f = id && await Fatura.findByPk(id);
  if (!f || f.situacao !== "aberta") return null;
  const empresa = await Empresa.findByPk(f.empresaId, { attributes: ["nome"] });
  return ["fatura-lembrete", { area: "empresa", empresa: empresa.nome, titulo: evento.titulo, [fase]: true, cenaFase: CENA_DA_FASE[fase], mes: nomeDoMes(f.competencia), total: emReais(f.totalCentavos), vencimento: diaPorExtenso(f.vencimento) }];
}
/** "Ver" sozinho não diz nada em um e-mail. Se a equipe trocou o botão, vale o dela. */
const botaoDoEmail = (area, tipo, botao) => (tipo === "evento" && botao === BOTOES[area].evento ? "Abrir o Ponto União" : botao);
const umAviso = (area, { tipo, titulo, texto, missaoId }, botao) => ["aviso", {
  area, titulo, texto: semToque(texto), cenaAviso: CENA[area]?.[tipo] ?? "alerta", botao: botaoDoEmail(area, tipo, botao), link: enderecoDe(area, tipo, missaoId),
}];
/** Para a prévia do painel: { assunto, texto, html }. */
export async function montarDoAviso(area, { botao, ...aviso }) {
  const { remetente: _, ...pronto } = await montarDeAgora(...umAviso(area, aviso, botao));
  return pronto;
}
/** Monta os e-mails, um por vez, e devolve o envio, que não vai mais ao banco. O texto é o de quando o aviso entrou na fila. */
export async function porEmail({ conta, avisos, juntar }) {
  const area = AREA[conta.tipo], prontos = [];
  const montar = async (quais, { id }, versao, modelo) => {
    try { prontos.push({ quais, email: { id, para: conta.email, conta: conta.id, ...(await montarDaVersao(...(await modelo()), versao)) } }); } catch (e) { log.warn({ tipo: e.name, motivo: e.message }, "aviso por e-mail não foi montado"); prontos.push({ quais }); }
  };
  if (juntar) {
    const lista = avisos.map((a) => ({ titulo: a.evento.titulo, texto: semToque(a.evento.texto) }));
    await montar(avisos, avisos[0], Math.max(...avisos.map((a) => a.conteudoVersao)), () => ["avisos-juntos", { area, quantos: avisos.length, primeiro: lista[0].titulo, lista }]);
  } else for (const a of avisos) await montar([a], a, a.conteudoVersao, async () => (await lembreteDeFatura(a.evento)) ?? umAviso(area, a.evento, await botaoDe(area, a.evento)));
  return { enviar: async () => {
    const faltou = new Map();
    for (const { quais, email } of prontos) {
      try { if (!email) throw new Error("não foi montado"); await enviarEmail(email); } catch (e) { log.warn({ codigo: e.code, tipo: e.name }, "aviso por e-mail não saiu"); quais.forEach((a) => faltou.set(a.id, "O e-mail não saiu.")); }
    }
    return { faltou };
  } };
}
