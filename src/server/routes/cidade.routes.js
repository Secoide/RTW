const express = require('express');
const router = express.Router();
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirGestao } = require('../middlewares/nivel.middleware');
const cidadeController = require('../controllers/cidade.controller');

// Rotas específicas primeiro!
router.get('/idEmpresa/:idEmpresa', verificarAutenticacao, cidadeController.getCidadeByIdEmpresa);
router.post('/cadastrar', verificarAutenticacao, exigirGestao({ recursos: ['menu.programacao'] }), cidadeController.createCidade);

// Rotas CRUD (protegidas por autenticação)
router.get('/', verificarAutenticacao, cidadeController.getCidades);
router.get('/:id', verificarAutenticacao, cidadeController.getCidade);

router.put('/editar/:id', verificarAutenticacao, exigirGestao(), cidadeController.updateCidade);

router.delete('/excluir/:id', verificarAutenticacao, exigirGestao(), cidadeController.deleteCidade);

module.exports = router;
