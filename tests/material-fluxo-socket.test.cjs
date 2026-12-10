const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { initMaterialFluxoSocket, notificarFluxoMaterial } = require('../src/server/sockets/material-fluxo.socket');

test('agrupa alteracoes e envia apenas aviso de sincronizacao, sem expor listas no socket', async () => {
  const wss = new EventEmitter();
  const mensagens = [];
  wss.clients = new Set([
    { readyState: 1, send: texto => mensagens.push(JSON.parse(texto)) },
    { readyState: 3, send: () => { throw Error('Não deve enviar para socket fechado'); } }
  ]);
  initMaterialFluxoSocket(wss);
  notificarFluxoMaterial();
  notificarFluxoMaterial();
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.deepEqual(mensagens, [{ acao: 'materiais_fluxo_alterado' }]);
  wss.emit('close');
  notificarFluxoMaterial();
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.equal(mensagens.length, 1);
});
