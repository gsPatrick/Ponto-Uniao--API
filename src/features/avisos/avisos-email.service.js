/** O aviso por e-mail. Aqui não entra na fila de e-mails: a entrega do aviso já tem as próprias tentativas. */
import { Empresa, Fatura } from "../../models/index.js";
import { enviarEmail } from "../../providers/email/index.js";
import { diaPorExtenso, nomeDoMes } from "../../utils/calendario.js";
import { emReais } from "../../utils/moeda.js";
import { montarEmail } from "../../utils/email-html.js";
import { log } from "../../utils/log.js";
import { AREA } from "./avisos.constants.js";
import { enderecoDe } from "./avisos-mensagem.service.js";
import { tipoDe } from "./avisos-regras.service.js";

/** O desenho no alto do e-mail. O que não está aqui usa `alerta`, que serve para notícia boa e ruim. */
const CENA = {
  autonomo: { abriu: "convite", perto: "convite", lembrete: "encaixe", horas: "encaixe", cancelada: "saiu", responder: "ajuste", maisTempo: "ajuste", pix: "passa", antecipacao: "passa", pixVoltou: "ajuste", suspensao: "ajuste" },
  empresa: { vagas: "convite", desistiu: "saiu", chegou: "encaixe", horas: "fatura", fatura: "fatura", limite: "fatura", recarga: "passa", saldoBaixo: "ajuste" },
};
const FASE = {
  perto: ["fatura", "Vence em", "Pague até o vencimento para continuar publicando normalmente."],
  hoje: ["fatura", "Vence em", "Pague hoje para continuar publicando normalmente."],
  venceu: ["ajuste", "Venceu em", "Pague agora para não parar de publicar missões."],
};
/** No e-mail ninguém "toca para ver": o botão já diz o que fazer. */
const semToque = (t) => t.replace(/\s*Toque para [^.]*\./g, "").trim();

async function lembreteDeFatura(evento) {
  const [, id, fase] = evento.chave?.match(/^fatura:([0-9a-f-]{36}):(perto|hoje|venceu)$/) ?? [];
  const f = id && await Fatura.findByPk(id);
  if (!f || f.situacao !== "aberta") return null;
  const [cenaFase, vencida, texto] = FASE[fase], empresa = await Empresa.findByPk(f.empresaId, { attributes: ["nome"] });
  return montarEmail("fatura-lembrete", { area: "empresa", empresa: empresa.nome, titulo: evento.titulo, texto, cenaFase, vencida, mes: nomeDoMes(f.competencia), total: emReais(f.totalCentavos), vencimento: diaPorExtenso(f.vencimento) });
}
const umAviso = (area, { tipo, titulo, texto, missaoId }) => montarEmail("aviso", {
  area, titulo, texto: semToque(texto), cenaAviso: CENA[area]?.[tipo] ?? "alerta", botao: tipo === "evento" ? "Abrir o Ponto União" : tipoDe(area, tipo).botao, link: enderecoDe(area, tipo, missaoId),
});
export async function porEmail({ conta, avisos, juntar }) {
  const area = AREA[conta.tipo];
  const mandar = async (id, montar) => {
    try { await enviarEmail({ id, para: conta.email, ...(await montar()) }); return true; } catch (e) { log.warn({ codigo: e.code, tipo: e.name }, "aviso por e-mail não saiu"); return false; }
  };
  const faltou = new Map(), perdeu = (a) => faltou.set(a.id, "O e-mail não saiu.");
  if (juntar) {
    const lista = avisos.map((a) => ({ titulo: a.evento.titulo, texto: semToque(a.evento.texto) }));
    if (!(await mandar(avisos[0].id, () => montarEmail("avisos-juntos", { area, quantos: avisos.length, primeiro: lista[0].titulo, lista })))) avisos.forEach(perdeu);
  } else for (const a of avisos) {
    if (!(await mandar(a.id, async () => (await lembreteDeFatura(a.evento)) ?? umAviso(area, a.evento)))) perdeu(a);
  }
  return { faltou };
}
