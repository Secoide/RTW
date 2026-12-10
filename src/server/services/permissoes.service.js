const PermissoesModel = require('../models/permissoes.model');
const SaasService = require('./saas.service');
const { podeAcaoCalibracoes } = require('./calibracoes-permissoes.service');
const { RECURSOS_FERRAMENTAS, abaContratada, obterRegraFerramenta, podeAcaoFerramenta } = require('./ferramentas-permissoes.service');

const ACOES = ['visualizar', 'adicionar', 'editar', 'excluir'];
const RECURSOS_PUBLICOS = new Set(['menu.inicio', 'menu.versao', 'menu.guia']);

function administrador(usuario) {
  return Number(usuario?.id) === 999 || Number(usuario?.role) === 99;
}

function negarPermissao(mensagem) {
  const erro = new Error(mensagem);
  erro.status = 403;
  throw erro;
}

function exigirAdministrador(usuario) {
  if (!administrador(usuario)) negarPermissao('Somente administradores podem remover vínculos de permissão.');
}

async function obterDelegacaoRh(usuario) {
  const permissoes = await PermissoesModel.listarMinhasPermissoes(usuario.id);
  const permissao = permissoes['menu.permissoes'];
  const rh = permissoes['menu.rh'];
  if (!permissao?.configurado || !permissao.visualizar) {
    negarPermissao('Você precisa de acesso à tela Permissões.');
  }
  if (usuario.saas?.modo_saas && !usuario.saas.acesso_total
    && !['menu.permissoes', 'menu.rh'].every(chave => usuario.saas.recursos?.includes(chave))) {
    negarPermissao('Seu acesso precisa incluir as telas Permissões e RH.');
  }
  const acoes = ACOES.filter(acao => rh?.[acao]);
  return { editar: Boolean(permissao.editar && rh?.configurado && acoes.includes('visualizar')), acoes };
}

async function listarConfiguracao(usuario) {
  if (!administrador(usuario)) {
    const delegacaoRh = await obterDelegacaoRh(usuario);
    const ids = await PermissoesModel.listarUsuariosDoMesmoAmbiente(usuario);
    const dados = await PermissoesModel.listarConfiguracao(['menu.rh']);
    const vinculos = new Map(dados.vinculos.map(vinculo => [`${vinculo.tipo}:${vinculo.idAlvo}`, vinculo]));
    const usuarios = dados.usuarios.filter(alvo => ids.has(Number(alvo.id))).map(alvo => {
      const aplicaveis = [
        vinculos.get(`setor:${alvo.id_setor}`),
        vinculos.get(`cargo:${alvo.id_cargo}`),
        vinculos.get(`usuario:${alvo.id}`)
      ].filter(Boolean);
      const rh = PermissoesModel.resolverVinculos(aplicaveis)['menu.rh'];
      return { ...alvo, podeEditarRh: delegacaoRh.editar && ACOES.every(acao => !rh?.[acao] || delegacaoRh.acoes.includes(acao)) };
    });
    const alvos = new Set(usuarios.map(alvo => Number(alvo.id)));
    return {
      recursos: dados.recursos,
      usuarios,
      cargos: [],
      setores: [],
      vinculos: dados.vinculos.filter(vinculo => vinculo.tipo === 'usuario' && alvos.has(Number(vinculo.idAlvo))),
      recursosLiberados: ['menu.rh'],
      delegacaoRh
    };
  }
  const recursosLiberados = await obterRecursosLiberados(usuario);
  const configuracao = await PermissoesModel.listarConfiguracao(recursosLiberados);
  return { ...configuracao, recursosLiberados };
}

async function obterRecursosLiberados(usuario) {
  const contextoSessao = usuario?.saas || {};
  const contextoAtual = Number(usuario?.id) === 999
    ? contextoSessao?.empresa?.id_empresa_saas
      ? await SaasService.buscarContextoEmpresaAdmin(contextoSessao.empresa.id_empresa_saas)
      : contextoSessao || { acesso_total: true }
    : await SaasService.buscarContextoUsuario(usuario.id);
  const contexto = contextoAtual?.modo_saas
    ? contextoAtual
    : contextoSessao?.modo_saas
      ? contextoSessao
      : contextoAtual;
  return contexto?.modo_saas && !contexto?.acesso_total
    ? contexto.recursos
    : null;
}

async function listarMinhasPermissoes(idUsuario) {
  return PermissoesModel.listarMinhasPermissoes(idUsuario);
}

async function listarPermissoesEfetivas(usuario, idAlvo) {
  const id = Number(idAlvo);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw Object.assign(new Error('Usuário inválido.'), { status: 400 });
  }

  let recursosLiberados;
  if (administrador(usuario)) {
    recursosLiberados = await obterRecursosLiberados(usuario);
  } else {
    await obterDelegacaoRh(usuario);
    const ids = await PermissoesModel.listarUsuariosDoMesmoAmbiente(usuario);
    if (!ids.has(id)) negarPermissao('Você só pode consultar permissões de pessoas da sua empresa.');
    recursosLiberados = ['menu.rh'];
  }

  const [alvo] = await PermissoesModel.listarUsuariosConfiguraveis(id);
  if (!alvo) throw Object.assign(new Error('Usuário não encontrado.'), { status: 404 });

  const [recursos, permissoes, contextoAlvo] = await Promise.all([
    PermissoesModel.listarRecursos(),
    PermissoesModel.listarMinhasPermissoes(id),
    SaasService.buscarContextoUsuario(id)
  ]);

  return Object.fromEntries(recursos
    .filter(({ chave }) => recursosLiberados === null || recursosLiberados.includes(chave))
    .filter(({ chave }) => !RECURSOS_FERRAMENTAS.has(chave) || abaContratada(contextoAlvo, chave))
    .map(({ chave }) => [chave, resumirPermissaoEfetiva(chave, permissoes, { id, saas: contextoAlvo })]));
}

function resumirPermissaoEfetiva(chave, permissoes, usuario) {
  const contexto = usuario.saas;
  if (contexto?.bloqueado || (!RECURSOS_PUBLICOS.has(chave) && contexto?.modo_saas
    && !contexto.acesso_total && !contexto.recursos?.includes(chave))) {
    return { origem: 'empresa', acoes: [] };
  }
  if (RECURSOS_PUBLICOS.has(chave)) return { origem: 'sistema', acoes: ['visualizar'] };

  let regra = permissoes[chave];
  let recursoOrigem = regra?.recurso;
  let acoes = regra?.visualizar ? ACOES.filter(acao => regra[acao]) : [];
  if (RECURSOS_FERRAMENTAS.has(chave)) {
    regra = obterRegraFerramenta(permissoes, chave);
    recursoOrigem = regra?.recurso || 'menu.ferramentas';
    acoes = chave === 'tool.calibracoes'
      ? ACOES.filter(acao => podeAcaoCalibracoes(usuario, permissoes, acao))
      : ACOES.filter(acao => podeAcaoFerramenta(usuario, permissoes, chave, acao));
  }

  return {
    origem: regra?.origem || null,
    idOrigem: regra?.idOrigem,
    recursoOrigem,
    acoes
  };
}

async function salvarVinculo(usuario, dados) {
  if (!administrador(usuario)) {
    const delegacao = await obterDelegacaoRh(usuario);
    if (!delegacao.editar || dados?.recurso !== 'menu.rh' || dados.tipo !== 'usuario') {
      negarPermissao('Sua permissão permite editar somente o acesso individual ao RH.');
    }
    const ids = await PermissoesModel.listarUsuariosDoMesmoAmbiente(usuario);
    if (!ids.has(Number(dados.idAlvo))) negarPermissao('Você só pode configurar o RH para outras pessoas da sua empresa.');
    const permissoesAlvo = await PermissoesModel.listarMinhasPermissoes(dados.idAlvo);
    if (ACOES.some(acao => permissoesAlvo['menu.rh']?.[acao] && !delegacao.acoes.includes(acao))) {
      negarPermissao('O colaborador possui permissões de RH acima das que você pode gerenciar.');
    }
    if (ACOES.some(acao => [true, 1, '1'].includes(dados[acao]) && !delegacao.acoes.includes(acao))) {
      negarPermissao('Você só pode conceder ações do RH que já possui.');
    }
  }
  return PermissoesModel.salvarVinculo(dados, usuario.id);
}

async function excluirVinculo(usuario, dados) {
  exigirAdministrador(usuario);
  return PermissoesModel.excluirVinculo(dados);
}

module.exports = {
  listarConfiguracao,
  listarMinhasPermissoes,
  listarPermissoesEfetivas,
  salvarVinculo,
  excluirVinculo
};
