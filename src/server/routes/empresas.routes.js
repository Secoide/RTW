const express = require('express');
const router = express.Router();
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirGestao } = require('../middlewares/nivel.middleware');
const empresasController = require('../controllers/empresas.controller');

// Rotas específicas primeiro!
router.post('/cadastrar', verificarAutenticacao, exigirGestao({ recursos: ['menu.programacao'] }), empresasController.createEmpresa);

// 🔹 Associação de supervisores
router.post('/:id/supervisores', verificarAutenticacao, exigirGestao({ recursos: ['menu.programacao'] }), empresasController.addSupervisor);
router.delete('/:id/supervisores/:supervisorId', verificarAutenticacao, exigirGestao(), empresasController.removeSupervisor);

// 🔹 Associação de cidades
router.post('/:id/cidades', verificarAutenticacao, exigirGestao({ recursos: ['menu.programacao'] }), empresasController.addCidade);
router.delete('/:id/cidades/:cidadeId', verificarAutenticacao, exigirGestao(), empresasController.removeCidade);

// Rotas CRUD (protegidas por autenticação)
router.get('/', verificarAutenticacao, empresasController.getEmpresas);
router.get('/:id/colaboradores', verificarAutenticacao, empresasController.getColaboradoresIntegrados);
router.get('/:id', verificarAutenticacao, empresasController.getEmpresa);

router.put('/editar/:id', verificarAutenticacao, exigirGestao(), empresasController.updateEmpresa);

router.delete('/excluir/:id', verificarAutenticacao, exigirGestao(), empresasController.deleteEmpresa);

module.exports = router;

