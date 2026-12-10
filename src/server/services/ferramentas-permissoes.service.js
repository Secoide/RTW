const RECURSOS_FERRAMENTAS = new Set(['tool.calibracoes', 'tool.paineis', 'tool.numdocs']);

function abaContratada(contexto, recurso) {
  if (contexto?.bloqueado) return false;
  if (!contexto?.modo_saas || contexto.acesso_total) return true;
  return Boolean(contexto.recursos?.includes(recurso));
}

function obterRegraFerramenta(permissoes, recurso) {
  const ferramentas = permissoes?.['menu.ferramentas'];
  const aba = permissoes?.[recurso];
  return ferramentas?.visualizar && aba?.configurado ? aba : ferramentas;
}

function podeAcaoFerramenta(usuario, permissoes, recurso, acao) {
  if (!usuario?.id || !RECURSOS_FERRAMENTAS.has(recurso) || !abaContratada(usuario.saas, recurso)) return false;
  if (Number(usuario.id) === 999 || Number(usuario.role) === 99) return true;

  const ferramentas = permissoes?.['menu.ferramentas'];
  const regra = obterRegraFerramenta(permissoes, recurso);
  return Boolean(ferramentas?.configurado && ferramentas.visualizar && regra?.visualizar && regra[acao]);
}

module.exports = { RECURSOS_FERRAMENTAS, abaContratada, obterRegraFerramenta, podeAcaoFerramenta };
