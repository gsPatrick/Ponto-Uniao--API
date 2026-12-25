const RAIO_KM = 6371;
const KM_POR_GRAU = 111.1; // um pouco menos que o real: o retângulo nunca corta quem está dentro
const rad = (g) => (g * Math.PI) / 180;
const temPosicao = (x) => x?.latitude != null && x?.longitude != null;

/** Quilômetros em linha reta, com uma casa. null quando falta a posição de um dos lados. */
export function kmEntre(a, b) {
  if (!temPosicao(a) || !temPosicao(b)) return null;
  const [dLat, dLon] = [rad(b.latitude - a.latitude), rad(b.longitude - a.longitude)];
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * RAIO_KM * Math.asin(Math.sqrt(Math.min(1, h))) * 10) / 10;
}
/** Retângulo em volta do ponto, para o banco descartar o que está longe antes da conta exata. */
export function retangulo({ latitude, longitude }, km) {
  const lat = km / KM_POR_GRAU;
  const lon = km / (KM_POR_GRAU * Math.max(0.01, Math.cos(rad(latitude))));
  return { latMin: latitude - lat, latMax: latitude + lat, lonMin: longitude - lon, lonMax: longitude + lon };
}
/** A mesma conta de kmEntre, dentro do SQL. O CASE é preciso: least() ignora nulo e diria 20 mil km. */
export const kmSql = (lat, lon, t = "m") => `CASE WHEN ${t}.latitude IS NOT NULL AND ${t}.longitude IS NOT NULL THEN round((2 * ${RAIO_KM} * asin(sqrt(least(1, power(sin(radians(${t}.latitude - ${lat}) / 2), 2) + cos(radians(${lat})) * cos(radians(${t}.latitude)) * power(sin(radians(${t}.longitude - ${lon}) / 2), 2)))))::numeric, 1)::float8 END`;
