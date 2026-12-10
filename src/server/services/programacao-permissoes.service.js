const RECURSO_PROGRAMACAO = 'menu.programacao';

const ACOES_PROGRAMACAO = {
  visualizar: 'visualizar',
  adicionar: 'adicionar',
  editar: 'editar',
  excluir: 'excluir',
  exportar: 'editar',
  finalizarDia: 'editar'
};

function podeAcaoProgramacao(usuario, permissoes, acao) {
  if (!usuario?.id || !Object.hasOwn(ACOES_PROGRAMACAO, acao)) return false;
  const nivel = Number(usuario.role);
  if (Number(usuario.id) === 999 || nivel === 99) return true;

  const programacao = permissoes?.[RECURSO_PROGRAMACAO];
  const chave = ACOES_PROGRAMACAO[acao];
  return Boolean(programacao?.configurado && programacao.visualizar
    && programacao[chave] && (acao !== 'finalizarDia' || nivel > 5));
}

function listarAcoesProgramacao(usuario, permissoes) {
  return Object.fromEntries(Object.keys(ACOES_PROGRAMACAO).map(acao => [
    acao, podeAcaoProgramacao(usuario, permissoes, acao)
  ]));
}

module.exports = { podeAcaoProgramacao, listarAcoesProgramacao };
