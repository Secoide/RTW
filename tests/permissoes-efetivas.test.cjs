const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

function carregar(arquivo, dependencias) {
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(arquivo, 'utf8'), { module, require: nome => dependencias[nome] });
  return module.exports;
}

test('a consulta mostra a origem vencedora, o acesso público e os limites da empresa', async () => {
  const { resolverVinculos } = carregar('src/server/models/permissoes.model.js', {
    './colaborador-setor.model': {}
  });
  const permissoes = resolverVinculos([
    { recurso: 'menu.rh', tipo: 'usuario', idAlvo: 12, visualizar: 0, editar: 1 },
    { recurso: 'menu.rh', tipo: 'cargo', idAlvo: 2, visualizar: 1, editar: 1 },
    { recurso: 'menu.rh', tipo: 'setor', idAlvo: 3, visualizar: 1 },
    { recurso: 'menu.programacao', tipo: 'usuario', idAlvo: 12, visualizar: 1, editar: 1 },
    { recurso: 'menu.programacao', tipo: 'cargo', idAlvo: 2, visualizar: 0, editar: 1 },
    { recurso: 'menu.ferramentas', tipo: 'setor', idAlvo: 3, visualizar: 1, adicionar: 1, editar: 1, excluir: 1 },
    { recurso: 'menu.projetos', tipo: 'setor', idAlvo: 3, visualizar: 1, editar: 1 }
  ]);
  const recursos = ['menu.rh', 'menu.programacao', 'menu.ferramentas', 'tool.calibracoes', 'tool.paineis', 'tool.numdocs', 'menu.projetos', 'menu.inicio', 'menu.estoque'];
  let buscasDoAlvo = 0;
  const service = carregar('src/server/services/permissoes.service.js', {
    '../models/permissoes.model': {
      async listarUsuariosConfiguraveis(id) { buscasDoAlvo++; return id === 12 ? [{ id: 12 }] : []; },
      async listarUsuariosDoMesmoAmbiente() { return new Set([12]); },
      async listarMinhasPermissoes(id) {
        return id === 12 ? permissoes : {
          'menu.permissoes': { configurado: true, visualizar: true },
          'menu.rh': { configurado: true, visualizar: true }
        };
      },
      async listarRecursos() { return recursos.map(chave => ({ chave })); }
    },
    './saas.service': {
      async buscarContextoUsuario() {
        return { modo_saas: true, empresa: { id_empresa_saas: 4 }, recursos: recursos.filter(chave => !['menu.projetos', 'tool.numdocs'].includes(chave)) };
      }
    },
    './calibracoes-permissoes.service': require('../src/server/services/calibracoes-permissoes.service'),
    './ferramentas-permissoes.service': require('../src/server/services/ferramentas-permissoes.service')
  });

  const acesso = JSON.parse(JSON.stringify(await service.listarPermissoesEfetivas({ id: 999 }, 12)));
  assert.deepEqual(acesso['menu.rh'], { origem: 'setor', idOrigem: 3, recursoOrigem: 'menu.rh', acoes: ['visualizar', 'editar'] });
  assert.deepEqual(acesso['menu.programacao'], { origem: 'cargo', idOrigem: 2, recursoOrigem: 'menu.programacao', acoes: [] });
  assert.deepEqual(acesso['menu.ferramentas'], { origem: 'setor', idOrigem: 3, recursoOrigem: 'menu.ferramentas', acoes: ['visualizar'] });
  assert.deepEqual(acesso['tool.calibracoes'], { origem: 'setor', idOrigem: 3, recursoOrigem: 'menu.ferramentas', acoes: ['visualizar'] });
  assert.deepEqual(acesso['tool.paineis'], { origem: 'setor', idOrigem: 3, recursoOrigem: 'menu.ferramentas', acoes: ['visualizar'] });
  assert.equal(acesso['tool.numdocs'], undefined);
  assert.deepEqual(acesso['menu.projetos'], { origem: 'empresa', acoes: [] });
  assert.deepEqual(acesso['menu.inicio'], { origem: 'sistema', acoes: ['visualizar'] });
  assert.equal(acesso['menu.estoque'].origem, null);

  const delegado = { id: 34, role: 1 };
  assert.deepEqual(Object.keys(await service.listarPermissoesEfetivas(delegado, 12)), ['menu.rh']);
  await assert.rejects(service.listarPermissoesEfetivas(delegado, 80), { status: 403 });
  assert.equal(buscasDoAlvo, 2);
});

test('salvar vínculos coletivos grava somente Visualizar, enquanto o vínculo individual grava as ações', async () => {
  const gravacoes = [];
  const { salvarVinculo } = carregar('src/server/models/permissoes.model.js', {
    '../config/db': { async query(sql, parametros) {
      if (sql.includes('INSERT INTO sistema_permissao_vinculos')) gravacoes.push(Array.from(parametros));
      if (sql.includes('SELECT chave FROM sistema_permissao_recursos')) return [[{ chave: 'menu.rh' }]];
      return [[]];
    } },
    './colaborador-setor.model': {}
  });
  for (const tipo of ['setor', 'cargo', 'usuario']) {
    await salvarVinculo({ tipo, idAlvo: 12, recurso: 'menu.rh', visualizar: true, adicionar: true, editar: true, excluir: true }, 999);
  }
  assert.deepEqual(gravacoes, [
    ['menu.rh', 'setor', 12, 1, 0, 0, 0, 999],
    ['menu.rh', 'cargo', 12, 1, 0, 0, 0, 999],
    ['menu.rh', 'usuario', 12, 1, 1, 1, 1, 999]
  ]);
});

test('a tela mostra o acesso do usuário selecionado e abre a configuração da origem', async () => {
  const consultas = [];
  const elementos = new Map();
  const eventos = new Map();
  let editorFocado = false;
  const contexto = vm.createContext({
    AbortController,
    fetch: (url, opcoes) => new Promise(resolver => consultas.push({ url, opcoes, resolver })),
    requestAnimationFrame() {},
    window: { addEventListener() {} },
    document: {
      getElementById(id) {
        if (!elementos.has(id)) elementos.set(id, { addEventListener: (evento, callback) => eventos.set(`${id}:${evento}`, callback) });
        return elementos.get(id);
      },
      querySelectorAll: () => [],
      querySelector: () => ({ focus() { editorFocado = true; } })
    }
  });
  const codigo = readFileSync('public/client/js/bootstrap/permissoes-init.js', 'utf8').replace('export async function', 'async function');
  vm.runInContext(codigo, contexto);
  vm.runInContext(`
    state.usuarios = [{ id: 11, nome: 'Ana' }, { id: 12, nome: 'Bruno', id_setor: 3 }];
    state.setores = [{ id: 3, nome: 'Engenharia' }];
    state.recursos = [{ chave: 'menu.rh', nome: 'RH' }];
    state.recurso = 'menu.rh';
    iniciarEventos();
    selecionarOrigem('usuario', 11);
    selecionarOrigem('usuario', 12);
  `, contexto);

  const [primeira, segunda] = consultas;
  assert.equal(segunda.url, '/api/permissoes/usuarios/12/efetivas');
  assert.equal(primeira.opcoes.signal.aborted, true);
  const responder = (consulta, acesso) => consulta.resolver({ ok: true, async json() { return { permissoes: { 'menu.rh': acesso } }; } });
  responder(segunda, { origem: 'setor', idOrigem: 3, recursoOrigem: 'menu.rh', acoes: ['visualizar', 'editar'] });
  responder(primeira, { origem: 'usuario', idOrigem: 11, acoes: ['visualizar', 'excluir'] });
  await new Promise(resolve => setImmediate(resolve));

  const cartoes = elementos.get('permissoesTelas').innerHTML;
  assert.match(cartoes, /Setor · Engenharia/);
  assert.match(cartoes, /permissoes-acao-efetiva">Visualizar/);
  assert.match(cartoes, /Próprio usuário[\s\S]*permissoes-acao-efetiva">Editar/);
  assert.doesNotMatch(cartoes, /permissoes-acao-efetiva">Excluir/);
  const editor = elementos.get('permissoesEditorConteudo');
  assert.match(editor.innerHTML, /data-abrir-origem-acesso[\s\S]*Acesso atual[\s\S]*Regra individual/);
  assert.match(editor.innerHTML, /data-permissao-acao="visualizar" data-visualizacao-herdada checked disabled/);
  const clicarAtalho = () => eventos.get('permissoesEditor:click')({
    target: { closest: seletor => seletor === '[data-abrir-origem-acesso]' }
  });

  await clicarAtalho();
  assert.equal(vm.runInContext('state.origem.tipo', contexto), 'setor');
  assert.equal(vm.runInContext('state.origem.id', contexto), 3);
  assert.equal(vm.runInContext('state.recurso', contexto), 'menu.rh');
  assert.equal(editorFocado, true);
  assert.match(editor.innerHTML, /data-permissao-acao="visualizar"/);
  assert.doesNotMatch(editor.innerHTML, /data-permissao-acao="(adicionar|editar|excluir)"/);

  vm.runInContext(`
    state.cargos = [{ id: 2, nome: 'Técnico' }];
    state.recursos = [{ chave: 'tool.calibracoes', nome: 'Calibrações' }, { chave: 'menu.ferramentas', nome: 'Ferramentas' }];
    state.origem = { tipo: 'usuario', id: 12, nome: 'Bruno' };
    state.recurso = 'tool.calibracoes';
    state.filtro = 'usuario';
    state.buscaRecurso = 'calibrações';
    state.efetivas = { 'tool.calibracoes': { origem: 'cargo', idOrigem: 2, recursoOrigem: 'menu.ferramentas', acoes: ['visualizar', 'adicionar', 'editar', 'excluir'] } };
    renderizarEditor();
  `, contexto);
  assert.match(editor.innerHTML, /Configurar Ferramentas para cargo Técnico/);
  function campoMarcado(acao) {
    const campo = editor.innerHTML.match(new RegExp(`<input [^>]*data-permissao-acao="${acao}"[^>]*>`));
    return /\bchecked\b/.test(campo?.[0] || '');
  }
  for (const acao of ['visualizar', 'adicionar', 'editar', 'excluir']) assert.equal(campoMarcado(acao), true, acao);

  vm.runInContext(`
    state.rascunho = { visualizar: true, adicionar: false, editar: true, excluir: false };
    renderizarEditor();
  `, contexto);
  assert.equal(campoMarcado('adicionar'), false);
  assert.equal(campoMarcado('editar'), true);

  vm.runInContext(`
    state.rascunho = null;
    state.vinculos = [{ tipo: 'usuario', idAlvo: 12, recurso: 'tool.calibracoes', visualizar: true, adicionar: true, editar: false, excluir: false }];
    renderizarEditor();
  `, contexto);
  assert.equal(campoMarcado('adicionar'), true);
  assert.equal(campoMarcado('editar'), false);
  await clicarAtalho();
  assert.equal(vm.runInContext('state.origem.tipo', contexto), 'cargo');
  assert.equal(vm.runInContext('state.recurso', contexto), 'menu.ferramentas');
  assert.equal(vm.runInContext('state.filtro', contexto), 'cargo');
  assert.equal(vm.runInContext('state.buscaRecurso', contexto), '');
});

test('na seleção de usuário os cartões contratados ficam agrupados após Ferramentas', () => {
  const container = {};
  const contexto = vm.createContext({
    requestAnimationFrame() {},
    document: { getElementById: () => container }
  });
  const codigo = readFileSync('public/client/js/bootstrap/permissoes-init.js', 'utf8').replace('export async function', 'async function');
  vm.runInContext(codigo, contexto);
  vm.runInContext(`
    state.recursos = [
      { chave: 'tool.numdocs', nome: 'Numeração Documentos' },
      { chave: 'tool.calibracoes', nome: 'Calibrações' },
      { chave: 'menu.rh', nome: 'RH' },
      { chave: 'menu.ferramentas', nome: 'Ferramentas' },
      { chave: 'tool.paineis', nome: 'Registros Painel Elétrico' }
    ];
    state.origem = { tipo: 'usuario', id: 12 };
    state.efetivas = {
      'tool.calibracoes': { origem: 'setor', acoes: ['visualizar'] },
      'tool.numdocs': { origem: 'usuario', acoes: ['visualizar'] }
    };
    renderizarTelas();
  `, contexto);
  assert.match(container.innerHTML, /permissoes-grupo-ferramentas[\s\S]*data-recurso="menu\.ferramentas"[\s\S]*data-recurso="tool\.calibracoes"[\s\S]*data-recurso="tool\.numdocs"[\s\S]*<\/div>[\s\S]*data-recurso="menu\.rh"/);
  assert.doesNotMatch(container.innerHTML, /data-recurso="tool\.paineis"/);
});

test('o mapa desenha vínculos de usuário, cargo e setor sem sobrepor as três linhas', () => {
  const linhas = [];
  const grupo = { set innerHTML(_valor) { linhas.length = 0; }, appendChild(linha) { linhas.push(linha); } };
  const posicao = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, height });
  let topoCartao = 100;
  const elementos = {
    permissoesLayout: { getBoundingClientRect: () => posicao(0, 0, 900, 650) },
    permissoesLinhasGrupo: grupo,
    permissoesListaAlvos: {
      getBoundingClientRect: () => posicao(0, 50, 210, 400),
      querySelector: () => ({ getBoundingClientRect: () => posicao(0, 100, 200, 48) })
    },
    permissoesTelas: {
      getBoundingClientRect: () => posicao(230, 50, 390, 400),
      querySelector: () => ({ getBoundingClientRect: () => posicao(240, topoCartao, 120, 80) })
    }
  };
  const contexto = vm.createContext({
    CSS: { escape: valor => valor },
    document: {
      getElementById: id => elementos[id],
      createElementNS: () => ({ setAttribute(nome, valor) { this[nome] = valor; } })
    }
  });
  const codigo = readFileSync('public/client/js/bootstrap/permissoes-init.js', 'utf8').replace('export async function', 'async function');
  vm.runInContext(codigo, contexto);
  vm.runInContext(`
    state.origem = { tipo: 'usuario', id: 12, idCargo: 2, idSetor: 3 };
    state.vinculos = [
      { tipo: 'usuario', idAlvo: 12, recurso: 'menu.rh' },
      { tipo: 'cargo', idAlvo: 2, recurso: 'menu.rh' },
      { tipo: 'setor', idAlvo: 3, recurso: 'menu.rh' }
    ];
    desenharLinhas();
  `, contexto);
  assert.equal(linhas.length, 3);

  vm.runInContext(`
    state.efetivas = { 'menu.rh': { origem: 'setor', acoes: ['visualizar', 'editar'] } };
    desenharLinhas();
  `, contexto);
  assert.deepEqual(linhas.map(linha => linha.class), [
    'permissoes-linha usuario ativa', 'permissoes-linha cargo configurada', 'permissoes-linha setor ativa'
  ]);
  assert.equal(new Set(linhas.map(linha => linha.d)).size, 3);

  topoCartao = 440;
  vm.runInContext('desenharLinhas()', contexto);
  assert.equal(linhas.length, 0);
});
