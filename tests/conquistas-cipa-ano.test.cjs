const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function carregar(arquivo, dependencia) {
  const module = { exports: {} };
  class DataFixa extends Date {
    constructor(...args) { super(...(args.length ? args : ['2026-11-24T12:00:00'])); }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8'), {
    module, require: () => dependencia, Date: DataFixa, console
  });
  return module.exports;
}

async function hall(conquistas) {
  const controller = carregar('src/server/controllers/colaboradores.controller.js', {
    getHallExperienciaConnectPear: async () => [{ id: 1, nome: 'Colaborador', data_admissao: '2024-01-01', conquistas }]
  });
  let resposta;
  await controller.getHallExperiencia({}, { json: data => { resposta = data; }, status: () => { throw Error('Falha no Hall'); } });
  return resposta[0];
}

test('CIPA mostra todos os anos no tooltip e bandeira apenas no ano atual', async () => {
  const colab = await hall('CIPA|2024-02-01,CIPA|2026-02-01,CIPA|2024-02-01');
  assert.match(colab.classeCard, /card-cipa/);
  const medalhas = colab.medalhas.filter(m => m.titulo === 'Membro da CIPA');
  assert.equal(medalhas.length, 1);
  assert.equal(medalhas[0].tooltip, 'Membro da CIPA — 2024, 2026');
  assert.equal(colab.medalhas_automaticas.some(m => m.titulo === 'Membro da CIPA'), false);
  const antigo = await hall('CIPA|2025-01-01,BRIGADISTA|2026-01-01');
  assert.doesNotMatch(antigo.classeCard, /card-cipa/);
  assert.match(antigo.classeCard, /card-brigadista/);
  assert.equal(antigo.medalhas.some(m => m.titulo === 'Membro da CIPA'), true);
});

test('cadastro CIPA verifica duplicidade por ano e remocao exige o ano escolhido', async () => {
  const calls = [];
  const model = carregar('src/server/models/colaboradores.model.js', {
    query: async (sql, args) => { calls.push({ sql, args }); return [{ affectedRows: 1 }]; }
  });
  await model.addConquista({ id_colaborador: 1, tipo: 'CIPA', data_conquista: '2026-02-01' });
  assert.match(calls[0].sql, /DATE_FORMAT\(data_conquista, '%Y'\)/);
  assert.equal(calls[0].args.at(-1), '2026-02-01');
  await assert.rejects(model.removerConquista(1, 'CIPA'), /ano/);
  assert.equal(calls.length, 1);
  await model.removerConquista(1, 'CIPA', '2024');
  assert.match(calls[1].sql, /DATE_FORMAT\(data_conquista, '%Y'\) = \?/);
  assert.equal(calls[1].args.at(-1), '2024');
});
