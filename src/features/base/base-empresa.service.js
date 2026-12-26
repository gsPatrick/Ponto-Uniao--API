/** Tudo o que a área da empresa precisa para abrir. O papel e a unidade de quem entrou valem em cada parte. */
import { pode } from "../../middlewares/perfil.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { empresaEmVerificacao } from "../alertas/alertas.service.js";
import { notasContestadasDaLoja } from "../avaliacoes/avaliacoes-listar.service.js";
import { avisosDe } from "../avisos/avisos-eventos.service.js";
import { verPreferencias } from "../conta/preferencias.service.js";
import { acessosDe } from "../conta/seguranca.service.js";
import { faltaProcuracao } from "../documentos/procuracao.service.js";
import { empresaBase } from "../empresa-conta/empresa-base.service.js";
import { comFotos } from "../empresa-missoes/fotos-equipe.service.js";
import { missoesDaBase } from "../empresa-missoes/lista-empresa.service.js";
import { numerosDaEmpresa, numerosPorUnidade } from "../empresa-missoes/numeros-empresa.service.js";
import { listarModelos } from "../empresa-modelos/modelos.service.js";
import { dinheiroBase } from "../faturas/faturas-base.service.js";
import { contestacoes } from "../faturas/faturas-contestar.service.js";
import { visiveis } from "../faturas/faturas-lista.service.js";
import { apoioBase } from "../suporte/apoio-base.service.js";

export async function baseEmpresa({ conta, gestor, sessao }) {
  const ativa = gestor.empresa.situacao !== "desativada" && conta.situacao === "ativa";
  const [missions, dados, dinheiro, numeros, avisos, modelos, contestadas, notasContestadas, apoio, porUnidade, acessos, verificacao, semProcuracao] = await Promise.all([
    ativa ? missoesDaBase(gestor).then(comFotos) : [],
    empresaBase(gestor), dinheiroBase(gestor), numerosDaEmpresa(visiveis(gestor)), avisosDe(conta, gestor), listarModelos(gestor),
    pode(gestor, "dinheiro") ? contestacoes(gestor).then((r) => r.itens) : [], notasContestadasDaLoja(gestor), apoioBase(conta, { gestor }), numerosPorUnidade(visiveis(gestor)), acessosDe(conta, sessao), empresaEmVerificacao(gestor.empresaId), faltaProcuracao(gestor),
  ]);
  const { favorites, blocked, ...empresa } = dados;
  const { gastoMes, gastoPorMes, ...caixa } = dinheiro;
  return {
    // De quem é o retrato: o aparelho não manda por uma conta o que outra deixou esperando internet.
    conta: conta.id, day: diaEm(agora()), company: { name: empresa.nome, units: empresa.unidades, managers: empresa.gestores, favorites, blocked, ...caixa },
    missions, events: avisos.events,
    // Quem não cuida do dinheiro recebe `null` no gasto, e não o valor escondido só pela tela.
    numeros: { ...numeros, gastoMes, gastoPorMes, porUnidade: pode(gestor, "dinheiro") ? porUnidade : Object.fromEntries(Object.entries(porUnidade).map(([id, n]) => [id, { ...n, gastoMes: null }])) },
    settings: { ...verPreferencias(conta, sessao), ...empresa, ...apoio, ...acessos, verificacao, semProcuracao, modelos: modelos.itens, ultima: modelos.ultima, contestadas, notasContestadas, lidos: avisos.lidos },
  };
}
