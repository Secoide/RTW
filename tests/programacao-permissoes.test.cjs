const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const politica = require('../src/server/services/programacao-permissoes.service');

const ler = arquivo => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8');
const somenteLeitura = { 'menu.programacao': { configurado: true, visualizar: true } };
const usuario = { id: 120, role: 6 };

function carregar(arquivo, dependencias) {
  const module = { exports: {} };
  vm.runInNewContext(ler(arquivo), { module, require: nome => dependencias[nome], console: { log() {}, error() {}, warn() {} } });
  return module.exports;
}

test('Visualizar não habilita escrita, finalização nem exportação mesmo para níveis que operavam a tela', () => {
  assert.deepEqual(politica.listarAcoesProgramacao(usuario, somenteLeitura), {
    visualizar: true, adicionar: false, editar: false, excluir: false, exportar: false, finalizarDia: false
  });
  const edicao = { 'menu.programacao': { configurado: true, visualizar: true, editar: true } };
  assert.equal(politica.podeAcaoProgramacao(usuario, edicao, 'finalizarDia'), true);
  assert.equal(politica.podeAcaoProgramacao({ ...usuario, role: 5 }, edicao, 'finalizarDia'), false);
  assert.equal(politica.podeAcaoProgramacao(usuario, { 'menu.programacao': { ...edicao['menu.programacao'], visualizar: false } }, 'editar'), false);
  assert.equal(politica.podeAcaoProgramacao({ id: 999 }, {}, 'editar'), true);
});

test('a interface trata as ações da Programação separadamente das permissões do RH', async () => {
  const contexto = vm.createContext({
    document: { querySelectorAll: () => [] },
    sessionStorage: { getItem: () => null }, localStorage: { getItem: () => null },
    fetch: async () => ({ ok: true, async json() {
      return { acoesProgramacao: politica.listarAcoesProgramacao(usuario, somenteLeitura), acoesRh: { solicitarFaltaIndevida: true } };
    } })
  });
  vm.runInContext(ler('public/client/js/state/role.js').replaceAll('export ', ''), contexto);
  await vm.runInContext('recarregarPermissoesDinamicas()', contexto);
  assert.equal(vm.runInContext("permissaoDoElemento({ dataset: { programacaoAcao: 'visualizar' } })", contexto), true);
  assert.equal(vm.runInContext("permissaoDoElemento({ dataset: { programacaoAcao: 'editar' } })", contexto), false);
  assert.equal(vm.runInContext("permissaoDoElemento({ dataset: { programacaoAcao: 'excluir', rhAcao: 'solicitarFaltaIndevida' } })", contexto), false);
});

test('as rotas de Programação separam consulta de edição e a Gestão possui autorização própria', async () => {
  const chamadas = [];
  const rotas = new Map();
  let modulo = 'os';
  const router = Object.fromEntries(['get', 'post', 'put', 'delete'].map(metodo => [metodo,
    (url, ...handlers) => rotas.set(`${modulo} ${metodo} ${url}`, handlers)
  ]));
  const continuar = (_req, _res, next) => next();
  const controlador = new Proxy({}, { get: (_alvo, nome) => (req, res) => {
    chamadas.push([nome, req.body?.acao]);
    return res.status(200).json({});
  } });
  let permissoes = somenteLeitura;
  const middleware = carregar('src/server/middlewares/nivel.middleware.js', {
    '../config/db': {},
    '../models/permissoes.model': { listarMinhasPermissoes: async () => permissoes },
    '../services/rh-permissoes.service': require('../src/server/services/rh-permissoes.service'),
    '../services/programacao-permissoes.service': politica
  });
  carregar('src/server/routes/os.routes.js', {
    express: { Router: () => router },
    multer: {},
    '../middlewares/auth.middleware': continuar,
    '../middlewares/nivel.middleware': middleware,
    '../middlewares/uploadExame.middleware': { single: () => continuar },
    '../controllers/os.controller': controlador
  });
  modulo = 'colaboradores';
  carregar('src/server/routes/colaboradores.routes.js', {
    express: { Router: () => router },
    '../middlewares/auth.middleware': continuar,
    '../middlewares/nivel.middleware': middleware,
    '../middlewares/uploadExame.middleware': { single: () => continuar },
    '../middlewares/uploudfotos.middleware': { single: () => continuar },
    '../controllers/colaboradores.controller': controlador,
    '../controllers/colaboradorRanking.controller': controlador
  });
  async function executar(rota, dados = {}, query = {}, grupo = 'os') {
    const fila = [...rotas.get(`${grupo} ${rota}`)];
    const req = { user: usuario, body: dados, query, params: {} };
    let status;
    const res = { status(codigo) { status = codigo; return this; }, json() {} };
    const next = erro => { if (erro) throw erro; return fila.shift()(req, res, next); };
    await next();
    return status;
  }
  assert.equal(await executar('get /emOS', {}, {}, 'colaboradores'), 200);
  assert.equal(await executar('get /anotacoes/:dataDia'), 200);
  assert.equal(await executar('get /:id/anexos'), 200);
  const tamanho = chamadas.length;
  assert.equal(await executar('get /emOS', {}, { exportacao: '1' }, 'colaboradores'), 403);
  assert.equal(await executar('get /dadosCPFRG/:osID/:dataDia', {}, {}, 'colaboradores'), 403);
  for (const rota of ['post /cad_OS', 'post /anotacoes/salvar', 'post /:id/anexos', 'put /editar-status/:id',
    'put /:id/complementos', 'delete /anexos/:idAnexo']) {
    assert.equal(await executar(rota, { acao: 'editOS' }), 403, rota);
  }
  for (const rota of ['post /excluir', 'put /setar-supervisor/:idFno', 'delete /remover-supervisor/:osID/:dataDia', 'post /falta-indevida']) {
    assert.equal(await executar(rota, {}, {}, 'colaboradores'), 403, rota);
  }
  assert.equal(chamadas.length, tamanho);

  permissoes = { 'menu.programacao': { configurado: true, visualizar: true, adicionar: true } };
  assert.equal(await executar('post /cad_OS', { acao: 'cadOS' }), 200);
  assert.equal(await executar('post /cad_OS', { acao: 'editOS' }), 403);
  assert.equal(await executar('post /:id/anexos'), 200);
  permissoes = { 'menu.programacao': { configurado: true, visualizar: true, editar: true } };
  assert.equal(await executar('post /cad_OS', { acao: 'editOS' }), 200);
  assert.equal(await executar('get /emOS', {}, { exportacao: '1' }, 'colaboradores'), 200);
  assert.equal(await executar('post /excluir', {}, {}, 'colaboradores'), 403);
  permissoes = { ...somenteLeitura, 'menu.gestao': { configurado: true, visualizar: true, adicionar: true } };
  assert.equal(await executar('post /gestao/cadastrar', { acao: 'editOS' }), 200);
  assert.deepEqual(chamadas.at(-1), ['salvarOS', 'cadOS']);
  assert.equal(await executar('put /editar/:id'), 403);

  async function cadastrarCidadeComPermissao(regras) {
    permissoes = regras;
    const req = { user: usuario, method: 'POST' };
    const res = { status(codigo) { this.codigo = codigo; return this; }, json() { return this.codigo; } };
    return middleware.exigirGestao({ recursos: ['menu.programacao'] })(req, res, erro => {
      if (erro) throw erro;
      return 200;
    });
  }
  assert.equal(await cadastrarCidadeComPermissao(somenteLeitura), 403);
  assert.equal(await cadastrarCidadeComPermissao({}), 200);
  assert.equal(await cadastrarCidadeComPermissao({
    ...somenteLeitura, 'menu.gestao': { configurado: true, visualizar: true, adicionar: true }
  }), 200);
});

test('o mesmo WebSocket respeita a revogação, preserva as alocações e envia a atualização ao leitor', async () => {
  let permissoes = somenteLeitura;
  const mudancas = [];
  const wss = new EventEmitter();
  function criarCliente(id) {
    const ws = new EventEmitter();
    ws.sessao = { id, nivel: 6 };
    ws.readyState = 1;
    ws.mensagens = [];
    ws.send = mensagem => ws.mensagens.push(JSON.parse(mensagem));
    return ws;
  }
  const operador = criarCliente(usuario.id);
  const leitor = criarCliente(121);
  wss.clients = new Set([operador, leitor]);
  const { initColaboradoresSocket } = carregar('src/server/sockets/colaboradores.socket.js', {
    ws: { OPEN: 1 },
    '../config/db': { query: async () => mudancas.push('estado do dia') },
    '../services/colaboradores.service': {
      async alocarColaboradores(osID, dataDia, nomes) { mudancas.push([osID, dataDia, nomes]); return []; },
      async excluirColaboradorEmOS() { mudancas.push('exclusão'); }
    },
    '../models/notificacoes.model': { async criarGlobal() {} },
    '../models/permissoes.model': { async listarMinhasPermissoes(id) { return id === usuario.id ? permissoes : somenteLeitura; } },
    '../services/programacao-permissoes.service': politica,
    './status-dia-socket.js': { emitirStatusProgDia() {}, criarMensagemStatusDia() {} }
  });
  initColaboradoresSocket(wss);
  wss.emit('connection', operador);
  const enviar = dados => operador.listeners('message')[0](JSON.stringify(dados));
  for (const acao of ['alocar_colaborador', 'transferir_colaboradores', 'excluir_colaboradorEmOS', 'remover_colaborador',
    'confirmar_alocacao', 'atualizar_prioridade_os', 'mudar_statusProgDia']) {
    await enviar({ acao, requestId: acao });
    assert.equal(operador.mensagens.at(-1).codigo, 'SEM_PERMISSAO');
  }
  assert.equal(mudancas.length, 0);
  assert.equal(leitor.mensagens.length, 0);

  const dados = { acao: 'alocar_colaborador', osID: 42, dataDia: '2026-12-10', nomes: [{ id: 456, nome: 'Colaborador' }] };
  permissoes = { 'menu.programacao': { configurado: true, visualizar: true, editar: true } };
  await enviar(dados);
  assert.deepEqual(JSON.parse(JSON.stringify(mudancas)), [[dados.osID, dados.dataDia, dados.nomes]]);
  assert.deepEqual(leitor.mensagens, [dados]);
  permissoes = somenteLeitura;
  await enviar(dados);
  assert.equal(operador.mensagens.at(-1).codigo, 'SEM_PERMISSAO');
  assert.equal(mudancas.length, 1);
});
