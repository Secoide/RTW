const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const contexto = vm.createContext({});
vm.runInContext(fs.readFileSync('public/client/js/utils/material/sugestoes.js', 'utf8').replace(/export /g, ''), contexto);
const painel = fs.readFileSync('public/client/js/components/material/material.sugestoes-lista.js', 'utf8');
vm.runInContext(painel.slice(painel.indexOf('function quantidadeBase('), painel.indexOf('function garantirPainel(')), contexto);

test('quantidade decimal recebida do banco como texto libera validacao de anexar', () => {
  const base = contexto.quantidadeBase({ quantidade: '1.00' });
  assert.equal(base, 1);
  assert.equal(Number.isFinite(base), true);
  assert.equal(contexto.quantidadeSugerida(base, 1), 1);
  assert.equal(contexto.quantidadeBase({ quantidade: '2.50' }), 2.5);
  assert.equal(contexto.quantidadeBase({ quantidade: '1.00', linha: { querySelector: () => ({ value: '3' }) } }), 3);
});

test('sugestoes multiplicam proporcao por quantidade do item principal, inclusive decimais', () => {
  assert.equal(contexto.quantidadeSugerida(3, 4), 12);
  assert.equal(contexto.quantidadeSugerida('2.5', '0.2'), .5);
  assert.equal(contexto.quantidadeSugerida(.1, .2), .02);
});

test('vinculos sem quantidade pedem preenchimento manual', () => {
  assert.equal(contexto.quantidadeSugerida(4, null), null);
  assert.equal(contexto.quantidadeSugerida(4, ''), null);
  assert.equal(contexto.quantidadeSugerida(4, undefined), null);
});

test('quantidades invalidas e valores fora do limite nao geram sugestao automatica', () => {
  for (const [base, fator] of [[0, 2], [-1, 2], [2, 0], [2, -1], [Infinity, 2], ['abc', 2], [1e10, 2]]) {
    assert.equal(contexto.quantidadeSugerida(base, fator), null);
  }
});
