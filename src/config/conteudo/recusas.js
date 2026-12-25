/**
 * Por que a equipe recusa um arquivo enviado: carteira de trabalho e documentos. É a única lista; o painel e as duas áreas leem daqui.
 *   grupo     "envio": o arquivo não serviu. "fraude": a equipe desconfia dele
 *   devolve   o que já estava aprovado antes da troca volta a valer
 *   texto     o que a pessoa lê. Na suspeita, é neutro: não acusa e diz com quem falar
 */
const NEUTRO = "Não conseguimos aceitar este documento. Fale com o suporte para saber o que fazer.";
const r = (id, grupo, nome, texto) => ({ id, grupo, nome, devolve: grupo === "envio", texto });
export const RECUSAS = Object.freeze([
  r("ilegivel", "envio", "Ilegível", "Não deu para ler o arquivo. Envie de novo, com a imagem inteira e nítida."),
  r("arquivo-errado", "envio", "Arquivo errado", "O arquivo não é o documento que pedimos. Confira e envie de novo."),
  r("incompleto", "envio", "Incompleto", "Falta uma parte do documento. Envie de novo, com todas as páginas."),
  r("suspeita", "fraude", "Suspeita de fraude", NEUTRO),
  r("adulterado", "fraude", "Documento adulterado", NEUTRO),
]);
export const recusaDe = (id) => RECUSAS.find((x) => x.id === id);
/** Ação na auditoria quando a equipe desconfia do arquivo. Quem grava é `abrirAlerta`, em features/alertas; o detalhe leva { alerta, origem, doc, recusa }. */
export const ALERTA_FRAUDE = "alerta.fraude";
/** Na suspeita, a equipe explica o que viu. Fica só no alerta: nunca sai nas rotas da pessoa. */
export const NOTA_MIN = 10;
