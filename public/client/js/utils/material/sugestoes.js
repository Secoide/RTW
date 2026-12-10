export function quantidadeSugerida(quantidadeBase, proporcao) {
  if (proporcao == null || proporcao === '') return null;
  const base = Number(quantidadeBase), fator = Number(proporcao);
  if (!Number.isFinite(base) || !Number.isFinite(fator) || base <= 0 || fator <= 0) return null;
  const total = Math.round(base * fator * 1e6) / 1e6;
  return total > 0 && total <= 9999999999.999999 ? total : null;
}
