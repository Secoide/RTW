const express = require('express');
const router = express.Router();
const verificarAutenticacao = require('../middlewares/auth.middleware');
const { exigirAcaoRH, exigirAcaoProgramacao, protegerContaAdministrativa } = require('../middlewares/nivel.middleware');
const colaboradoresController = require('../controllers/colaboradores.controller');
const rankingController = require('../controllers/colaboradorRanking.controller');
const upload = require('../middlewares/uploudfotos.middleware');
const uploadAtestadoPDF = require('../middlewares/uploadExame.middleware');

// Rotas específicas
router.get('/ranking-anual', verificarAutenticacao, rankingController.getRankingAnual);
router.get("/disponiveis", verificarAutenticacao, exigirAcaoProgramacao('visualizar'), colaboradoresController.getColaboradoresDisp);
router.get("/emOS", verificarAutenticacao, exigirAcaoProgramacao(req => req.query.exportacao === '1' ? 'exportar' : 'visualizar'), colaboradoresController.getColaboradoresEmOS);
router.post("/excluir", verificarAutenticacao, exigirAcaoProgramacao('excluir'), colaboradoresController.excluirColaboradorEmos);
router.put('/setar-supervisor/:idFno', verificarAutenticacao, exigirAcaoProgramacao('editar'), colaboradoresController.setColaboradorSupervisor);
router.delete('/remover-supervisor/:osID/:dataDia', verificarAutenticacao, exigirAcaoProgramacao('editar'), colaboradoresController.removerSupervisorAtual);
router.get("/responsavel/cbx", verificarAutenticacao, colaboradoresController.getColaboradorResponsavelOS);
router.get("/historico-atestar/:id", verificarAutenticacao, colaboradoresController.getHistoricoAtestar);
router.get("/atestado-anexo/:id", verificarAutenticacao, colaboradoresController.downloadAnexoAtestado);
router.get("/resumo-anual/:id", verificarAutenticacao, colaboradoresController.getResumoAnualColaborador);
router.get("/dadosCPFRG/:osID/:dataDia", verificarAutenticacao, exigirAcaoProgramacao('exportar'), colaboradoresController.getDadosCPFRG);
router.post('/atestar', verificarAutenticacao, exigirAcaoRH('registrarAusencia'), colaboradoresController.cadastrarAtestado);
router.delete('/atestar-pendente/:id', verificarAutenticacao, exigirAcaoRH('excluirFaltaPendente'), colaboradoresController.excluirFaltaPendente);
router.post('/falta-indevida', verificarAutenticacao, exigirAcaoProgramacao('excluir'), exigirAcaoRH('solicitarFaltaIndevida'), colaboradoresController.solicitarFaltaIndevida);
router.post('/falta-justificada', verificarAutenticacao, exigirAcaoRH('registrarFaltaJustificada'), uploadAtestadoPDF.single('documento'), colaboradoresController.cadastrarFaltaJustificada);
router.get("/historico-empresas/:idFuncionario", verificarAutenticacao, colaboradoresController.getHistoricoColabPorEmpresas);
router.get("/cbx", verificarAutenticacao, colaboradoresController.getColaboradorCBX);
router.get("/aniversariantes", verificarAutenticacao, colaboradoresController.getColaboradoresAniversariantes);
router.get("/hall-experiencia", verificarAutenticacao, colaboradoresController.getHallExperiencia);
router.post('/conquista', verificarAutenticacao, exigirAcaoRH('adicionarConquista'), colaboradoresController.addConquista);
router.delete('/conquista/:idColaborador/:tipo', verificarAutenticacao, exigirAcaoRH('excluirConquista'), colaboradoresController.removerConquista);
router.get('/conquistas/:id', verificarAutenticacao, colaboradoresController.getConquistasColaborador);

// Upload de foto
router.post('/upload-foto', verificarAutenticacao, exigirAcaoRH('editarFotoPerfil'), upload.single('fotoperfil'), colaboradoresController.uploadFoto);

// CRUD
router.get('/', verificarAutenticacao, colaboradoresController.getColaboradores);
router.get('/info-chat/:id', verificarAutenticacao, colaboradoresController.getInfoColaboradorChat);
router.get('/:id', verificarAutenticacao, colaboradoresController.getColaborador);
router.post('/cadastrar', verificarAutenticacao, exigirAcaoRH('cadastrarColaborador'), colaboradoresController.createColaborador);
router.put('/editar/:id', verificarAutenticacao, exigirAcaoRH(req => Number(req.user.id) === Number(req.params.id)
  ? 'editarProprioPerfil' : 'editarDadosPessoais'), protegerContaAdministrativa, colaboradoresController.updateColaborador);
router.put('/editar-profissional/:id', verificarAutenticacao, exigirAcaoRH('editarDadosProfissionais'), protegerContaAdministrativa, colaboradoresController.updateProfissionalColab);
router.delete('/deletar/:id', verificarAutenticacao, exigirAcaoRH('excluirColaborador'), protegerContaAdministrativa, colaboradoresController.deleteColaborador);

module.exports = router;
