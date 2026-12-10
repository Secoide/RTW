const express = require('express');
const router = express.Router();
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirAcaoRH, exigirGestao } = require('../middlewares/nivel.middleware');
const uploadExamePDF = require('../middlewares/uploadExame.middleware');
const exameController = require('../controllers/exames.controller');

// Rotas específicas primeiro!
router.post('/cadastrar', verificarAutenticacao, exigirGestao(), exameController.createExame);
router.get('/por-colaborador/:idFunc', verificarAutenticacao, exameController.getExamesByColaborador);
router.get('/historico/:idFunc/:idExame', verificarAutenticacao, exameController.getHistoricoExameColaborador);
router.put('/editar/:id', verificarAutenticacao, exigirGestao(), exameController.updateExame);
router.put('/registro/:id', verificarAutenticacao, exigirAcaoRH('editarExame'), uploadExamePDF.single('documento'), exameController.updateRegistroExame);
router.delete('/registro/:id/anexo', verificarAutenticacao, exigirAcaoRH('excluirExame'), exameController.deleteAnexoRegistroExame);

router.put('/agendar', verificarAutenticacao, exigirAcaoRH('editarExame'), exameController.agendarExame);

// Upload de exame (protegido)
router.post('/upload', verificarAutenticacao, uploadExamePDF.single('documento'), exigirAcaoRH(
  req => Number(req.body?.exame) === 3 ? 'desligarColaborador' : 'anexarExame'
), exameController.uploadExame);

// Download de exame (protegido)
router.head('/download/:id', verificarAutenticacao, exameController.checkExame);
router.get('/download/:id', verificarAutenticacao, exameController.downloadExame);



// Rotas CRUD (protegidas por autenticação)
router.get('/', verificarAutenticacao, exameController.getExames);
router.get('/:id', verificarAutenticacao, exameController.getExame);

router.delete('/excluir/:id', verificarAutenticacao, exigirGestao(), exameController.deleteExame);
router.delete('/excluir/colaborador/:id', verificarAutenticacao, exigirAcaoRH('excluirExame'), exameController.deleteExameByColaborador);
router.delete('/cancelar-exame/:id', verificarAutenticacao, exigirAcaoRH('editarExame'), exameController.cancelarAgendamentoExame);


module.exports = router;
