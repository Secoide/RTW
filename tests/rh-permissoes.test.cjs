const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const politica = require('../src/server/services/rh-permissoes.service');
const politicaProgramacao = require('../src/server/services/programacao-permissoes.service');
const setorConsulta = { visualizar: true, adicionar: false, editar: false, excluir: false };

const ler = arquivo => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8');

function carregar(arquivo, dependencias) {
  const module = { exports: {} };
  vm.runInNewContext(ler(arquivo), { module, require: nome => dependencias[nome], console });
  return module.exports;
}

function permissoesRH(acoes) {
  return { 'menu.rh': { configurado: true, visualizar: true, ...acoes } };
}

test('Editar libera o cadastro profissional e os anexos, com exclusão e inclusão independentes', () => {
  const modoEdicao = politica.listarAcoesRH({ id: 123, role: 1 }, permissoesRH({ editar: true }));
  for (const acao of ['editarDadosProfissionais', 'anexarExame', 'editarExame', 'anexarCurso', 'editarCurso']) {
    assert.equal(modoEdicao[acao], true, acao);
  }
  for (const acao of ['cadastrarColaborador', 'excluirColaborador', 'excluirExame', 'excluirCurso', 'desligarColaborador']) {
    assert.equal(modoEdicao[acao], false, acao);
  }
  const rh = { id: 456, role: 4 };
  assert.equal(politica.listarAcoesRH(rh).editarDadosProfissionais, true);
  assert.equal(politica.listarAcoesRH(rh, permissoesRH({ editar: false })).editarDadosProfissionais, false);
  assert.equal(politica.listarAcoesRH({ id: 999 }, permissoesRH({ editar: false })).editarDadosProfissionais, true);
  assert.equal(politica.listarAcoesRH({ id: 456, role: 6 }).desligarColaborador, true);
  assert.equal(politica.listarAcoesRH({ id: 456, role: 6 }).anexarExame, false);
  const consulta = politica.listarAcoesRH(rh, permissoesRH(setorConsulta));
  for (const [acao, permitido] of Object.entries(consulta)) assert.equal(permitido, false, acao);
});

test('a API e os botões recebem o mesmo resultado, inclusive depois de revogar a edição', async () => {
  let permissoes = permissoesRH({ editar: true });
  const middleware = carregar('src/server/middlewares/nivel.middleware.js', {
    '../config/db': {},
    '../models/permissoes.model': { listarMinhasPermissoes: async () => permissoes },
    '../services/rh-permissoes.service': politica,
    '../services/programacao-permissoes.service': politicaProgramacao
  });
  const usuario = { id: 123, role: 1 };
  const contexto = vm.createContext({
    sessionStorage: { getItem: chave => chave === 'id_usuario' ? '123' : null }, localStorage: { getItem: () => null },
    fetch: async () => ({ ok: true, json: async () => ({ permissoes, acoesRh: politica.listarAcoesRH(usuario, permissoes) }) }),
    document: { querySelectorAll: () => [] }
  });
  vm.runInContext(ler('public/client/js/state/role.js').replaceAll('export ', ''), contexto);
  for (const [regra, permitido] of [
    [{ editar: true }, true],
    [setorConsulta, false]
  ]) {
    permissoes = permissoesRH(regra);
    await vm.runInContext('recarregarPermissoesDinamicas()', contexto);
    assert.equal(vm.runInContext('podeEditarDadosProfissionais()', contexto), permitido);
    assert.equal(vm.runInContext('podeEditarDadosPessoais(123)', contexto), permitido);
    assert.equal(vm.runInContext("permissaoDoElemento({ dataset: { rhAcao: 'editarDadosPessoais', rhProprio: '123' } })", contexto), permitido);
    let status;
    const res = { status(codigo) { status = codigo; return this; }, json() {} };
    const req = { user: usuario };
    await middleware.exigirAcaoRH('editarDadosProfissionais')(req, res, () => { status = 200; });
    assert.equal(status, permitido ? 200 : 403);
    assert.equal(await middleware.temPermissaoDinamica(req, 'menu.rh'), true);
  }
});

test('ação de RH sem permissão fica visível, explica o bloqueio e intercepta clique e envio', () => {
  const atributos = new Map([['title', 'Salvar dados profissionais']]);
  const classes = new Set(['role-hidden']);
  const botao = {
    dataset: { rhAcao: 'editarDadosProfissionais' },
    matches: () => true,
    closest: () => botao,
    hasAttribute: nome => atributos.has(nome),
    getAttribute: nome => atributos.get(nome) ?? null,
    setAttribute: (nome, valor) => atributos.set(nome, valor),
    removeAttribute: nome => atributos.delete(nome),
    classList: { remove: nome => classes.delete(nome) }
  };
  const contexto = vm.createContext({
    document: { querySelectorAll: () => [botao] },
    sessionStorage: { getItem: () => null },
    localStorage: { getItem: () => null }
  });
  vm.runInContext(ler('public/client/js/state/role.js').replaceAll('export ', ''), contexto);
  vm.runInContext('aplicarPermissoes()', contexto);
  assert.equal(classes.has('role-hidden'), false);
  assert.equal(atributos.get('aria-disabled'), 'true');
  assert.match(atributos.get('title'), /não tem permissão/);

  for (const type of ['click', 'submit']) {
    const evento = { type, target: botao, submitter: botao, preventDefault() { this.cancelado = true; }, stopImmediatePropagation() {} };
    contexto.evento = evento;
    vm.runInContext('impedirAcaoBloqueada(evento)', contexto);
    assert.equal(evento.cancelado, true);
  }

  vm.runInContext('acoesRh.editarDadosProfissionais = true; aplicarPermissoes()', contexto);
  assert.equal(atributos.get('aria-disabled'), 'false');
  assert.equal(atributos.get('title'), 'Salvar dados profissionais');
  assert.equal(atributos.has('aria-description'), false);
  contexto.evento.cancelado = false;
  vm.runInContext('impedirAcaoBloqueada(evento)', contexto);
  assert.equal(contexto.evento.cancelado, false);
});

test('as rotas de dados profissionais, exames e cursos aplicam a permissão antes de salvar', async () => {
  let permissoes = permissoesRH({ editar: true });
  const middleware = carregar('src/server/middlewares/nivel.middleware.js', {
    '../config/db': {},
    '../models/permissoes.model': {
      listarMinhasPermissoes: async () => permissoes,
      alvoEhAdministrador: async () => false
    },
    '../services/rh-permissoes.service': politica,
    '../services/programacao-permissoes.service': politicaProgramacao
  });
  const rotas = {};
  const router = Object.fromEntries(['get', 'post', 'put', 'delete'].map(metodo => [metodo,
    (url, ...handlers) => { rotas[`${metodo} ${url}`] = handlers; }
  ]));
  const continuar = (_req, _res, next) => next();
  const controller = new Proxy({}, { get: () => (_req, res) => res.status(200).json({}) });
  for (const nome of ['colaboradores', 'exames', 'cursos']) {
    const uploads = Object.fromEntries(['uploudfotos', 'uploadExame', 'uploadCurso'].map(arquivo => [
      `../middlewares/${arquivo}.middleware`, { single: () => continuar }
    ]));
    router.head = () => {};
    carregar(`src/server/routes/${nome}.routes.js`, {
      ...uploads,
      express: { Router: () => router },
      '../middlewares/auth.middleware': continuar,
      '../middlewares/nivel.middleware': middleware,
      [`../controllers/${nome}.controller`]: controller,
      '../controllers/colaboradorRanking.controller': controller
    });
    const rotasEditaveis = nome === 'colaboradores'
      ? ['put /editar-profissional/:id', 'put /editar/:id', 'post /upload-foto']
      : ['post /upload', 'put /registro/:id'];
    for (const rota of rotasEditaveis) {
      const perfil = rota === 'put /editar/:id' || rota === 'post /upload-foto';
      for (const [permissoesEfetivas, permitido] of [
        [permissoesRH({ editar: true }), true],
        [permissoesRH(setorConsulta), false],
        [{}, perfil]
      ]) {
        permissoes = permissoesEfetivas;
        const req = { user: { id: 123, role: 1 }, params: { id: perfil ? 123 : 124 }, body: { exame: 2 } };
        let status;
        const res = { status(codigo) { status = codigo; return this; }, json() {} };
        const fila = rotas[rota].slice();
        const next = erro => { if (erro) throw erro; return fila.shift()(req, res, next); };
        await next();
        assert.equal(status, permitido ? 200 : 403, `${nome} ${rota}`);
      }
    }
  }
});

test('a edição delegada de Permissões aceita somente direitos próprios do RH para outra pessoa da empresa', async () => {
  const vinculos = [];
  const usuario = { id: 123, role: 1 };
  let editarPermissoes = true;
  let regraRh = { editar: true };
  const service = carregar('src/server/services/permissoes.service.js', {
    '../models/permissoes.model': {
      async listarMinhasPermissoes(id) {
        if (id === 123) return { ...permissoesRH(regraRh), 'menu.permissoes': { configurado: true, visualizar: true, editar: editarPermissoes } };
        return {};
      },
      async listarUsuariosDoMesmoAmbiente() { return new Set([124]); },
      async salvarVinculo(dados) { vinculos.push(dados); }
    },
    './saas.service': {},
    './calibracoes-permissoes.service': require('../src/server/services/calibracoes-permissoes.service'),
    './ferramentas-permissoes.service': require('../src/server/services/ferramentas-permissoes.service')
  });
  const dados = { tipo: 'usuario', idAlvo: 124, recurso: 'menu.rh', visualizar: true, editar: true };
  await service.salvarVinculo(usuario, dados);
  for (const mudanca of [{ idAlvo: 123 }, { idAlvo: 125 }, { tipo: 'setor' }, { recurso: 'menu.permissoes' }, { excluir: true }]) {
    await assert.rejects(service.salvarVinculo(usuario, { ...dados, ...mudanca }), { status: 403 });
  }
  regraRh = setorConsulta;
  await assert.rejects(service.salvarVinculo(usuario, dados), { status: 403 });
  editarPermissoes = false;
  await assert.rejects(service.salvarVinculo(usuario, dados), { status: 403 });
  assert.deepEqual(vinculos, [dados]);
});
