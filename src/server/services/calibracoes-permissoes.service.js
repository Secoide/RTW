const { podeAcaoFerramenta } = require('./ferramentas-permissoes.service');

const ACOES_CALIBRACOES = {
  visualizar: 'visualizar',
  adicionar: 'adicionar',
  editar: 'editar',
  excluir: 'excluir',
  exportar: 'editar'
};

function podeAcaoCalibracoes(usuario, permissoes, acao) {
  if (!usuario?.id || !Object.hasOwn(ACOES_CALIBRACOES, acao)) return false;
  const saas = usuario.saas;
  const empresa = Number(saas?.empresa?.id_empresa_saas);
  if (saas?.modo_saas && (!Number.isSafeInteger(empresa) || empresa <= 0)) return false;
  return podeAcaoFerramenta(usuario, permissoes, 'tool.calibracoes', ACOES_CALIBRACOES[acao]);
}

function listarAcoesCalibracoes(usuario, permissoes) {
  return Object.fromEntries(Object.keys(ACOES_CALIBRACOES).map(acao => [acao, podeAcaoCalibracoes(usuario, permissoes, acao)]));
}

module.exports = { podeAcaoCalibracoes, listarAcoesCalibracoes };
