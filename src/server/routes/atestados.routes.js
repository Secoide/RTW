const express = require('express');
const router = express.Router();
const atestadosController = require('../controllers/atestados.controller');
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirAcaoRH } = require('../middlewares/nivel.middleware');

// DELETE /api/atestados/:id
router.delete('/deletar/:id', verificarAutenticacao, exigirAcaoRH('excluirAusencia'), atestadosController.deleteAtestado);

module.exports = router;
