const achar = (lista, ua) => lista.find(([re]) => re.test(ua))?.[1] || "";
/** Nome simples do aparelho, para a lista "Aparelhos conectados". */
export function aparelhoDe(ua = "") {
  const sistema = achar([[/iPhone|iPad/, "iOS"], [/Android/, "Android"], [/Mac OS/, "macOS"], [/Windows/, "Windows"], [/Linux/, "Linux"]], ua);
  const navegador = achar([[/Edg\//, "Edge"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]], ua);
  const aparelho = achar([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android.*Mobile/, "Celular Android"], [/Android/, "Tablet Android"], [/Macintosh/, "Mac"], [/Windows/, "Computador Windows"], [/Linux/, "Computador Linux"]], ua);
  return { aparelho: aparelho || "Aparelho", navegador, sistema };
}
/** "iPhone, Safari". Vazio quando não deu para reconhecer. */
export const nomeDoAparelho = ({ aparelho, navegador }) => [aparelho === "Aparelho" ? "" : aparelho, navegador].filter(Boolean).join(", ");
