const express = require('express');
const router = express.Router();
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirAcaoRH, exigirGestao } = require('../middlewares/nivel.middleware');
const uploadCursoPDF = require('../middlewares/uploadCurso.middleware');
const cursoController = require('../controllers/cursos.controller');

// Rotas específicas primeiro!
router.post('/cadastrar', verificarAutenticacao, exigirGestao(), cursoController.createCurso);
router.get('/por-colaborador/:idFunc', verificarAutenticacao, cursoController.getCursosByColaborador);
router.get('/historico/:idFunc/:idCurso', verificarAutenticacao, cursoController.getHistoricoCursoColaborador);
router.get("/cbx", verificarAutenticacao, cursoController.getCursosCBX);
router.put('/registro/:id', verificarAutenticacao, exigirAcaoRH('editarCurso'), uploadCursoPDF.single('documento'), cursoController.updateRegistroCurso);
router.delete('/registro/:id/anexo', verificarAutenticacao, exigirAcaoRH('excluirCurso'), cursoController.deleteAnexoRegistroCurso);

// Upload de curso (protegido)
router.post('/upload', verificarAutenticacao, exigirAcaoRH('anexarCurso'), uploadCursoPDF.single('documento'), cursoController.uploadCurso);

// Download de curso (protegido)
router.head('/download/:id', verificarAutenticacao, cursoController.checkCurso);
router.get('/download/:id', verificarAutenticacao, cursoController.downloadCurso);

// Rotas CRUD (protegidas por autenticação)
router.get('/', verificarAutenticacao, cursoController.getCursos);
router.get('/:id', verificarAutenticacao, cursoController.getCurso);
router.put('/editar/:id', verificarAutenticacao, exigirGestao(), cursoController.updateCurso);
router.put('/:id', verificarAutenticacao, exigirGestao(), cursoController.updateCurso);

router.delete('/excluir/:id', verificarAutenticacao, exigirGestao(), cursoController.deleteCurso);
router.delete('/excluir/colaborador/:id', verificarAutenticacao, exigirAcaoRH('excluirCurso'), cursoController.deleteCursoByColaborador);

module.exports = router;
