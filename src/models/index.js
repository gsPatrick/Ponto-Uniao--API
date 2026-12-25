export { sequelize } from "../config/database.js";
import { Aceite } from "./Aceite.js";
import { Arquivo } from "./Arquivo.js";
import { Auditoria } from "./Auditoria.js";
import { Autonomo } from "./Autonomo.js";
import { AvisoLido } from "./AvisoLido.js";
import { Cadastro } from "./Cadastro.js";
import { Camiseta } from "./Camiseta.js";
import { ChaveAcesso } from "./ChaveAcesso.js";
import { Cobranca } from "./Cobranca.js";
import { Codigo } from "./Codigo.js";
import { Conta } from "./Conta.js";
import { Contestacao } from "./Contestacao.js";
import { Conteudo } from "./Conteudo.js";
import { CursoFeito } from "./CursoFeito.js";
import { Desafio } from "./Desafio.js";
import { Dica } from "./Dica.js";
import { Documento } from "./Documento.js";
import { Email } from "./Email.js";
import { Empresa } from "./Empresa.js";
import { Entrega } from "./Entrega.js";
import { Evento } from "./Evento.js";
import { Fatura } from "./Fatura.js";
import { FaturaItem } from "./FaturaItem.js";
import { Ganho } from "./Ganho.js";
import { Gasto } from "./Gasto.js";
import { Gestor } from "./Gestor.js";
import { Historico } from "./Historico.js";
import { Inscricao } from "./Inscricao.js";
import { ListaPessoa } from "./ListaPessoa.js";
import { Mensagem } from "./Mensagem.js";
import { Missao } from "./Missao.js";
import { Modelo } from "./Modelo.js";
import { Movimento } from "./Movimento.js";
import { NotaApp } from "./NotaApp.js";
import { Participacao } from "./Participacao.js";
import { Pedido } from "./Pedido.js";
import { Reacao } from "./Reacao.js";
import { Relacao } from "./Relacao.js";
import { Repasse } from "./Repasse.js";
import { Retencao } from "./Retencao.js";
import { Sessao } from "./Sessao.js";
import { Suspensao } from "./Suspensao.js";
import { Unidade } from "./Unidade.js";

const daConta = { foreignKey: "contaId", as: "conta" };
Conta.hasMany(Sessao, { foreignKey: "contaId", as: "sessoes" }); Sessao.belongsTo(Conta, daConta);
Conta.hasMany(Aceite, { foreignKey: "contaId", as: "aceites" });
Conta.hasMany(Arquivo, { foreignKey: "contaId", as: "arquivos" });
Conta.hasOne(Cadastro, { foreignKey: "contaId", as: "cadastro" }); Cadastro.belongsTo(Conta, daConta);
Conta.hasOne(Autonomo, { foreignKey: "contaId", as: "autonomo" }); Autonomo.belongsTo(Conta, daConta);
Conta.hasOne(Gestor, { foreignKey: "contaId", as: "gestor" }); Gestor.belongsTo(Conta, daConta);
Empresa.hasMany(Unidade, { foreignKey: "empresaId", as: "unidades" }); Unidade.belongsTo(Empresa, { foreignKey: "empresaId", as: "empresa" });
Empresa.hasMany(Gestor, { foreignKey: "empresaId", as: "gestores" }); Gestor.belongsTo(Empresa, { foreignKey: "empresaId", as: "empresa" });
Gestor.belongsTo(Unidade, { foreignKey: "unidadeId", as: "unidade" });

const liga = (de, para, chave, um, muitos) => { de.belongsTo(para, { foreignKey: chave, as: um }); if (muitos) para.hasMany(de, { foreignKey: chave, as: muitos }); };
liga(Missao, Empresa, "empresaId", "empresa", "missoes"); liga(Missao, Unidade, "unidadeId", "unidade", "missoes");
liga(Participacao, Missao, "missaoId", "missao", "participacoes"); liga(Participacao, Conta, "contaId", "conta", "participacoes");
Participacao.belongsTo(Autonomo, { foreignKey: "contaId", targetKey: "contaId", as: "autonomo", constraints: false });
liga(Historico, Participacao, "participacaoId", "participacao", "historico");
liga(Suspensao, Participacao, "participacaoId", "participacao"); liga(Modelo, Empresa, "empresaId", "empresa", "modelos");
liga(FaturaItem, Fatura, "faturaId", "fatura", "itens"); liga(FaturaItem, Missao, "missaoId", "missao"); liga(FaturaItem, Participacao, "participacaoId", "participacao");
liga(Fatura, Empresa, "empresaId", "empresa", "faturas"); liga(Cobranca, Fatura, "faturaId", "fatura", "cobrancas"); liga(Cobranca, Unidade, "unidadeId", "unidade");
liga(Movimento, Unidade, "unidadeId", "unidade", "movimentos"); liga(Movimento, Missao, "missaoId", "missao");
liga(Ganho, Participacao, "participacaoId", "participacao"); Participacao.hasOne(Ganho, { foreignKey: "participacaoId", as: "ganho" });
liga(Ganho, Missao, "missaoId", "missao"); liga(Ganho, Repasse, "repasseId", "repasse", "ganhos"); liga(Retencao, Ganho, "ganhoId", "ganho", "retencoes");
liga(Contestacao, Ganho, "ganhoId", "ganho"); liga(Contestacao, Fatura, "faturaId", "fatura"); liga(Contestacao, Participacao, "participacaoId", "participacao");
liga(Entrega, Evento, "eventoId", "evento", "entregas"); liga(Mensagem, Pedido, "pedidoId", "pedido", "mensagens"); liga(Pedido, Conta, "contaId", "conta");
liga(Documento, Conta, "contaId", "conta"); liga(Documento, Arquivo, "arquivoId", "arquivo");

export {
  Aceite, Arquivo, Auditoria, Autonomo, AvisoLido, Cadastro, Camiseta, ChaveAcesso, Cobranca, Codigo, Conta, Contestacao, Conteudo, CursoFeito, Desafio, Dica, Documento,
  Email, Empresa, Entrega, Evento, Fatura, FaturaItem, Ganho, Gasto, Gestor, Historico, Inscricao, ListaPessoa, Mensagem, Missao, Modelo, Movimento, NotaApp,
  Participacao, Pedido, Reacao, Relacao, Repasse, Retencao, Sessao, Suspensao, Unidade,
};
