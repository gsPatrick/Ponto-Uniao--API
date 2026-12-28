/** Único lugar que junta as rotas da versão atual. */
import { Router } from "express";
import acesso from "../features/acesso/acesso.routes.js";
import arquivos from "../features/arquivos/arquivos.routes.js";
import cadastro from "../features/cadastro/cadastro.routes.js";
import { cepRoutes, cnpjRoutes } from "../features/consultas/consultas.routes.js";
import conta from "../features/conta/conta.routes.js";
import convites from "../features/convites/convites.routes.js";
import avisosPainel from "../features/avisos/avisos-painel.routes.js";
import emails from "../features/emails/emails.routes.js";
import equipe from "../features/equipe/equipe.routes.js";
import missoes from "../features/missoes/missoes.routes.js";
import autonomoMissoes from "../features/autonomo-missoes/autonomo-missoes.routes.js";
import autonomoListas from "../features/autonomo-listas/autonomo-listas.routes.js";
import suspensao from "../features/suspensao/suspensao.routes.js";
import empresaMissoes from "../features/empresa-missoes/empresa-missoes.routes.js";
import empresaModelos from "../features/empresa-modelos/empresa-modelos.routes.js";
import empresaPessoas from "../features/empresa-pessoas/empresa-pessoas.routes.js";
import ganhos from "../features/ganhos/ganhos.routes.js";
import faturas from "../features/faturas/faturas.routes.js";
import saldo from "../features/saldo/saldo.routes.js";
import pagamentos from "../features/pagamentos/pagamentos.routes.js";
import avisos, { equipeAvisos } from "../features/avisos/avisos.routes.js";
import eventos from "../features/eventos/eventos.routes.js";
import autonomoPerfil from "../features/autonomo-perfil/autonomo-perfil.routes.js";
import reputacao from "../features/reputacao/reputacao.routes.js";
import avaliacoes from "../features/avaliacoes/avaliacoes.routes.js";
import cursos from "../features/cursos/cursos.routes.js";
import fotos, { equipeEu } from "../features/fotos/fotos.routes.js";
import empresaEncerrar, { equipeEncerrar } from "../features/empresa-encerrar/empresa-encerrar.routes.js";
import empresaConta from "../features/empresa-conta/empresa-conta.routes.js";
import suporte from "../features/suporte/suporte.routes.js";
import documentos from "../features/documentos/documentos.routes.js";
import termos from "../features/termos/termos.routes.js";
import lgpd from "../features/lgpd/lgpd.routes.js";
import contaEncerrar from "../features/conta-encerrar/conta-encerrar.routes.js";
import biometria, { entradaRoutes } from "../features/biometria/biometria.routes.js";
import seguro from "../features/seguro/seguro.routes.js";
import camiseta from "../features/camiseta/camiseta.routes.js";
import comunidade from "../features/comunidade/comunidade.routes.js";
import pessoasDaComunidade, { equipeComunidade } from "../features/comunidade/pessoas.routes.js";
import vida from "../features/vida/vida.routes.js";
import conteudo from "../features/conteudo/conteudo.routes.js";
import conteudos from "../features/conteudo/conteudos.routes.js";
import app, { equipeUso } from "../features/app/app.routes.js";
import base from "../features/base/base.routes.js";
import caixa from "../features/caixa/caixa.routes.js";
import equipePainel from "../features/equipe-painel/equipe-painel.routes.js";
import equipeMissoes from "../features/equipe-missoes/equipe-missoes.routes.js";
import equipeDinheiro from "../features/equipe-dinheiro/equipe-dinheiro.routes.js";
import equipeApoio from "../features/equipe-apoio/equipe-apoio.routes.js";
import equipeDonos from "../features/equipe-donos/equipe-donos.routes.js";
import gateway from "../features/gateway/gateway.routes.js";
import equipePessoas from "../features/equipe-pessoas/equipe-pessoas.routes.js";
import equipeTurmas from "../features/equipe-turmas/equipe-turmas.routes.js";
import regras, { minhasRoutes } from "../features/regras/regras.routes.js";
import { sequelize } from "../config/database.js";
import { catchAsync } from "../utils/catch-async.js";
import { relatoriosDaEmpresa, relatoriosDaEquipe, relatoriosDoAutonomo } from "../features/relatorios/relatorios.routes.js";

const vivo = (req, res) => res.json({ ok: true });
const pronto = catchAsync(async (req, res) => {
  const ok = await sequelize.query("SELECT 1").then(() => true, () => false);
  res.status(ok ? 200 : 503).json({ ok });
});

export default Router()
  .get("/ping", vivo).get("/v1/ping", vivo).get("/health", pronto)
  .use("/v1/acesso", acesso)
  .use("/v1/acesso/biometria", entradaRoutes)
  .use("/v1/arquivos", arquivos)
  .use("/v1/cadastro", cadastro)
  .use("/v1/caixa", caixa)
  .use("/v1/cep", cepRoutes)
  .use("/v1/cnpj", cnpjRoutes)
  .use("/v1/conta", conta)
  .use("/v1/convites", convites)
  .use("/v1/equipe", equipe)
  .use("/v1/missoes", missoes)
  .use("/v1/autonomo/missoes", autonomoMissoes)
  .use("/v1/autonomo", autonomoListas)
  .use("/v1/autonomo/suspensao", suspensao)
  .use("/v1/empresa/missoes", empresaMissoes)
  .use("/v1/empresa/modelos", empresaModelos)
  .use("/v1/empresa", empresaPessoas)
  .use("/v1/autonomo", ganhos)
  .use("/v1/empresa", faturas)
  .use("/v1/empresa", saldo)
  .use("/v1/pagamentos", pagamentos)
  .use("/v1/avisos", avisos)
  .use("/v1/eventos", eventos)
  .use("/v1/autonomo", autonomoPerfil)
  .use("/v1/autonomo", reputacao)
  .use("/v1/avaliacoes", avaliacoes)
  .use("/v1/cursos", cursos)
  .use("/v1", fotos)
  .use("/v1/empresa", empresaEncerrar)
  .use("/v1/equipe/empresas", equipeEncerrar)
  .use("/v1/empresa", empresaConta)
  .use("/v1/suporte", suporte)
  .use("/v1/documentos", documentos)
  .use("/v1/termos", termos)
  .use("/v1/lgpd", lgpd)
  .use("/v1/conta", contaEncerrar)
  .use("/v1/conta/biometria", biometria)
  .use("/v1/seguro", seguro)
  .use("/v1/autonomo/camiseta", camiseta)
  .use("/v1/comunidade", comunidade)
  .use("/v1/comunidade", pessoasDaComunidade)
  .use("/v1", vida)
  .use("/v1/config", conteudo)
  .use("/v1/app", app)
  .use("/v1/autonomo/relatorios", relatoriosDoAutonomo)
  .use("/v1/empresa/relatorios", relatoriosDaEmpresa)
  .use("/v1/equipe/relatorios", relatoriosDaEquipe)
  .use("/v1/equipe", equipeUso)
  .use("/v1", base)
  .use("/v1/equipe", regras)
  .use("/v1/equipe", conteudos)
  .use("/v1/equipe", emails)
  .use("/v1/equipe", avisosPainel)
  .use("/v1/regras", minhasRoutes)
  .use("/v1/equipe", equipeEu)
  .use("/v1/equipe", equipeAvisos)
  .use("/v1/equipe", equipePainel)
  .use("/v1/equipe", equipeMissoes)
  .use("/v1/equipe", equipeDinheiro)
  .use("/v1/equipe", equipePessoas)
  .use("/v1/equipe", equipeDonos)
  .use("/v1/equipe", gateway)
  .use("/v1/equipe", equipeTurmas)
  .use("/v1/equipe", equipeComunidade)
  .use("/v1/equipe", equipeApoio);
