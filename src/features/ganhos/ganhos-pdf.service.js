/** O extrato, o informe do ano e o comprovante de cada Pix para baixar. Nada aqui fala da taxa que a empresa paga. */
import { funcao } from "../../config/funcoes.js";
import { Repasse } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { verCpf } from "../../utils/documentos.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { montarPdf } from "../../utils/papel-pdf.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { assinatura } from "../conteudo/emissor.service.js";
import { idsDoExtrato, informe, umPix } from "./ganhos-extrato.service.js";
import { comItens } from "./ganhos-lista.service.js";

const soma = (lista) => reais(lista.reduce((t, p) => t + paraCentavos(p.total), 0));
const dia = (p) => p.paidOn ?? p.date;

export async function pixPdf(req, id) {
  const { papel, ...pix } = await umPix(req.conta.id, id);
  if (pix.situacao !== "pago") throw naoPermitido("nao-pago", "O comprovante sai depois que o Pix cair.");
  pix.items = pix.items.map((i) => ({ ...i, roleName: funcao(i.role)?.nome ?? i.role }));
  return { nome: `comprovante-pix-${dia(pix)}.pdf`, conteudo: await montarPdf("pix", { nome: req.autonomo.nome, pix, papel }) };
}
export async function extratoPdf(req, q) {
  const [ids, papel] = await Promise.all([idsDoExtrato(req.conta.id, q), assinatura("extrato")]);
  const todos = (await comItens(await Repasse.findAll({ where: { id: ids }, order: [["dia", "DESC"], ["criadoEm", "DESC"]] }))).map((p) => ({ ...p, n: p.items.length }));
  const pagos = todos.filter((p) => p.situacao === "pago").sort((a, b) => dia(b).localeCompare(dia(a))), meses = Map.groupBy(pagos, (p) => mesDe(dia(p)));
  const filtro = [q.mes ? nomeDoMes(q.mes) : q.ano && `Ano de ${q.ano}`, q.tipo === "repasse" && "só repasses", q.tipo === "antes" && "só antecipados", q.busca && `busca por "${q.busca}"`].filter(Boolean).join(", ");
  const conteudo = await montarPdf("extrato", {
    nome: req.autonomo.nome, filtro, emitido: diaEm(agora()), papel, total: soma(pagos), aCaminho: todos.filter((p) => p.situacao !== "pago"),
    meses: [...meses].map(([mes, pix]) => ({ name: nomeDoMes(mes), total: soma(pix), pix })),
  });
  return { nome: "extrato.pdf", conteudo };
}
export async function informePdf(req, ano) {
  const { papel, meses, ...i } = await informe(req.conta.id, ano);
  const dados = { ...i, papel, meses: meses.toReversed(), nome: req.autonomo.nome, cpf: verCpf(decifrarTexto(req.conta.cpfCifrado)), emitido: diaEm(agora()) };
  return { nome: `informe-${i.ano}.pdf`, conteudo: await montarPdf("informe", dados) };
}
