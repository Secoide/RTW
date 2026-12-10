const PermissoesService = require('../services/permissoes.service');
const { listarAcoesRH } = require('../services/rh-permissoes.service');
const { listarAcoesProgramacao } = require('../services/programacao-permissoes.service');
const { listarAcoesCalibracoes } = require('../services/calibracoes-permissoes.service');

async function listarConfiguracao(req, res) {
  try {
    res.json(await PermissoesService.listarConfiguracao(req.user));
  } catch (erro) {
    res.status(erro.status || 500).json({ sucesso: false, mensagem: erro.message });
  }
}

async function listarMinhasPermissoes(req, res) {
  try {
    const permissoes = await PermissoesService.listarMinhasPermissoes(req.user.id);
    res.json({
      sucesso: true,
      permissoes,
      acoesRh: listarAcoesRH(req.user, permissoes),
      acoesProgramacao: listarAcoesProgramacao(req.user, permissoes),
      acoesCalibracoes: listarAcoesCalibracoes(req.user, permissoes)
    });
  } catch (erro) {
    res.status(erro.status || 500).json({ sucesso: false, mensagem: erro.message });
  }
}

async function listarPermissoesEfetivas(req, res) {
  try {
    const permissoes = await PermissoesService.listarPermissoesEfetivas(req.user, req.params.id);
    res.set('Cache-Control', 'no-store').json({ permissoes });
  } catch (erro) {
    res.status(erro.status || 500).json({ sucesso: false, mensagem: erro.status ? erro.message : 'Não foi possível consultar as permissões.' });
  }
}

async function salvarVinculo(req, res) {
  try {
    const vinculo = await PermissoesService.salvarVinculo(req.user, req.body);
    res.json({ sucesso: true, vinculo, mensagem: 'Permissão salva com sucesso.' });
  } catch (erro) {
    res.status(erro.status || 500).json({ sucesso: false, mensagem: erro.message });
  }
}

async function excluirVinculo(req, res) {
  try {
    await PermissoesService.excluirVinculo(req.user, req.body);
    res.json({ sucesso: true, mensagem: 'Vínculo removido.' });
  } catch (erro) {
    res.status(erro.status || 500).json({ sucesso: false, mensagem: erro.message });
  }
}

module.exports = {
  listarConfiguracao,
  listarMinhasPermissoes,
  listarPermissoesEfetivas,
  salvarVinculo,
  excluirVinculo
};
