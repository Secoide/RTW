const express = require("express");
const router = express.Router();
const verificarAutenticacao = require("../middlewares/auth.middleware");
const upload = require("../middlewares/uploudfotos.middleware");
const controller = require("../controllers/paineisEletricos.controller");
const { exigirAcesso, exigirAcaoProgramacao } = require('../middlewares/nivel.middleware');
const PermissoesModel = require('../models/permissoes.model');
const { abaContratada, podeAcaoFerramenta } = require('../services/ferramentas-permissoes.service');

const multer=require('multer');
const Diagramas=require('../services/paineisDiagramas.service');
const pdf=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1}}).single('arquivo');
function acessoPaineis(req, res, next) {
  if (!abaContratada(req.user.saas, 'tool.paineis')) {
    return res.status(403).json({ erro: 'Painéis não está disponível para este acesso.' });
  }
  return next();
}
const exigir = acao => exigirAcesso({ permitir: async req => {
  const permissoes = await PermissoesModel.listarMinhasPermissoes(req.user.id);
  return podeAcaoFerramenta(req.user, permissoes, 'tool.paineis', acao);
} });
const visualizar = exigir('visualizar');
const adicionar = exigir('adicionar');
const editar = exigir('editar');
const excluir = exigir('excluir');

router.get('/selecao-os', verificarAutenticacao, exigirAcaoProgramacao('visualizar'), controller.listarParaOS);
router.use(verificarAutenticacao, acessoPaineis);
router.get('/', visualizar, controller.listar);
router.get('/proximo-numero', adicionar, controller.proximoNumeroSerie);
router.post('/', adicionar, controller.criar);
router.put('/:id', editar, controller.atualizar);
router.patch('/:id/checklist', editar, controller.atualizarChecklist);
router.post('/:id/imagem', editar, upload.array('imagens', 8), controller.uploadImagem);
router.delete('/imagem/:idImagem', excluir, controller.deletarImagem);
router.delete('/:id', excluir, controller.deletar);

const executarDiagrama=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){res.status(e.status || 500).json({erro:e.status?e.message:'Não foi possível concluir a operação do diagrama.'});}};
router.get('/:id/diagramas',visualizar,executarDiagrama(async(req,res)=>res.json(await Diagramas.listar(req.params.id))));
router.post('/:id/diagramas',editar,(req,res,next)=>pdf(req,res,e=>e?res.status(400).json({erro:'Envie um PDF de até 20 MB.'}):next()),executarDiagrama(async(req,res)=>res.status(201).json(await Diagramas.anexar(req.params.id,req.user.id,req.file))));
router.delete('/:id/diagramas/:diagrama',excluir,executarDiagrama(async(req,res)=>res.json(await Diagramas.remover(req.params.id,req.params.diagrama))));
module.exports = router;
