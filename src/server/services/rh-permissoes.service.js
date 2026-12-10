const ACOES_RH = {
  cadastrarColaborador: ['adicionar', [4, 6, 7]],
  editarDadosPessoais: ['editar', [4, 6, 7]],
  editarDadosProfissionais: ['editar', [4]],
  excluirColaborador: ['excluir', [4, 5]],
  registrarAusencia: ['adicionar', [4, 5]],
  registrarFaltaJustificada: ['adicionar', [4, 5, 6, 7]],
  solicitarFaltaIndevida: ['adicionar', [4, 6, 7]],
  analisarFalta: ['editar', [4]],
  excluirFaltaPendente: ['excluir', [4]],
  excluirAusencia: ['excluir', [4, 5]],
  adicionarConquista: ['adicionar', [6, 7]],
  excluirConquista: ['excluir', [6, 7]],
  anexarExame: ['editar', [4, 7]],
  desligarColaborador: ['excluir', [4, 6, 7]],
  editarExame: ['editar', [4, 7]],
  excluirExame: ['excluir', [4, 7]],
  anexarCurso: ['editar', [4, 6, 7]],
  editarCurso: ['editar', [4, 7]],
  excluirCurso: ['excluir', [4, 7]],
  anexarEPI: ['editar', [4, 5, 6, 7]],
  excluirEPI: ['excluir', [4, 6, 7]],
  anexarIntegracao: ['editar', [4, 6, 7]],
  excluirIntegracao: ['excluir', [4]]
};

function listarAcoesRH(usuario, permissoes = {}) {
  const nivel = Number(usuario?.role);
  const administrador = Number(usuario?.id) === 999 || nivel === 99;
  const rh = permissoes['menu.rh'];
  const acoes = Object.fromEntries(Object.entries(ACOES_RH).map(([chave, [acao, niveis]]) => [
    chave,
    administrador || (rh?.configurado ? Boolean(rh.visualizar && rh[acao]) : niveis.includes(nivel))
  ]));
  const podeEditarPerfil = administrador || !rh?.configurado || Boolean(rh.visualizar && rh.editar);
  return {
    ...acoes,
    editarProprioPerfil: podeEditarPerfil,
    editarFotoPerfil: podeEditarPerfil,
    exportarResumo: podeEditarPerfil
  };
}

module.exports = { listarAcoesRH };
