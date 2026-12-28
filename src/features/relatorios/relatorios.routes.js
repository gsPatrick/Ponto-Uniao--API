/** /v1/{autonomo,empresa,equipe}/relatorios. Ler vale também para a conta desativada: ela ainda pode levar os próprios dados. */
import { Router } from "express";
import { z } from "zod";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { autonomo, gestor } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { id, texto } from "../../utils/campos.js";
import { catchAsync } from "../../utils/catch-async.js";
import { partes } from "../../utils/paginar.js";
import { enviarPdf, montarPdf } from "../../utils/papel-pdf.js";
import { enviarPlanilha } from "../../utils/planilha.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { csv, papel, PERIODOS, ver } from "./relatorios.service.js";

const dia = z.iso.date("Data inválida.");
const filtros = { periodo: z.enum(PERIODOS).default("mes"), de: dia.optional(), ate: dia.optional(), unidade: id.optional(), funcao: texto(40).default(""), situacao: texto(40).default(""), busca: texto(80).default("") };
const qual = { params: z.object({ id: z.string().regex(/^[a-z]{2,20}$/, "Este relatório não existe.") }) };
const tela = { ...qual, query: z.object({ ...filtros, ...partes(20) }) }, arquivo = { ...qual, query: z.object(filtros) };

const rotas = (guardas, quemE) => {
  const pedido = (req) => [quemE(req), req.valido.params.id, req.valido.query], nome = (req, tipo) => `ponto-uniao-${req.valido.params.id}-${diaEm(agora())}.${tipo}`;
  return Router()
    .get("/:id.pdf", guardas, validar(arquivo), catchAsync(async (req, res) => enviarPdf(res, nome(req, "pdf"), await montarPdf("relatorio", await papel(...pedido(req))))))
    .get("/:id.csv", guardas, validar(arquivo), catchAsync(async (req, res) => enviarPlanilha(res.set("Cache-Control", "private, no-store"), nome(req, "csv"), await csv(...pedido(req)))))
    .get("/:id", guardas, validar(tela), catchAsync(async (req, res) => res.json(await ver(...pedido(req)))));
};
export const relatoriosDoAutonomo = rotas([autenticar("autonomo"), autonomo], (req) => ({ area: "autonomo", contaId: req.conta.id, nome: req.autonomo.nome }));
export const relatoriosDaEmpresa = rotas([autenticar("gestor"), contaAtiva, gestor], (req) => ({ area: "empresa", contaId: req.conta.id, gestor: req.gestor }));
export const relatoriosDaEquipe = rotas([autenticar("equipe"), contaAtiva], (req) => ({ area: "equipe", contaId: req.conta.id, ip: req.ip }));
