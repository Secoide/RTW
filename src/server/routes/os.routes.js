const express = require('express');
const router = express.Router();
const multer = require('multer');
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirAcaoProgramacao, exigirAcaoGestaoOS } = require('../middlewares/nivel.middleware');
const uploadExamePDF = require('../middlewares/uploadExame.middleware');
const OSController = require('../controllers/os.controller');

function tratarUploadAnexoOS(req, res, next) {
  uploadExamePDF.single('documento')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      const mensagem = err.code === 'LIMIT_FILE_SIZE'
        ? 'O PDF deve ter no mÃ¡ximo 15MB.'
        : 'NÃ£o foi possÃ­vel processar o arquivo enviado.';

      return res.status(400).json({
        sucesso: false,
        mensagem
      });
    }

    return res.status(400).json({
      sucesso: false,
      mensagem: err.message || 'Arquivo invÃ¡lido.'
    });
  });
}

const visualizar = exigirAcaoProgramacao('visualizar');
const adicionar = exigirAcaoProgramacao('adicionar');
const editar = exigirAcaoProgramacao('editar');
const excluir = exigirAcaoProgramacao('excluir');

router.post('/gestao/cadastrar', verificarAutenticacao, exigirAcaoGestaoOS('adicionar'), (req, res) => {
  req.body = { ...req.body, acao: 'cadOS' };
  return OSController.salvarOS(req, res);
});
router.post("/cad_OS", verificarAutenticacao, exigirAcaoProgramacao(req => ({
  cadOS: 'adicionar', editOS: 'editar'
})[req.body?.acao]), OSController.salvarOS);
router.post("/anotacoes/salvar", verificarAutenticacao, editar, OSController.salvarAnotacoesOS);
router.get("/status/:dataDia", verificarAutenticacao, visualizar, OSController.getStatusOS);
router.get("/anotacoes/:dataDia", verificarAutenticacao, visualizar, OSController.getAnotacoesOS);
router.get("/:id/historico-colaboradores", verificarAutenticacao, visualizar, OSController.getHistoricoColaboradoresOS);
router.get("/:id/paineis", verificarAutenticacao, visualizar, OSController.getPaineisOS);
router.post("/:id/paineis", verificarAutenticacao, adicionar, OSController.vincularPainelOS);
router.delete("/:id/paineis/:idPainel", verificarAutenticacao, excluir, OSController.removerPainelOS);
router.get("/:id/complementos", verificarAutenticacao, visualizar, OSController.getComplementosOS);
router.put("/:id/complementos", verificarAutenticacao, editar, OSController.salvarComplementosOS);
router.get("/:id/anexos", verificarAutenticacao, visualizar, OSController.getAnexosOS);
router.post("/:id/anexos", verificarAutenticacao, adicionar, tratarUploadAnexoOS, OSController.uploadAnexoOS);
router.get("/anexos/:idAnexo/download", verificarAutenticacao, visualizar, OSController.downloadAnexoOS);
router.delete("/anexos/:idAnexo", verificarAutenticacao, excluir, OSController.deleteAnexoOS);

router.put('/editar/:id', verificarAutenticacao, exigirAcaoGestaoOS('editar'), OSController.updateOS);

// Rotas CRUD (protegidas por autenticação)
router.get('/', verificarAutenticacao, OSController.getOrdemServico);
router.get('/:id', verificarAutenticacao, visualizar, OSController.getOrdemServicoById);
router.put('/editar-status/:id', verificarAutenticacao, editar, OSController.updateStatusOS);


router.delete('/excluir/:id', verificarAutenticacao, exigirAcaoGestaoOS('excluir'), OSController.deleteOS);


module.exports = router;
