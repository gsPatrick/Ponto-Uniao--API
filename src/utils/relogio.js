/** A hora da API. Os testes adiantam o relógio sem esperar. */
let adianto = 0;
export const agora = () => new Date(Date.now() + adianto);
export const daqui = ({ dias = 0, minutos = 0, segundos = 0 }) => new Date(agora().getTime() + ((dias * 1440 + minutos) * 60 + segundos) * 1000);
export const adiantar = (ms) => { adianto += ms; };
export const acertar = () => { adianto = 0; };
