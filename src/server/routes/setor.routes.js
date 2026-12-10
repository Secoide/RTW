const express = require('express');
const router = express.Router();
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirGestao, impedirEscalonamentoNivel } = require('../middlewares/nivel.middleware');
const setorController = require('../controllers/setor.controller');

// Rotas específicas primeiro!
router.get('/idCargo/:idCargo', verificarAutenticacao, setorController.getSetorByIdCargo);
router.post('/cadastrar', verificarAutenticacao, exigirGestao(), impedirEscalonamentoNivel('setor'), setorController.createSetor);

// Rotas CRUD (protegidas por autenticação)
router.get('/', verificarAutenticacao, setorController.getSetores);
router.get('/:id', verificarAutenticacao, setorController.getSetor);

// 🔹 Associação de cidades
router.post('/:id/cargos', verificarAutenticacao, exigirGestao(), impedirEscalonamentoNivel('setor'), setorController.addCargo);
router.delete('/:id/cargos/:idCargo', verificarAutenticacao, exigirGestao(), impedirEscalonamentoNivel('setor'), setorController.removeCargo);

router.put('/editar/:id', verificarAutenticacao, exigirGestao(), impedirEscalonamentoNivel('setor'), setorController.updateSetor);

router.delete('/excluir/:id', verificarAutenticacao, exigirGestao(), impedirEscalonamentoNivel('setor'), setorController.deleteSetor);

module.exports = router;
