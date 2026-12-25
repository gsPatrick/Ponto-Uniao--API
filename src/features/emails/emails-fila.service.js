/** Manda o que está na fila. Pode rodar em várias cópias da API: cada uma pega linhas diferentes. */
import { Email, sequelize } from "../../models/index.js";
import { CONEXOES, enviarEmail, semVolta } from "../../providers/email/index.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";
import { ESPERAS_SEG, LOTE, POSSE_SEG, VOLTAS } from "./emails.constants.js";
import { montarDaVersao } from "./emails-textos.service.js";

const mudar = (id, campos) => Email.update(campos, { where: { id, situacao: "esperando" } });
/** Terminou, de um jeito ou de outro: o conteúdo sai do banco. */
const fechar = (id, situacao, erro = "") => mudar(id, { situacao, erro, conteudoCifrado: null });
/** A resposta do servidor costuma repetir o endereço da pessoa. */
const semEndereco = (t) => String(t).replace(/[^\s<>]+@[^\s<>]+/g, "…").slice(0, 200);

export async function entregarUm({ id, modelo, conteudoCifrado, tentativas, venceEm, conteudoVersao }) {
  if (venceEm <= agora()) return fechar(id, "vencido");
  try {
    const { para, dados } = JSON.parse(decifrarTexto(conteudoCifrado));
    // Trocaram o texto enquanto ele esperava? Sai com o do dia em que nasceu, que é o que `conteudo_versao` guarda.
    await enviarEmail({ id, para, ...(await montarDaVersao(modelo, dados, conteudoVersao)) });
  } catch (e) {
    const erro = semEndereco(e.message), fim = semVolta(e) || tentativas > ESPERAS_SEG.length;
    log.warn({ email: id, modelo, tentativas, codigo: e.code, motivo: erro }, fim ? "e-mail não saiu" : "e-mail vai tentar de novo");
    return fim ? fechar(id, "falhou", erro) : mudar(id, { proximaEm: daqui({ segundos: ESPERAS_SEG[tentativas - 1] }), erro });
  }
  return fechar(id, "enviado");
}
async function pegar() {
  const [linhas] = await sequelize.query(`UPDATE emails SET tentativas = tentativas + 1, proxima_em = :posse, atualizado_em = now()
    WHERE id IN (SELECT id FROM emails WHERE situacao = 'esperando' AND proxima_em <= :quando ORDER BY proxima_em LIMIT :lote FOR UPDATE SKIP LOCKED)
    RETURNING id, modelo, conteudo_cifrado AS "conteudoCifrado", tentativas, vence_em AS "venceEm", conteudo_versao AS "conteudoVersao"`, { replacements: { quando: agora(), posse: daqui({ segundos: POSSE_SEG }), lote: LOTE } });
  return linhas;
}
/** Devolve quantos tratou. */
export async function entregarEmails() {
  let feitos = 0;
  for (let volta = 0; volta < VOLTAS; volta++) {
    const fila = await pegar();
    if (!fila.length) break;
    feitos += fila.length;
    const trabalhar = async () => { for (let e = fila.pop(); e; e = fila.pop()) await entregarUm(e).catch((x) => log.error({ motivo: x.message }, "e-mail não tratado")); };
    await Promise.all(Array.from({ length: CONEXOES }, trabalhar));
  }
  return feitos;
}
