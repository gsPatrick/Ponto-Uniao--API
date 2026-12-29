/**
 * Os textos dos avisos (sino, celular e e-mail), que a equipe troca pela chave `avisos`. Quem recebe, quando e para onde leva é do código.
 *   aviso: [nome, tipo, título, texto, extra]
 *   chaves  os {dados} que cabem no título e no texto. É a lista fechada do que quem lê pode saber: a loja nunca vê motivo de verificação nem outra missão
 *   pede    sem este {dado} o texto não serve
 *   fixo    "seguranca", "dinheiro" ou "lgpd": a equipe troca o texto, e não desliga. As escolhas de quem recebe continuam valendo
 *   Os de MUDAM_O_DIA desligam por canal, e um sempre fica: o sino é o que sobra
 *   canais  por onde este aviso anda. Sem ele, os três
 */
const MISSAO = ["missao"], SEGURANCA = { fixo: "seguranca" }, DINHEIRO = { fixo: "dinheiro" }, LGPD = { fixo: "lgpd" };
export const CANAIS_AVISO = { sino: "Sino", celular: "Celular", email: "E-mail" };
export const PORQUE_FIXO = { seguranca: "segurança", dinheiro: "dinheiro", lgpd: "dados pessoais" };
const FORA_DO_SINO = ["celular", "email"], SO_SINO = ["sino"];
const m = (extra) => ({ chaves: MISSAO, ...extra }), mPago = m(DINHEIRO);
const comMotivo = (extra) => ({ chaves: ["missao", "motivo"], pede: ["motivo"], ...extra }), daPessoa = (extra) => ({ chaves: ["missao", "pessoa"], ...extra });
const daFalta = { chaves: ["missao", "pessoa", "motivo"], pede: ["motivo"] };

const AUTONOMO = {
  abriu: ["Abriu um lugar", "abriu", "Abriu um lugar", "{missao}. O lugar é de quem reservar primeiro.", m()],
  presenca: ["Confirmar a presença", "presenca", "Confirme sua presença", "{missao}. Sem isso, o lugar é liberado.", m()],
  lembrete: ["A missão está chegando", "lembrete", "Sua missão começa em {falta}", "{funcao}, {loja}.", { chaves: ["falta", "funcao", "loja"], canais: FORA_DO_SINO }],
  perto: ["Missão perto", "perto", "Missão perto de você", "{missao}.", m()],
  "missao-cancelada": ["A loja cancelou a missão", "cancelada", "A loja cancelou a missão", "{missao}.", m()],
  "reserva-cancelada": ["A equipe cancelou a reserva", "evento", "Sua reserva foi cancelada", "{missao}. Isso não conta como falta. Se tiver dúvida, fale com o suporte.", m()],
  "reserva-caiu": ["Reserva que caiu com uma falta", "evento", "Sua reserva caiu", "{missao}. Com a falta, as suas reservas são desfeitas. Esta não conta como outra falta.", m()],
  "perdeu-lugar": ["Não confirmou a presença", "evento", "Você perdeu o lugar", "{missao}. Faltou confirmar a presença até {prazo} antes. Não conta como falta.", m({ chaves: ["missao", "prazo"] })],
  "suspensa-falta": ["Suspensão por falta", "suspensao", "Suas reservas estão suspensas", "{missao}. Você faltou à missão. Você volta a reservar em {ate}.", { chaves: ["missao", "ate"], pede: ["ate"] }],
  "suspensa-sem-confirmar": ["Suspensão por não confirmar", "suspensao", "Suas reservas estão suspensas", "{missao}. Faltou confirmar a presença, e o lugar foi liberado. Não conta como falta. Você volta a reservar em {ate}.", { chaves: ["missao", "ate"], pede: ["ate"] }],
  "suspensao-terminou": ["A suspensão terminou", "evento", "Suas reservas foram liberadas", "A suspensão terminou. Você já pode reservar."],
  "sem-check-in": ["Faltou o check-in", "responder", "Faltou o check-in", "{missao}. Informe seus horários para receber.", mPago],
  "sem-check-out": ["Faltou o check-out", "responder", "Faltou o check-out", "{missao}. Informe seus horários para receber.", mPago],
  "horas-confirmadas": ["A loja confirmou as horas", "horas", "A loja confirmou suas horas", "{missao}. O valor entra no próximo Pix.", mPago],
  "horas-sozinhas": ["Horas confirmadas pelo prazo", "horas", "Suas horas foram confirmadas", "{missao}. O valor entra no próximo Pix.", mPago],
  "horas-informadas": ["A loja informou os horários", "horas", "A loja informou seus horários", "{missao}. O valor entra no próximo Pix.", mPago],
  "outro-horario": ["A loja informou outro horário", "responder", "A loja informou outro horário", "{missao}. Veja e responda.", mPago],
  "entrada-liberada": ["A loja liberou a entrada", "evento", "A loja liberou sua entrada", "{missao}. Boa missão!", m()],
  "saida-registrada": ["A loja registrou a saída", "evento", "A loja registrou sua saída", "{missao}.", m()],
  "mais-tempo": ["A loja pediu mais tempo", "maisTempo", "A loja pediu mais tempo", "{missao}. Você decide se fica.", m()],
  "veio-confirmado": ["Entrada negada: a loja confirmou", "evento", "A loja confirmou que você veio", "{missao}. Não conta como falta.", m()],
  "veio-discordou": ["Entrada negada: a loja discordou", "evento", "A loja discordou", "{missao}. O caso foi para revisão.", m()],
  "falta-desfeita-loja": ["A loja desfez a falta", "evento", "A loja desfez a falta", "{missao}. {situacao} {reservas}", { chaves: ["missao", "situacao", "reservas"], pede: ["situacao", "reservas"] }],
  "falta-desfeita-equipe": ["A equipe desfez a falta", "evento", "A equipe desfez a falta", "{missao}. {motivo} {situacao} {reservas}", { chaves: ["missao", "motivo", "situacao", "reservas"], pede: ["motivo", "situacao", "reservas"] }],
  "horas-revisadas": ["A equipe revisou os horários", "horas", "Seus horários foram revisados", "{missao}. {motivo}", comMotivo(DINHEIRO)],
  "negada-sem-falta": ["Entrada negada revisada: sem falta", "evento", "O caso foi revisado. Não conta como falta", "{missao}. {motivo}", comMotivo()],
  "negada-com-falta": ["Entrada negada revisada: com falta", "evento", "A entrada negada foi revisada", "{missao}. {motivo}", comMotivo()],
  "justificativa-aceita": ["Justificativa aceita", "evento", "Sua justificativa foi aceita", "{missao}. {motivo}", comMotivo()],
  "justificativa-negada": ["Justificativa não aceita", "evento", "Sua justificativa não foi aceita", "{missao}. {motivo}", comMotivo()],
  pix: ["Pix enviado", "pix", "Seu Pix foi enviado", "Toque para ver o que entrou nele.", DINHEIRO],
  antecipacao: ["Antecipação paga", "antecipacao", "Sua antecipação foi paga", "O Pix já saiu. Toque para ver as missões dele.", DINHEIRO],
  "pix-voltou": ["O Pix voltou", "pixVoltou", "O Pix voltou", "Confira a sua chave Pix em Ganhos. O valor não se perdeu.", DINHEIRO],
  "chave-pix": ["Chave Pix trocada pela pessoa", "evento", "Sua chave Pix mudou", "O Pix que ainda não saiu também vai para ela. Se não foi você, fale com o suporte agora.", SEGURANCA],
  "chave-pix-equipe": ["Chave Pix trocada pela equipe", "evento", "Sua chave Pix mudou", "A equipe trocou a pedido seu, pelo suporte. O Pix que ainda não saiu também vai para a chave nova. Se não foi você, fale com o suporte agora.", SEGURANCA],
  "valor-em-analise": ["Valor em análise", "evento", "Valor em análise", "{funcao}, {loja}, {dia}. Veja o motivo em Ganhos.", { chaves: ["funcao", "loja", "dia"], ...DINHEIRO }],
  "valor-com-desconto": ["Análise do valor: com desconto", "evento", "Análise terminada", "{funcao}, {loja}, {dia}. Houve desconto. Veja o motivo em Ganhos.", { chaves: ["funcao", "loja", "dia"], ...DINHEIRO }],
  "valor-liberado": ["Análise do valor: liberado", "evento", "Valor liberado", "{funcao}, {loja}, {dia}. Ele volta para o próximo Pix.", { chaves: ["funcao", "loja", "dia"], ...DINHEIRO }],
  "carteira-aceita": ["Carteira de trabalho aceita: uma função", "evento", "Função liberada", "{funcoes}. A sua carteira de trabalho foi aceita.", { chaves: ["funcoes"], pede: ["funcoes"] }],
  "carteira-aceita-varias": ["Carteira de trabalho aceita: várias funções", "evento", "Funções liberadas", "{funcoes}. A sua carteira de trabalho foi aceita.", { chaves: ["funcoes"], pede: ["funcoes"] }],
  "carteira-voltou": ["Carteira nova recusada, a antiga vale", "evento", "O arquivo novo não foi aceito", "A carteira de trabalho que já estava aceita voltou a valer. Veja o motivo em Cursos."],
  "carteira-recusada": ["Carteira de trabalho recusada", "evento", "Sua carteira de trabalho não foi aceita", "Veja o motivo em Cursos e envie de novo, se quiser."],
  "carteira-suporte": ["Carteira de trabalho: falar com o suporte", "evento", "Sua carteira de trabalho não foi aceita", "Fale com o suporte para saber o que fazer."],
  "turma-horario": ["A turma mudou de horário", "evento", "Sua turma mudou de horário", "{turma}: {quando}, em {lugar}. Se não puder ir, cancele a inscrição.", { chaves: ["turma", "quando", "lugar"], pede: ["turma", "quando", "lugar"] }],
  "turma-lugar": ["A turma mudou de lugar", "evento", "Sua turma mudou de lugar", "{turma}: {quando}, em {lugar}. Se não puder ir, cancele a inscrição.", { chaves: ["turma", "quando", "lugar"], pede: ["turma", "quando", "lugar"] }],
  "turma-cancelada": ["A turma foi cancelada", "evento", "Sua turma foi cancelada", "{turma}, {quando}. {motivo}", { chaves: ["turma", "quando", "motivo"], pede: ["turma", "motivo"] }],
  "turma-desmarcada": ["Presença corrigida", "evento", "Corrigimos a sua presença", "{turma}: a conclusão foi desmarcada. Se for engano, fale com o suporte.", { chaves: ["turma"] }],
  "curso-concluido": ["Curso presencial concluído", "evento", "Curso concluído", "{turma}. O curso {curso} já está no seu perfil.", { chaves: ["turma", "curso"] }],
  "turma-falta-app": ["Turma concluída, falta a parte do aplicativo", "evento", "Falta a parte do aplicativo", "{turma}. A sua presença está confirmada. Agora conclua o curso {curso} no aplicativo.", { chaves: ["turma", "curso"] }],
  "curso-liberado": ["Treinamento confirmado pela equipe", "evento", "Treinamento confirmado", "{curso}. Já está no seu perfil.", { chaves: ["curso"] }],
  "turma-concluida": ["Turma sem curso concluída", "evento", "Curso concluído", "{turma}. Sua presença foi confirmada.", { chaves: ["turma"] }],
  "turma-conta-desativada": ["Saiu da turma: conta desativada", "evento", "Você saiu da turma {turma}", "{quando}. A sua conta foi desativada, e o lugar ficou livre para outra pessoa. Se ela voltar, você pode se inscrever de novo, se houver lugar.", { chaves: ["turma", "quando"] }],
  "turma-exclusao": ["Saiu da turma: pediu para excluir a conta", "evento", "Você saiu da turma {turma}", "{quando}. Você pediu para excluir a conta, e o lugar ficou livre para outra pessoa.", { chaves: ["turma", "quando"] }],
  "dica-publicada": ["Dica publicada", "evento", "Sua dica está no mural", "Outras pessoas já podem ver. O seu nome não aparece."],
  "comunidade-publicada": ["Comunidade: publicação aprovada", "evento", "Sua publicação está na Comunidade", "Quem trabalha pelo Ponto União já pode ver."],
  "comunidade-retirada": ["Comunidade: publicação ou comentário retirado", "evento", "Uma mensagem sua saiu da Comunidade", "Veja o motivo na Comunidade. Se não concordar, peça para a equipe olhar de novo."],
  "comunidade-voltou": ["Comunidade: publicação ou comentário voltou", "evento", "Sua mensagem voltou para a Comunidade", "A equipe olhou de novo. Quem trabalha pelo Ponto União já pode ver."],
  "comunidade-contestacao": ["Comunidade: a equipe manteve a decisão", "evento", "A equipe olhou de novo", "A decisão foi mantida. Veja a resposta na Comunidade."],
  "comunidade-parada": ["Comunidade: perfil só para ler", "evento", "Por enquanto, você só pode ler a Comunidade", "Veja o motivo na Comunidade. O resto do aplicativo continua igual."],
  "comunidade-liberada": ["Comunidade: perfil liberado", "evento", "Você já pode publicar na Comunidade", "Seu perfil voltou a aparecer."],
  "comunidade-comentou": ["Comunidade: comentário na sua publicação", "evento", "Comentaram na sua publicação", "Abra a Comunidade para ler."],
  "comunidade-pontos": ["Comunidade: pontos novos, em uma linha só", "pontos", "{onde} recebeu {pontos}", "São pontos da Comunidade. Eles não mudam a sua Pontuação.", { chaves: ["onde", "pontos"], canais: SO_SINO }],
  "dica-recusada": ["Dica recusada", "evento", "Sua dica não entrou no mural", "Ela continua guardada nas suas sugestões."],
  "camiseta-pedir": ["Reservou sem pedir a camiseta", "camiseta", "Peça a sua camiseta", "{missao}. A camiseta é obrigatória para fazer o check-in. Escolha o tamanho e como quer receber.", m()],
  "camiseta-lembrete": ["Perto da missão e ainda sem a camiseta", "camiseta", "Você ainda não recebeu a camiseta", "{missao}. Sem ela, o check-in não abre. Veja o seu pedido ou fale com o suporte.", m()],
  "camiseta-pix-confirmado": ["Pix da camiseta confirmado", "camiseta", "Recebemos o Pix da camiseta", "Agora vamos separar a sua. Acompanhe em Camiseta."],
  "camiseta-pix-recusado": ["Pix da camiseta não confirmado", "camiseta", "Não confirmamos o Pix da camiseta", "Veja o motivo em Camiseta. Se você já pagou, envie o comprovante de novo."],
  "camiseta-separada": ["Camiseta separada", "camiseta", "Sua camiseta foi separada", "Acompanhe em Camiseta."],
  "camiseta-a-caminho": ["Camiseta a caminho", "camiseta", "Sua camiseta está a caminho", "Ela vai para o seu endereço."],
  "camiseta-pronta": ["Camiseta pronta para retirar", "camiseta", "Sua camiseta está pronta", "Veja em Camiseta como retirar."],
  "camiseta-entregue": ["Camiseta entregue", "camiseta", "Camiseta entregue", "O seu check-in está liberado. Leve a camiseta quando for trabalhar."],
  "camiseta-recusada": ["Camiseta recusada", "camiseta", "Não deu para enviar sua camiseta", "Veja o motivo em Camiseta."],
  "camiseta-foto-aprovada": ["Foto da camiseta aprovada", "camiseta", "Sua camiseta foi aprovada", "Você já pode reservar missões. Use a camiseta quando for trabalhar."],
  "camiseta-foto-recusada": ["Foto da camiseta não aceita", "camiseta", "A foto da camiseta não foi aceita", "Veja o motivo em Camiseta e envie outra foto."],
  "documento-falta": ["Falta enviar um documento", "evento", "Falta enviar um documento", "Envie até {ate}, em Documentos e dados.", { chaves: ["ate"], pede: ["ate"] }],
  "documento-venceu": ["O prazo do documento terminou", "evento", "O prazo do documento terminou", "Envie assim que puder, em Documentos e dados."],
  "nota-retirada": ["Avaliação retirada", "evento", "A avaliação foi retirada", "{missao}. Veja a resposta no seu Perfil.", m()],
  "nota-mantida": ["Avaliação mantida", "evento", "A avaliação foi mantida", "{missao}. Veja a resposta no seu Perfil.", m()],
  "conta-exclusao-segue": ["A exclusão vai continuar", "evento", "Sua conta vai ser excluída", "A análise terminou, e o seu pedido de exclusão vai ser concluído.", LGPD],
  "conta-em-verificacao": ["Conta em verificação", "evento", "Sua conta está em verificação", "Por enquanto não dá para reservar. Se precisar, fale com o suporte.", SEGURANCA],
  "conta-verificada": ["Verificação concluída", "evento", "Verificação concluída", "Sua conta voltou a reservar missões.", SEGURANCA],
  "sino-analise": ["Horários em análise", "analise", "Horários em análise", null, { ...DINHEIRO, canais: SO_SINO }],
  "sino-conferindo": ["A loja está conferindo as horas", "horas", "A loja está conferindo suas horas", null, { ...DINHEIRO, canais: SO_SINO }],
  "sino-proximo-pix": ["Próximo Pix", "proximo", "Próximo Pix em {data}", "{valor} com as horas já confirmadas.", { chaves: ["data", "valor"], ...DINHEIRO, canais: SO_SINO }],
  "sino-pix": ["Último Pix", "pix", "Pix enviado", "{valor} em {data}.", { chaves: ["data", "valor"], ...DINHEIRO, canais: SO_SINO }],
};
const EMPRESA = {
  vagas: ["Ainda falta gente", "vagas", "Ainda falta gente", "{missao}. Unidade {unidade}.", m({ chaves: ["missao", "unidade"], canais: FORA_DO_SINO })],
  atraso: ["Vai se atrasar", "evento", "{pessoa} vai se atrasar", "{missao}. Chega cerca de {minutos} minutos depois.", daPessoa({ chaves: ["missao", "pessoa", "minutos"] })],
  "nao-entrou": ["Não conseguiu entrar", "evento", "{pessoa} não conseguiu entrar", "{missao}. Conte o que aconteceu.", daPessoa()],
  "aceitou-ficar": ["Aceitou ficar mais", "evento", "{pessoa} aceitou ficar", "{missao}.", daPessoa()],
  "nao-pode-ficar": ["Não pode ficar mais", "evento", "{pessoa} não pode ficar", "{missao}.", daPessoa()],
  cancelou: ["A pessoa cancelou", "desistiu", "{pessoa} cancelou", "{missao}. O lugar voltou para a lista de missões.", daPessoa()],
  "nao-confirmou": ["A pessoa não confirmou", "desistiu", "{pessoa} não confirmou", "{missao}. O lugar voltou para a lista de missões.", daPessoa()],
  // Sem nome e sem motivo: a loja não fica sabendo que a conta da pessoa está em verificação.
  "lugar-livre": ["Um lugar ficou livre", "desistiu", "Um lugar ficou livre", "{missao}. Ele já voltou para a lista de missões.", m()],
  "reserva-caiu-loja": ["Reserva que caiu", "desistiu", "A reserva de {pessoa} caiu", "{missao}. O lugar voltou para a lista de missões.", daPessoa()],
  chegou: ["A pessoa chegou", "chegou", "{pessoa} chegou", "{missao}.", daPessoa()],
  "check-in-atrasado": ["Check-in sem internet depois da falta", "evento", "{pessoa} fez check-in sem internet", "{missao}. O registro chegou depois da falta. Confira.", daPessoa()],
  "horas-para-confirmar": ["Horas para confirmar", "horas", "Horas para confirmar", "{missao}.", mPago],
  "horarios-informados": ["Horários informados pela pessoa", "horas", "Confira os horários informados", "{missao}.", mPago],
  "faltou-check-in": ["Gente sem check-in", "horas", "{pessoas} sem check-in", "{missao}. Confira os horários.", { chaves: ["missao", "pessoas"], ...DINHEIRO }],
  "faltou-check-out": ["Gente sem check-out", "horas", "{pessoas} sem check-out", "{missao}. Confira os horários.", { chaves: ["missao", "pessoas"], ...DINHEIRO }],
  "faltaram-os-dois": ["Gente sem check-in e sem check-out", "horas", "{pessoas} sem check-in e {saidas} sem check-out", "{missao}. Confira os horários.", { chaves: ["missao", "pessoas", "saidas"], ...DINHEIRO }],
  "falta-desfeita": ["A equipe desfez a falta", "evento", "A falta de {pessoa} foi desfeita", "{missao}. {motivo}", daFalta],
  "falta-registrada": ["Falta registrada", "evento", "A falta de {pessoa} foi registrada", "{missao}. {motivo}", daFalta],
  "falta-mantida": ["Falta mantida", "evento", "A falta de {pessoa} foi mantida", "{missao}. {motivo}", daFalta],
  "falta-justificada": ["Falta justificada", "evento", "A falta de {pessoa} foi justificada", "{missao}. {motivo}", daFalta],
  "horarios-revisados": ["Horários revisados", "evento", "Os horários de {pessoa} foram revisados", "{missao}. {motivo}", { ...daFalta, ...DINHEIRO }],
  "negada-revisada": ["Entrada negada revisada", "evento", "A entrada negada foi revisada", "{missao}. {motivo}", comMotivo()],
  "fatura-fechou": ["Fatura do mês fechada", "fatura", "Sua fatura fechou", "{mes}. Toque para ver e pagar.", { chaves: ["mes"], pede: ["mes"], ...DINHEIRO }],
  "fatura-perto": ["Fatura perto de vencer", "fatura", "Fatura perto de vencer", "{mes}. Toque para ver e pagar.", { chaves: ["mes"], pede: ["mes"], ...DINHEIRO }],
  "fatura-hoje": ["Fatura vence hoje", "fatura", "Fatura vence hoje", "{mes}. Toque para ver e pagar.", { chaves: ["mes"], pede: ["mes"], ...DINHEIRO }],
  "fatura-venceu": ["Fatura vencida", "fatura", "Fatura vencida", "{mes}. Pague para não parar de publicar.", { chaves: ["mes"], pede: ["mes"], ...DINHEIRO }],
  "fatura-paga": ["Pagamento da fatura recebido", "evento", "Pagamento recebido", "Fatura de {mes}.", { chaves: ["mes"], pede: ["mes"], ...DINHEIRO }],
  "fatura-nao-confirmada": ["Pagamento da fatura não confirmado", "fatura", "O pagamento da fatura não foi confirmado", "Fatura de {mes}. {motivo}", { chaves: ["mes", "motivo"], pede: ["mes", "motivo"], ...DINHEIRO }],
  "bloqueio-divida": ["Bloqueio por fatura vencida", "fatura", "Publicar está bloqueado", "Há fatura vencida. Pague para voltar a publicar.", DINHEIRO],
  "bloqueio-equipe": ["Bloqueio feito pela equipe", "evento", "Publicar está bloqueado", "{explicacao}", { chaves: ["explicacao"], pede: ["explicacao"], ...DINHEIRO }],
  "conta-liberada": ["Bloqueio retirado", "evento", "Conta liberada", "{explicacao}", { chaves: ["explicacao"], pede: ["explicacao"], ...DINHEIRO }],
  "recarga-confirmada": ["Recarga confirmada", "recarga", "Saldo adicionado", "A recarga foi confirmada e já pode ser usada.", DINHEIRO],
  "recarga-recusada": ["Recarga não confirmada", "recarga", "A recarga não foi confirmada", "Não achamos o pagamento. Confira e fale com o suporte.", DINHEIRO],
  "recarga-recusada-motivo": ["Recarga não confirmada, com motivo", "recarga", "A recarga não foi confirmada", "{motivo}", { chaves: ["motivo"], pede: ["motivo"], ...DINHEIRO }],
  "saldo-adicionado": ["A equipe adicionou saldo", "recarga", "Saldo adicionado", "O Ponto União adicionou saldo. Toque para ver.", DINHEIRO],
  "saldo-corrigido": ["A equipe corrigiu o saldo", "recarga", "Saldo corrigido", "O Ponto União corrigiu o seu saldo. Toque para ver o motivo.", DINHEIRO],
  "saldo-baixo": ["Saldo baixo", "saldoBaixo", "Saldo baixo", "Unidade {unidade}. Recarregue para continuar publicando.", { chaves: ["unidade"], ...DINHEIRO }],
  "limite-perto": ["Perto do limite do mês", "limite", "Perto do limite do mês", "Toque para ver os gastos, com as reservas.", DINHEIRO],
  "limite-passou": ["Limite do mês passou", "limite", "Limite do mês passou", "Toque para ver os gastos, com as reservas.", DINHEIRO],
  "convite-venceu": ["Convite de gestor venceu", "evento", "O convite de {pessoa} venceu", "Para mandar outro, abra Conta, Gestores.", { chaves: ["pessoa"] }],
  procuracao: ["Falta a procuração", "evento", "Precisamos da procuração", "{explicacao}", { chaves: ["explicacao"], pede: ["explicacao"], ...SEGURANCA }],
  "empresa-encerrando": ["A empresa vai ser encerrada", "evento", "A empresa vai ser encerrada", "Veja o que ainda falta em Conta.", LGPD],
  "conta-voltou-bloqueada": ["A empresa voltou, ainda bloqueada", "evento", "Sua conta voltou, mas não pode publicar", "{explicacao}", { chaves: ["explicacao"], pede: ["explicacao"], ...SEGURANCA }],
  "empresa-em-verificacao": ["Empresa em verificação", "evento", "A conta da empresa está em verificação", "Por enquanto não dá para publicar. Se precisar, fale com o suporte.", SEGURANCA],
  "empresa-verificada": ["Verificação da empresa concluída, já publica", "evento", "Verificação concluída", "A empresa já pode publicar.", SEGURANCA],
  "empresa-conferida": ["Verificação da empresa concluída, ainda sem publicar", "evento", "Verificação concluída", "A conta da empresa foi conferida.", SEGURANCA],
  "nota-retirada-loja": ["Avaliação retirada", "evento", "A avaliação foi retirada", "{missao}. Veja a resposta em Conta.", m()],
  "nota-mantida-loja": ["Avaliação mantida", "evento", "A avaliação foi mantida", "{missao}. Veja a resposta em Conta.", m()],
  "sino-falta-uma": ["Falta uma pessoa", "vagas", "Falta 1 pessoa", null, { canais: SO_SINO }],
  "sino-faltam": ["Faltam pessoas", "vagas", "Faltam {pessoas}", null, { chaves: ["pessoas"], canais: SO_SINO }],
  "sino-chegaram": ["Várias pessoas chegaram", "chegou", "{pessoas} chegaram", null, { chaves: ["pessoas"], canais: SO_SINO }],
  "sino-confirmar-horas": ["Horas para confirmar, com a conta de pessoas", "horas", "Confirme as horas de {pessoas}", null, { chaves: ["pessoas"], ...DINHEIRO, canais: SO_SINO }],
  "sino-limite-perto": ["Perto do limite, com os valores", "limite", "Perto do limite do mês", "{valor} de {limite}, com as reservas.", { chaves: ["valor", "limite"], ...DINHEIRO, canais: SO_SINO }],
  "sino-limite-passou": ["Limite passou, com os valores", "limite", "Limite do mês passou", "{valor} de {limite}, com as reservas.", { chaves: ["valor", "limite"], ...DINHEIRO, canais: SO_SINO }],
  "sino-fatura": ["Fatura em aberto", "fatura", "Fatura em aberto", "{mes}, {valor}.", { chaves: ["mes", "valor"], ...DINHEIRO, canais: SO_SINO }],
};
const TODOS = {
  "conta-desativada": ["Conta desativada", "evento", "Sua conta foi desativada", "Entre no Ponto União para ver o motivo e pedir revisão.", SEGURANCA],
  "conta-voltou": ["Conta reativada", "evento", "Sua conta voltou", "Você já pode usar o Ponto União de novo.", SEGURANCA],
  "suporte-respondeu": ["O suporte respondeu", "evento", "O suporte respondeu", "Abra a conversa para ler."],
  "revisao-respondeu": ["Resposta na conversa da revisão", "evento", "Sua revisão foi respondida", "Abra a conversa para ler.", SEGURANCA],
  "revisao-negada": ["Revisão respondida", "evento", "Sua revisão foi respondida", "Abra a conversa em Ajuda.", SEGURANCA],
  "seguro-respondeu": ["Pedido de seguro respondido", "evento", "Seu pedido de seguro foi respondido", "Abra a conversa para ler."],
  "pedido-atendimento": ["Pedido em atendimento", "evento", "Seu pedido está em atendimento", "Acompanhe em Ajuda."],
  "pedido-encerrado": ["Pedido encerrado", "evento", "Seu pedido foi encerrado", "Acompanhe em Ajuda."],
  "lgpd-respondeu": ["Pedido sobre os dados: respondido", "evento", "Seu pedido sobre os dados foi respondido", "Abra a conversa para ler.", LGPD],
  "lgpd-atendimento": ["Pedido sobre os dados: em atendimento", "evento", "Seu pedido está em atendimento", "Acompanhe em Ajuda.", LGPD],
  "lgpd-encerrado": ["Pedido sobre os dados: encerrado", "evento", "Seu pedido foi encerrado", "Acompanhe em Ajuda.", LGPD],
  "documento-pedido": ["Pedido de documento, sem prazo", "evento", "Precisamos de um documento", "Veja como enviar em Documentos."],
  "documento-pedido-prazo": ["Pedido de documento, com prazo", "evento", "Precisamos de um documento", "Envie até {data}.", { chaves: ["data"], pede: ["data"] }],
  "documento-aprovado": ["Documento aprovado", "evento", "Documento aprovado", "Você não precisa fazer mais nada."],
  "documento-voltou": ["Troca não aceita: o de antes voltou a valer", "evento", "O arquivo novo não foi aceito", "O documento que já estava aprovado voltou a valer."],
  "documento-outro": ["Documento não serviu, sem prazo", "evento", "Precisamos de outro envio", "Veja como enviar em Documentos."],
  "documento-outro-prazo": ["Documento não serviu, com prazo", "evento", "Precisamos de outro envio", "Envie até {data}.", { chaves: ["data"], pede: ["data"] }],
  "documento-suporte": ["Documento em verificação", "evento", "Documento não aceito", "Fale com o suporte para saber o que fazer."],
  "contestacao-aceita": ["Contestação aceita", "evento", "Sua contestação foi respondida", "Você tinha razão. Veja a resposta.", DINHEIRO],
  "contestacao-negada": ["Contestação não aceita", "evento", "Sua contestação foi respondida", "Veja a resposta da equipe.", DINHEIRO],
};
/** Pedaços que entram em outros avisos, e o aviso que junta vários no celular. */
const PEDACOS = {
  varios: ["Vários avisos de uma vez, no celular", "Você tem {quantos} avisos novos.", { chaves: ["quantos"], botao: "Ver avisos" }],
  "pode-reservar": ["Falta desfeita: já pode reservar", "Você já pode reservar de novo."],
  "outra-suspensao": ["Falta desfeita: há outra suspensão", "Outra suspensão vale até {ate}.", { chaves: ["ate"], pede: ["ate"] }],
  "reserva-desfeita": ["Falta desfeita: a reserva que caiu", "Esta reserva caiu com a falta: {reservas}.", { chaves: ["reservas"], pede: ["reservas"] }],
  "reservas-desfeitas": ["Falta desfeita: as reservas que caíram", "Estas reservas caíram com a falta: {reservas}.", { chaves: ["reservas"], pede: ["reservas"] }],
  "reservar-de-novo": ["Falta desfeita: tentar de novo", "Se ainda houver lugar, você pode reservar de novo."],
};

/** O botão de cada tipo, no celular e no e-mail. */
export const BOTOES = {
  autonomo: { abriu: "Ver missão", presenca: "Confirmar", lembrete: "Ver missão", cancelada: "Ver missões", maisTempo: "Responder", responder: "Responder", horas: "Ver ganhos", pix: "Ver ganhos", perto: "Ver missão", pontos: "Ver a Comunidade", antecipacao: "Ver ganhos", pixVoltou: "Conferir a chave", suspensao: "Ver a suspensão", camiseta: "Ver camiseta", evento: "Ver" },
  empresa: { vagas: "Ver missão", desistiu: "Ver missão", chegou: "Ver equipe", horas: "Conferir", fatura: "Ver fatura", limite: "Ver gastos", recarga: "Ver saldo", saldoBaixo: "Recarregar", evento: "Ver" },
};
/** Sem estes, a pessoa iria à loja à toa, perderia o lugar sem saber ou ficaria sem saber que não pode reservar. */
const MUDAM_O_DIA = [
  "camiseta-pedir", "camiseta-lembrete",
  "presenca", "missao-cancelada", "reserva-cancelada", "reserva-caiu", "perdeu-lugar", "suspensa-falta", "suspensa-sem-confirmar", "suspensao-terminou", "mais-tempo", "veio-confirmado", "veio-discordou",
  "falta-desfeita-loja", "falta-desfeita-equipe", "negada-sem-falta", "negada-com-falta", "justificativa-aceita", "justificativa-negada", "turma-horario", "turma-lugar", "turma-cancelada", "turma-desmarcada", "turma-conta-desativada", "turma-exclusao",
  "atraso", "nao-entrou", "cancelou", "nao-confirmou", "lugar-livre", "reserva-caiu-loja",
  "documento-pedido", "documento-pedido-prazo", "documento-aprovado", "documento-voltou", "documento-outro", "documento-outro-prazo", "documento-suporte",
];
const montar = (area, lista) => Object.entries(lista).map(([id, [nome, tipo, titulo, texto, { chaves = [], pede = [], fixo = "", canais = Object.keys(CANAIS_AVISO) } = {}]]) => {
  const soSino = canais === SO_SINO;
  return [id, { area, nome, tipo, chaves, pede, fixo, umFica: MUDAM_O_DIA.includes(id), canais, textos: { titulo, ...(texto !== null && { texto }), ...(!soSino && { botao: BOTOES[area === "empresa" ? "empresa" : "autonomo"][tipo] }) } }];
});
/** { id: { area, nome, tipo, chaves, pede, fixo, umFica, canais, textos } }. `area`: autonomo, empresa, todos ou pedaco. */
export const AVISOS = Object.fromEntries([
  ...montar("autonomo", AUTONOMO), ...montar("empresa", EMPRESA), ...montar("todos", TODOS),
  ...Object.entries(PEDACOS).map(([id, [nome, texto, { chaves = [], pede = [], botao } = {}]]) => [id, { area: "pedaco", nome, tipo: "", chaves, pede, fixo: "", canais: [], textos: { texto, ...(botao && { botao }) } }]),
]);
/** Segurança, dinheiro e dados pessoais: quem recebe também não consegue tirar do sino. */
export const FIXOS_NO_SINO = Object.keys(AVISOS).filter((id) => AVISOS[id].fixo && AVISOS[id].canais.includes("sino"));
/** Os canais que a equipe liga e desliga. Aviso obrigatório não tem nenhum. */
export const desligaveis = (a) => (a.fixo ? [] : a.canais);
/** O valor inicial da chave `avisos`: { abriu: { titulo, texto, botao, sino, celular, email } }. */
export const TEXTOS_AVISO = Object.fromEntries(Object.entries(AVISOS).map(([id, a]) => [id, { ...a.textos, ...Object.fromEntries(desligaveis(a).map((c) => [c, true])) }]));
/** Dados inventados, para a prévia do painel e para o botão de teste do aparelho. */
export const EXEMPLO_DE = {
  missao: "Operador de caixa, Amanhã, 14h às 18h", funcao: "Operador de caixa", loja: "Mercado Bom Dia", unidade: "Centro", pessoa: "Caio", pessoas: "2 pessoas", saidas: 1, falta: "3 horas", prazo: "2 horas", minutos: 20,
  ate: "28/12, às 14h", dia: "Ontem", data: "02/01", quando: "28/12, 9h às 12h", valor: "R$ 320,00", limite: "R$ 5.000,00", mes: "Dezembro de 2026", quantos: 4, turma: "Turma de Caixa", lugar: "Rua das Flores, 100", curso: "Operador de caixa", funcoes: "Operador de caixa, Repositor",
  motivo: "Conferimos os registros da loja.", explicacao: "Fale com o suporte para saber o que falta.", situacao: "Você já pode reservar de novo.", onde: "Sua publicação", pontos: "5 pontos", reservas: "Repositor, 28/12, 8h às 12h",
};
export const TAMANHO_AVISO = { titulo: 80, texto: 240, botao: 24 };

const PARTE = { titulo: "título", texto: "texto", botao: "botão" }, AREA = { autonomo: "Autônomo", empresa: "Empresa", todos: "Os dois", pedaco: "Pedaço" };
/** Uma linha por texto e por canal, no jeito de config/conteudo/campos.js. */
export const CAMPOS_AVISO = Object.entries(AVISOS).flatMap(([id, a]) => {
  const nome = (parte) => `${AREA[a.area]}, ${a.nome}: ${parte}`, onde = ["aviso.modelos"], naTela = a.canais !== SO_SINO;
  return [
    ...Object.keys(a.textos).map((campo) => ({
      campo: `${id}.${campo}`, nome: nome(PARTE[campo]), tipo: TAMANHO_AVISO[campo] > 120 ? "texto" : "linha", max: TAMANHO_AVISO[campo], obrigatorio: true, onde, neutro: true, celular: naTela,
      chaves: campo === "botao" ? [] : a.chaves, pede: campo === "texto" ? a.pede : [],
    })),
    ...desligaveis(a).map((canal) => ({ campo: `${id}.${canal}`, nome: nome(CANAIS_AVISO[canal].toLowerCase()), tipo: "simNao", max: null, ajuda: `Desligado, ninguém recebe por aqui. Ligado, vale a escolha de cada pessoa.${a.umFica ? " Deixe pelo menos um canal ligado: este aviso muda o dia de quem recebe." : ""}`, onde })),
  ];
});
