const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function carregarRota() {
  const rotas = new Map();
  const router = { get: (caminho, ...handlers) => rotas.set(caminho, handlers) };
  vm.runInNewContext(fs.readFileSync('src/server/routes/pages.routes.js', 'utf8'), {
    module: { exports: {} },
    require: nome => nome === 'express' ? { Router: () => router } : nome === 'path' ? path
      : nome.includes('refresh-session') ? (req, res, next) => { req.session.touch(); next(); }
        : (req, res, next) => next()
  });
  return rotas.get('/fluxo-geral');
}

function executar(req) {
  const handlers = carregarRota();
  const resultado = {};
  const res = { set: (k, v) => { resultado[k] = v; }, redirect: url => { resultado.redirect = url; }, sendFile: arquivo => { resultado.arquivo = arquivo; } };
  let indice = 0;
  const next = () => handlers[indice++]?.(req, res, next);
  next();
  return resultado;
}

test('link direto exige login antes de servir a pagina e preserva destino', () => {
  const resposta = executar({ path: '/fluxo-geral', session: null });
  assert.equal(resposta.redirect, '/login?retorno=%2Ffluxo-geral');
  assert.equal(resposta.arquivo, undefined);
  assert.equal(resposta['Cache-Control'], 'no-store');
});

test('sessao autenticada abre pagina sem pedir outro login', () => {
  let renovacoes = 0;
  const resposta = executar({ path: '/fluxo-geral', session: { usuarioId: 5, touch() { renovacoes++; } } });
  assert.equal(resposta.redirect, undefined);
  assert.equal(resposta.arquivo, path.resolve('public/client/pages/fluxo-geral-visualizacao.html'));
  assert.equal(renovacoes, 1);
});

test('link com barra final usa endereco canonico para manter assets relativos', () => {
  const resposta = executar({ path: '/fluxo-geral/', session: { usuarioId: 5 } });
  assert.equal(resposta.redirect, '/fluxo-geral');
  assert.equal(resposta.arquivo, undefined);
});
