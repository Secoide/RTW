const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function montarModelo(status = 'finalizado', estados = ['ok', null]) {
  const lista = { status, conferencia_solicitada_em: null, conferencia_concluida_em: null };
  const itens = estados.map((conferencia_status, i) => ({ id: i + 1, conferencia_status }));
  const db = {
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async query(sql, params) {
      if (sql.includes('FROM tb_materiais_listas')) return [[lista]];
      if (sql.includes('FROM tb_materiais_os')) return [itens];
      if (sql.includes('SET conferencia_solicitada_em')) {
        assert.match(sql, /conferencia_concluida_em = NULL/);
        lista.conferencia_solicitada_em = 'solicitada';
        lista.conferencia_concluida_em = null;
      } else if (sql.includes('SET conferencia_concluida_em')) lista.conferencia_concluida_em = 'concluída';
      else if (sql.includes('SET conferencia_status = NULL')) itens.forEach(item => { item.conferencia_status = null; });
      else if (sql.includes('SET conferencia_status = ?')) {
        const item = itens.find(item => item.id === params[2]);
        item.conferencia_status = params[0];
        item.conferencia_faltando = params[1];
      }
      else throw new Error(`Consulta inesperada: ${sql}`);
      return [{ affectedRows: 1 }];
    }
  };
  const connection = {
    async getConnection() { return db; },
    async query(sql, params) {
      if (sql.includes('SHOW COLUMNS')) return [[{ Field: params[0] }]];
      if (sql.includes('SELECT id_lista')) return [[itens.some(item => item.id === params[0]) ? { id_lista: 8 } : null]];
      if (sql.includes('AS itens_conferidos')) {
        assert.match(sql, /l\.status = 'finalizado'/);
        assert.match(sql, /l\.conferencia_solicitada_em IS NOT NULL/);
        assert.match(sql, /l\.conferencia_concluida_em IS NULL/);
        return [lista.status === 'finalizado' && lista.conferencia_solicitada_em && !lista.conferencia_concluida_em ? [lista] : []];
      }
      throw new Error(`Consulta inesperada: ${sql}`);
    }
  };
  const module = { exports: {} };
  vm.runInNewContext(readFileSync('src/server/models/materialOS.model.js', 'utf8'), { module, require: () => connection, console });
  return { modelo: module.exports, lista, itens };
}

test('Estoque aguarda a confirmação final e permite concluir uma reconferência com divergências registradas', async () => {
  const { modelo, lista, itens } = montarModelo('finalizado', ['ok', null, null]);
  assert.equal((await modelo.getListasConferencia()).length, 0);
  await assert.rejects(modelo.updateConferenciaMaterialOS(1, { status: 'ok' }), { status: 409 });
  await modelo.solicitarConferenciaLista(8);
  assert.equal(itens[0].conferencia_status, null);
  assert.equal((await modelo.getListasConferencia()).length, 1);
  await modelo.updateConferenciaMaterialOS(1, { status: 'ok' });
  await modelo.solicitarConferenciaLista(8);
  assert.equal(itens[0].conferencia_status, 'ok');
  await modelo.updateConferenciaMaterialOS(2, { status: 'faltando', faltando: 1 });
  await assert.rejects(modelo.concluirConferenciaLista(8), { status: 409 });
  await modelo.updateConferenciaMaterialOS(2, { status: 'ok' });
  await modelo.updateConferenciaMaterialOS(3, { status: 'ok' });
  assert.equal(lista.conferencia_concluida_em, null);
  assert.equal((await modelo.getListasConferencia()).length, 1);
  await modelo.concluirConferenciaLista(8);
  assert.ok(lista.conferencia_concluida_em);
  assert.equal((await modelo.getListasConferencia()).length, 0);
  await assert.rejects(modelo.updateConferenciaMaterialOS(2, { status: 'nao_encontrado' }), { status: 409 });

  await modelo.solicitarConferenciaLista(8);
  assert.equal((await modelo.getListasConferencia()).length, 1);
  assert.equal(lista.conferencia_concluida_em, null);
  assert.ok(itens.every(item => item.conferencia_status === null));
  await assert.rejects(modelo.concluirConferenciaLista(8), { status: 409 });
  await modelo.updateConferenciaMaterialOS(1, { status: 'ok' });
  await modelo.updateConferenciaMaterialOS(2, { status: 'faltando', faltando: 2 });
  await modelo.updateConferenciaMaterialOS(3, { status: 'nao_encontrado' });
  assert.equal(lista.conferencia_concluida_em, null);
  await modelo.concluirConferenciaLista(8);
  assert.ok(lista.conferencia_concluida_em);
  assert.equal((await modelo.getListasConferencia()).length, 0);
  assert.equal(itens[1].conferencia_status, 'faltando');
  assert.equal(itens[1].conferencia_faltando, 2);
  assert.equal(itens[2].conferencia_status, 'nao_encontrado');
});

test('lista vazia ou fora de Finalizado não entra na fila', async () => {
  await assert.rejects(montarModelo('finalizado', []).modelo.solicitarConferenciaLista(8), { status: 400 });
  await assert.rejects(montarModelo('compras').modelo.solicitarConferenciaLista(8), { status: 409 });
});
