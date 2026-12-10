// src/server/middlewares/nivel.middleware.js
// Checagem de nível/permissão no servidor, espelhando as regras do frontend
// (data-roles dos botões/menus e permissões dinâmicas da tela "Permissões").
// Deve ser usado DEPOIS de verificarAutenticacao (precisa de req.user).

const connection = require('../config/db');
const PermissoesModel = require('../models/permissoes.model');
const { listarAcoesRH } = require('../services/rh-permissoes.service');
const { podeAcaoProgramacao } = require('../services/programacao-permissoes.service');

const ID_ADMIN = 999;
const NIVEL_ADMIN = 99;
const ACAO_POR_METODO = { POST: 'adicionar', PUT: 'editar', PATCH: 'editar', DELETE: 'excluir' };

function ehAdministrador(usuario) {
  return Number(usuario?.id) === ID_ADMIN || Number(usuario?.role) === NIVEL_ADMIN;
}

// Carrega as permissões dinâmicas uma única vez por requisição.
function carregarPermissoes(req) {
  return req._permissoesDinamicas ??= PermissoesModel.listarMinhasPermissoes(req.user.id);
}

async function temPermissaoDinamica(req, recurso, acao = 'visualizar') {
  const permissoes = await carregarPermissoes(req);
  const permissao = permissoes?.[recurso];
  return Boolean(permissao?.configurado && permissao.visualizar && permissao[acao]);
}

function negar(res, mensagem) {
  return res.status(403).json({
    sucesso: false,
    mensagem: mensagem || 'Você não tem permissão para realizar esta ação.'
  });
}

/**
 * Aceita administrador, autorização específica ou permissão em algum dos recursos.
 * Usa os níveis legados quando nenhum dos recursos tem permissão configurada.
 */
function exigirAcesso({ niveis = [], recursos = [], acao, permitir, mensagem } = {}) {
  const niveisPermitidos = new Set(niveis.map(Number));

  return async function verificarAcesso(req, res, next) {
    try {
      const usuario = req.user;
      if (!usuario?.id) {
        return res.status(401).json({ sucesso: false, mensagem: 'Usuário não autenticado.' });
      }

      if (ehAdministrador(usuario)) return next();
      if (typeof permitir === 'function' && await permitir(req)) return next();

      const acaoDinamica = acao || ACAO_POR_METODO[req.method] || 'visualizar';
      const permissoes = recursos.length ? await carregarPermissoes(req) : {};
      for (const recurso of recursos) {
        if (await temPermissaoDinamica(req, recurso, acaoDinamica)) return next();
      }
      if (niveisPermitidos.has(Number(usuario.role)) && !recursos.some(recurso => permissoes[recurso]?.configurado)) return next();

      return negar(res, mensagem);
    } catch (erro) {
      return next(erro);
    }
  };
}

const exigirNiveis = (...niveis) => exigirAcesso({ niveis });

function exigirAcaoRH(acao) {
  return async (req, res, next) => {
    try {
      if (!req.user?.id) return res.status(401).json({ sucesso: false, mensagem: 'Usuário não autenticado.' });
      if (ehAdministrador(req.user)) return next();
      const permissoes = await carregarPermissoes(req);
      const chave = typeof acao === 'function' ? acao(req) : acao;
      if (listarAcoesRH(req.user, permissoes)[chave]) return next();
      return negar(res, 'Você não tem permissão para realizar esta ação no RH.');
    } catch (erro) {
      return next(erro);
    }
  };
}

async function protegerContaAdministrativa(req, res, next) {
  try {
    if (!await podeGerenciarConta(req.user, req.params.id)) {
      return negar(res, 'Somente administradores podem gerenciar esta conta.');
    }
    return next();
  } catch (erro) {
    return next(erro);
  }
}

function exigirAcaoProgramacao(acao) {
  return async (req, res, next) => {
    try {
      if (!req.user?.id) return res.status(401).json({ sucesso: false, mensagem: 'Usuário não autenticado.' });
      const chave = typeof acao === 'function' ? acao(req) : acao;
      const permissoes = ehAdministrador(req.user) ? {} : await carregarPermissoes(req);
      if (podeAcaoProgramacao(req.user, permissoes, chave)) return next();
      return negar(res, 'Você não tem permissão para realizar esta ação na Programação de OS.');
    } catch (erro) {
      return next(erro);
    }
  };
}

function exigirAcaoGestaoOS(acao) {
  return exigirAcesso({ permitir: async req => {
    const gestao = (await carregarPermissoes(req))['menu.gestao'];
    return gestao?.configurado
      ? Boolean(gestao.visualizar && gestao[acao])
      : [6, 7].includes(Number(req.user.role));
  } });
}

async function podeGerenciarConta(usuario, id) {
  return ehAdministrador(usuario) || Number(usuario.id) === Number(id)
    || !await PermissoesModel.alvoEhAdministrador('usuario', Number(id));
}

// Cadastros da tela Gestão (botão "+ Novo": data-roles="6,7,99" + permissão menu.gestao).
const exigirGestao = (extras = {}) => exigirAcesso({
  niveis: [6, 7, ...(extras.niveis || [])],
  recursos: ['menu.gestao', ...(extras.recursos || [])]
});

// Impede que um não-administrador dê a um cargo/setor nível acima do próprio
// ou altere/exclua um cargo/setor que já está acima do seu nível.
function impedirEscalonamentoNivel(tipo) {
  const sqlNivelAtual = tipo === 'cargo'
    ? 'SELECT COALESCE(nivel_acesso, 0) AS nivel FROM tb_cargos WHERE id = ? LIMIT 1'
    : 'SELECT COALESCE(nivel_acesso, 0) AS nivel FROM tb_setores WHERE id_catnvl = ? LIMIT 1';

  return async function verificarEscalonamento(req, res, next) {
    try {
      if (ehAdministrador(req.user)) return next();
      const meuNivel = Number(req.user?.role) || 0;
      const mensagem = 'Somente administradores podem atribuir ou alterar níveis acima do seu.';

      if (req.body?.nivel !== undefined && req.body.nivel !== null && req.body.nivel !== '') {
        if (!Number.isFinite(Number(req.body.nivel)) || Number(req.body.nivel) > meuNivel) {
          return negar(res, mensagem);
        }
      }

      if (req.params?.id) {
        const [rows] = await connection.query(sqlNivelAtual, [req.params.id]);
        if (rows[0] && Number(rows[0].nivel) > meuNivel) return negar(res, mensagem);
      }

      return next();
    } catch (erro) {
      return next(erro);
    }
  };
}

module.exports = {
  ehAdministrador,
  temPermissaoDinamica,
  exigirAcesso,
  exigirAcaoRH,
  exigirAcaoProgramacao,
  exigirAcaoGestaoOS,
  protegerContaAdministrativa,
  podeGerenciarConta,
  exigirNiveis,
  exigirGestao,
  impedirEscalonamentoNivel
};
