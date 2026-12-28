/** Os PDFs do sistema. Um arquivo por documento; o desenho é um só, em _base.js. Para ver todos: npm run pdfs. */
import { papelPdf } from "./_base.js";
import aceite from "./aceite.js";
import comprovante from "./comprovante.js";
import extrato from "./extrato.js";
import fatura from "./fatura.js";
import gastos from "./gastos.js";
import informe from "./informe.js";
import pix from "./pix.js";
import relatorio from "./relatorio.js";

export const MODELOS_PDF = { fatura, comprovante, gastos, extrato, informe, pix, aceite, relatorio };
export const montarPdf = (modelo, dados) => papelPdf(MODELOS_PDF[modelo](dados));
