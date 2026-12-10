const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function ambiente({ status = 'estoque', itens = 3, existente = null } = {}) {
  const modulo = { exports: {} };
  const chamadas = [];
  let atual = existente, liberado = 0, commits = 0, rollbacks = 0;
  const db = {
    beginTransaction: async () => {}, commit: async () => { commits++; }, rollback: async () => { rollbacks++; },
    release: () => { liberado++; },
    query: async (sql, args) => {
      chamadas.push({ sql, args });
      if (sql.includes('FOR UPDATE')) return [[{ id: 10, status, entrada_estagio: '2026-11-24 10:00:00' }]];
      if (sql.includes('SELECT *, ')) return [[atual]];
      if (sql.includes('COUNT(*)')) return [[{ itens }]];
      if (sql.includes('INSERT INTO tb_materiais_separacao')) { atual = { id_lista: args[0], ativo: 1, usuario_id: args[1], mesma_entrada: 1 }; return [{}]; }
      if (sql.includes('UPDATE tb_materiais_separacao')) { atual = { ...atual, ativo: 0 }; return [{}]; }
      throw Error('SQL inesperado');
    }
  };
  vm.runInNewContext(fs.readFileSync('src/server/models/material-separacao.model.js', 'utf8'), {
    module: modulo, require: () => ({
      getConnection: async () => db,
      query: async sql => {
        if (sql.includes('CREATE TABLE')) return [{}];
        assert.match(sql, /l\.status = 'estoque'/);
        assert.match(sql, /s\.entrada_estagio <=>/);
        return [[{ id_lista: 10, usuario_id: 2, separacao_responsavel: 'Operador', iniciada_em: '2026-11-24' }]];
      }
    })
  });
  return { ...modulo.exports, chamadas, atual: () => atual, liberado: () => liberado, commits: () => commits, rollbacks: () => rollbacks };
}

test('comecar separacao salva atendimento e encerrar preserva materiais e estagio', async () => {
  const a = ambiente();
  assert.equal((await a.alterarSeparacao(10, 2, true)).em_separacao, true);
  assert.equal(a.atual().ativo, 1);
  assert.equal((await a.alterarSeparacao(10, 2, false)).em_separacao, false);
  assert.equal(a.atual().ativo, 0);
  assert.equal(a.commits(), 2);
  assert.equal(a.liberado(), 2);
  assert.equal(a.chamadas.some(c => /UPDATE tb_materiais_os\b|SET status\s*=/.test(c.sql)), false);
});

test('retomar pelo mesmo operador nao reinicia e outro operador recebe conflito', async () => {
  const a = ambiente({ existente: { ativo: 1, mesma_entrada: 1, usuario_id: 2 } });
  await a.alterarSeparacao(10, 2, true);
  assert.equal(a.chamadas.some(c => c.sql.includes('INSERT INTO')), false);
  await assert.rejects(a.alterarSeparacao(10, 3, true), e => e.status === 409);
  assert.equal(a.rollbacks(), 1);
  assert.equal(a.liberado(), 2);
});

test('nao inicia fora do Estoque nem lista vazia', async () => {
  for (const config of [{ status: 'compras' }, { itens: 0 }]) {
    const a = ambiente(config);
    await assert.rejects(a.alterarSeparacao(10, 2, true));
    assert.equal(a.chamadas.some(c => c.sql.includes('INSERT INTO')), false);
    assert.equal(a.rollbacks(), 1);
    assert.equal(a.liberado(), 1);
  }
});

test('novo ciclo no Estoque permite iniciar sem reativar automaticamente atendimento antigo', async () => {
  const a = ambiente({ existente: { ativo: 1, mesma_entrada: 0, usuario_id: 3 } });
  await a.alterarSeparacao(10, 2, true);
  assert.equal(a.atual().usuario_id, 2);
  assert.equal(a.chamadas.some(c => c.sql.includes('INSERT INTO')), true);
});

test('fluxo compartilha atendimento com todas as telas, sem alterar listas nao atendidas', async () => {
  const a = ambiente();
  const listas = await a.enriquecerListas([{ id: 10 }, { id: 11 }]);
  assert.equal(listas[0].em_separacao, true);
  assert.equal(listas[0].separacao_responsavel, 'Operador');
  assert.equal(listas[1].em_separacao, false);
});
