/** Qualquer relatório da página Relatórios. Os textos já chegam prontos, iguais aos da tela. O número grande é a primeira soma. */
import { assinado, data } from "./_escrever.js";

export default function relatorio({ quem, emitido, filtros, somas, blocos, cortado, papel }) {
  const [principal, ...outras] = somas;
  return {
    ...assinado(papel), destaque: [principal.nome, principal.valor],
    campos: [...(quem ? [quem] : []), ...filtros, ["Emitido em", data(emitido)]],
    blocos: blocos.length ? blocos : [{ titulo: "Resultado", vazio: "Nada encontrado com estes filtros." }],
    somas: outras.map((s) => [s.nome, s.valor]), total: [principal.nome, principal.valor], aviso: cortado,
  };
}
