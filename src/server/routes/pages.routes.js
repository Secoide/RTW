const express = require('express');
const router = express.Router();
const protegerPagina = require("../middlewares/page-auth.middleware");
const refreshSession = require("../middlewares/refresh-session.middleware");
const path = require("path");

// 🔓 ROTAS PÚBLICAS
router.get('/login', (req, res) => {
  res.sendFile(path.resolve('public/client/pages/login.html'));
});

router.get('/resetar-senha', (req, res) => {
  res.sendFile(path.resolve('public/client/pages/resetar-senha.html'));
});

router.get('/owner-gs', (req, res) => {
  res.sendFile(path.resolve('public/client/pages/owner.html'));
});

router.get('/assinar-epi', (req, res) => {
  res.sendFile(path.resolve('public/client/pages/ass_epi.html'));
});

// 🔐 ROTAS PROTEGIDAS
router.get('/fluxo-geral', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!req.session?.usuarioId) return res.redirect('/login?retorno=%2Ffluxo-geral');
  if (req.path.endsWith('/')) return res.redirect('/fluxo-geral');
  next();
}, refreshSession, (req, res) => {
  res.sendFile(path.resolve('public/client/pages/fluxo-geral-visualizacao.html'));
});

router.get('/home', protegerPagina, refreshSession, (req, res) => {
  res.sendFile(path.resolve('public/client/pages/home.html'));
});

router.get('/carregamento', protegerPagina, refreshSession, (req, res) => {
  res.sendFile(path.resolve('public/client/pages/carregamento.html'));
});

router.get('/inicio', protegerPagina, refreshSession, (req, res) => {
  res.sendFile(path.resolve('public/client/pages/inicio.html'));
});

module.exports = router;
